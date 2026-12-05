from pathlib import Path

import pytest
from PIL import Image

from framediff.catalog import Catalog
from framediff.history import VisualHistory
from framediff.history_authoring import Declaration, Session, map_events
from framediff.history_authoring_suggestions import AuthorDecisions, author, inbox, suggest
from framediff.history_ci import ci
from framediff.history_models import AssignmentCorrection, ReviewChange, Submission
from framediff.history_query import resolve
from framediff.store import ArtifactStore


FIXTURE = Path(__file__).parent / "fixtures/visual-history"


@pytest.fixture
def history(tmp_path):
    store = ArtifactStore(tmp_path / "store")
    return VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "game")


@pytest.fixture
def declaration():
    return Declaration(schema_version=1, subjects=[
        dict(key="dialog", kind="overlay", inside=["home"]), dict(key="home", kind="screen"),
        dict(key="settings", kind="screen"), dict(key="open", kind="transition", source="home", target="settings")],
        events=[dict(event="enter", subject="open", phase="start", action="navigate"),
                dict(event="exit", subject="open", phase="end", action="navigate")],
        policy={"required": [{"subject": "home"}], "require_review": True, "fail_unmapped": True})


def session(clips, revision="r1", **extra):
    return Session(schema_version=1, revision=revision, branch="main", clips=clips, **extra)


def test_clock_pairing_and_portable_inbox(history, declaration):
    s = session([dict(file="flow.mp4", run="a", clock="simulation", clock_maps={"simulation": [(200, 100), (400, 600)]},
                      events=[dict(event="enter", timestamp_ms=200, occurrence=3), dict(event="exit", timestamp_ms=400, occurrence=3),
                              dict(event="enter", timestamp_ms=333), dict(event="other", timestamp_ms=40),
                              dict(event="exit", timestamp_ms=400, run="b")])])
    result = ci(history, s, declaration, FIXTURE)
    assert result["counts"] == {"unmapped_evidence": 3, "needs_reference": 1}
    assert result["missing_coverage"] == [{"subject": "home", "variant": {}}]
    assert result["exit_code"] == 1
    assert result["record"] == ci(history, s, declaration, FIXTURE)["record"]
    obs = history.observation(result["observations"][0]["observation"])
    assert (obs["at_ms"], obs["end_ms"], obs["run"], obs["occurrence"]) == (100, 600, "a", 3)
    assert obs["provenance"]["markers"][1]["timestamp_ms"] == 400
    assert {r["reason"] for r in inbox(history)["entries"]} == {"unresolved_clock", "wrong_run", "unknown_event"}
    history.rebuild()
    assert len(inbox(history, "r1", 1)["entries"]) == 1


def test_contradictory_span_is_unassigned(declaration):
    s = session([dict(file="video", run="a", clock="video_relative")])
    marks, problems = map_events(declaration, s.clips[0], dict(mime="video/mp4", sha256="a"*64, duration_ms=100),
                                 [dict(event=name, timestamp_ms=i*10) for i, name in enumerate(["enter", "enter", "exit"])], 90)
    assert not marks and len(problems) == 3
    assert problems[0]["reason"] == "unpaired_or_contradictory_marker"


def test_ci_approved_changed_missing_and_failure(history, declaration, tmp_path):
    clip = dict(file="game.png", run="shot", subject="home")
    baseline = ci(history, session([clip]), declaration, FIXTURE)
    old = baseline["observations"][0]["observation"]
    approve = ReviewChange(action="approve", observation=old, reviewer="tester", reason="Expected palette", expected=[])
    approval = history.apply(Submission(revision="r1", branch="main", review=approve), FIXTURE)
    assert ci(history, session([clip]), declaration, FIXTURE)["counts"]["approved_change"] == 1
    Image.new("RGB", (96, 64), "red").save(tmp_path / "game.png")
    s = session([clip], "r2", parents=["r1"])
    changed = ci(history, s, declaration, tmp_path)
    assert changed["counts"]["visual_change"] == 1
    assert changed["exit_code"] == 1
    change = ReviewChange(action="supersede", observation=changed["observations"][0]["observation"], reviewer="tester",
                          reason="Intentional change", expected=[approval["review"]["id"]])
    history.apply(Submission(revision="r2", branch="main", review=change), FIXTURE)
    accepted = ci(history, s, declaration, tmp_path)
    assert accepted["counts"]["approved_change"] == 1 and accepted["exit_code"] == 0
    failed = ci(history, session([dict(clip, file="absent.mp4")]), declaration, tmp_path)
    assert failed["status"] == "recording_failure" and failed["exit_code"] == 2


