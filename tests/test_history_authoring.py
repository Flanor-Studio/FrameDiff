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
    def invoke(manifest, declaration, *options):
        result = subprocess.run([*exe, str(manifest), "--declaration", str(declaration), *options], capture_output=True, text=True)
        return result.returncode, json.loads(result.stdout)["data"]

    code, good = invoke(fixture / "session.json", fixture / "visual-history.json")
    assert code == 0 and good["counts"] == {"needs_reference": 2, "unmapped_evidence": 1}
    data = json.loads((fixture / "visual-history.json").read_text())
    data["policy"]["require_review"] = True
    policies = tmp_path / "visual-history.json"
    policies.write_text(json.dumps(data))
    reports = tmp_path / "reports"
    code, failed = invoke(fixture / "session.json", policies, "--report-dir", str(reports))
    assert code == 1 and failed["pending_review"] == 2
    assert good["record"] == failed["record"]
    report = json.loads((reports / "review.json").read_text())
    assert report["evaluated_heads"] == [failed["record"]]
    assert report["policy"]["require_review"]
    assert len(report["observations"]) == failed["observations_total"]
    assert "#/review?" in (reports / "review.md").read_text()
    stdout_report = tmp_path / "stdout.json"
    stdout_report.write_text(json.dumps({"ok": False, "data": failed}))
    for path in (reports / "review.json", stdout_report):
        retry = subprocess.run([*exe[:-1], "ci-evaluate", str(path)], capture_output=True, text=True)
        assert retry.returncode == 1
        assert json.loads(retry.stdout)["data"]["counts"] == failed["counts"]
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps(dict(schema_version=1, clips=[], recording_error="Window exited")))
    code, failure = invoke(broken, policies, "--report-dir", str(reports))
    assert code == 2 and failure["status"] == "recording_failure"
    assert "Window exited" in (reports / "review.md").read_text()
    assert failure["schema_version"] == 1
    retry = subprocess.run([*exe[:-1], "ci-evaluate", str(reports / "review.json")], capture_output=True, text=True)
    assert retry.returncode == 2
    assert json.loads(retry.stdout)["data"]["status"] == "recording_failure"
    code, checkout_failure = invoke(fixture / "session.json", policies, "--producer-checkout",
                                    str(tmp_path / "missing-checkout"), "--report-dir", str(reports))
    assert code == 2 and checkout_failure["schema_version"] == 1
    assert json.loads((reports / "review.json").read_text()) == checkout_failure


def test_ci_worker_shards_reject_incomplete_or_changed_inputs(history, declaration, tmp_path):
    import json

    from framediff.history_shards import assemble
    from framediff.media import compute_file_hash

    coordinator = session([], submission="suite")
    parts = []
    for index in range(2):
        root = tmp_path / str(index)
        root.mkdir()
        (root / "frame.png").write_bytes((FIXTURE / "game.png").read_bytes())
        worker = session([dict(file="frame.png", run=f"worker-{index}", subject="home")], submission="suite")
        (root / "session.json").write_text(worker.model_dump_json())
        path = root / "shard.json"
        path.write_text(json.dumps(dict(index=index, count=2, session="session.json", sha256={
            file: compute_file_hash(root / file) for file in ("frame.png", "session.json")
        })))
        parts.append(path)

    with pytest.raises(ValueError, match="Missing shards"):
        assemble(coordinator, parts[:1])
    combined = assemble(coordinator, [parts[1], parts[0], parts[1]])
    assert [clip.run for clip in combined.clips] == ["worker-0", "worker-1"]
    first = ci(history, combined, declaration, tmp_path)
    assert first["record"] == ci(history, assemble(coordinator, parts), declaration, tmp_path)["record"]
    assert first["observations_total"] == 2
    (parts[0].parent / "frame.png").write_bytes(b"interrupted upload")
    with pytest.raises(ValueError, match="changed shard input"):
        assemble(coordinator, parts)


def test_ci_pixel_policy_and_changed_recording_key(history, declaration, tmp_path):
    image = tmp_path / "game.png"
    Image.new("RGB", (16, 16), "black").save(image)
    clip = dict(file=image.name, run="shot", subject="home")
    first = ci(history, session([clip]), declaration, tmp_path)
    approved = first["observations"][0]["observation"]
    history.apply(Submission(revision="r1", branch="main",
        review=ReviewChange(action="approve", observation=approved, reviewer="test", reason="baseline", expected=[])), tmp_path)
    history.apply(Submission(revision="r1", policies=[
        dict(subject="home", reason="One pixel allowed", allowed_changed_ratio=0.01)]), tmp_path)

    s = session([clip], "r2", parents=["r1"])
    changed = Image.new("RGB", (16, 16), "black")
    changed.putpixel((0, 0), (255, 255, 255))
    changed.save(image)
    tolerated = ci(history, s, declaration, tmp_path)
    assert tolerated["exit_code"] == 0 and tolerated["counts"]["unchanged"] == 1
    Image.new("RGB", (16, 16), "white").save(image)
    rerun = ci(history, s, declaration, tmp_path)
    assert rerun["record"] != tolerated["record"]
    assert rerun["exit_code"] == 1 and rerun["counts"]["visual_change"] == 1
    assert ci(history, s, declaration, tmp_path)["record"] == rerun["record"]

    failure = ci(history, s, declaration, tmp_path, checkout=tmp_path / "missing")
    assert failure["schema_version"] == 1 and failure["exit_code"] == 2