def test_stable_proposal_split_reject_and_reassignment(history, declaration, tmp_path):
    clips = [dict(file="game.png", subject="home", run="a"), dict(file="game.png", label="dialog", group="overlay", run="b")]
    proposals = suggest(history, session(clips), declaration, FIXTURE)
    a, b = proposals["suggestions"]
    assert a["candidates"][0]["key"] == "home"
    assert b["candidates"][0]["key"] == "dialog"
    assert a["confidence"] == 1
    decisions = AuthorDecisions(reviewer="author", decisions=[
        dict(suggestion=a["suggestion"], action="accept", subject="home", reason="Walkthrough"),
        dict(suggestion=b["suggestion"], action="reject", reason="Blurred overlay")])
    receipt = author(history, proposals, decisions)
    assert receipt == author(history, proposals, decisions)
    obs_id, = receipt["observations"]
    history.apply(Submission(revision="r2", parents=["r1"], corrections=[
        AssignmentCorrection(observation=obs_id, subject="settings", reason="Review corrected the suggested home screen")]), FIXTURE)
    assert resolve(history, "r1", subject="home")["observation"]["id"] == obs_id
    assert resolve(history, "r2", subject="settings")["observation"]["id"] == obs_id
    assert history.observation(obs_id)["provenance"]["candidates"][0]["key"] == "home"

    import subprocess
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-loop", "1", "-framerate", "4", "-i", str(FIXTURE / "game.png"),
                    "-t", "1", "-pix_fmt", "yuv420p", str(tmp_path / "still.mp4")], check=True)
    proposals = suggest(history, session([dict(file="still.mp4", run="a")]), declaration, tmp_path)
    suggestion, = proposals["suggestions"]
    assert suggestion["provenance"]["sample_count"] == 4
    decision = AuthorDecisions(reviewer="author", decisions=[dict(
        suggestion=suggestion["suggestion"], action="split", reason="Navigation boundary",
        segments=[dict(subject="home", end_ms=500), dict(subject="settings", end_ms=1000)])])
    spans = [history.observation(i) for i in author(history, proposals, decision)["observations"]]
    assert [(o["at_ms"], o["end_ms"]) for o in spans] == [(0, 500), (500, 1000)]


def test_first_map_from_walkthrough(history):
    blank = Declaration(schema_version=1, subjects=[])
    report = suggest(history, session([dict(file="game.png", run="walk")]), blank, FIXTURE)
    proposal, = report["suggestions"]
    assert not proposal["candidates"]
    choice = AuthorDecisions(reviewer="first-author", subjects=[dict(key="new.game", kind="screen")],
                             decisions=[dict(suggestion=proposal["suggestion"], action="accept",
                                             subject="new.game", reason="Identify the game screen")])
    obs, = author(history, report, choice)["observations"]
    assert resolve(history, "r1", subject="new.game")["observation"]["id"] == obs


def test_ci_cli_fixture_and_failure_codes(tmp_path):
    import json
    import subprocess
    import sys

    fixture = FIXTURE / "authoring"
    exe = [sys.executable, "-m", "framediff.cli", "--project", str(tmp_path), "history", "ci"]
    def invoke(manifest, declaration):
        result = subprocess.run([*exe, str(manifest), "--declaration", str(declaration)], capture_output=True, text=True)
        return result.returncode, json.loads(result.stdout)["data"]

    code, good = invoke(fixture / "session.json", fixture / "visual-history.json")
    assert code == 0 and good["counts"] == {"needs_reference": 2, "unmapped_evidence": 1}
    data = json.loads((fixture / "visual-history.json").read_text())
    data["policy"]["require_review"] = True
    policies = tmp_path / "visual-history.json"
    policies.write_text(json.dumps(data))
    code, failed = invoke(fixture / "session.json", policies)
    assert code == 1 and failed["pending_review"] == 2
    assert good["record"] == failed["record"]
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps(dict(schema_version=1, clips=[], recording_error="Window exited")))
    code, failure = invoke(broken, policies)
    assert code == 2 and failure["status"] == "recording_failure"
