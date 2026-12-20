import json
from pathlib import Path
import shutil
import subprocess

import pytest

from framediff import cli, recorder
from framediff.contracts import CaptureManifest, GameplayEvent
from framediff.service import list_captures_service

FIXTURES = Path(__file__).parent / "fixtures" / "visual-history"


def init_project(tmp_path, capsys):
    def command(*args, code=0):
        with pytest.raises(SystemExit) as exit:
            cli.main(["--project", str(tmp_path), *map(str, args)])
        response = json.loads(capsys.readouterr().out)
        assert exit.value.code == code, response
        return response.get("data", response)
    command("init")
    return command


@pytest.fixture
def run(tmp_path, capsys):
    return init_project(tmp_path, capsys)


def test_agent_workflow(run, tmp_path):
    for name in ("release", "candidate"):
        run("history", "apply", FIXTURES / (name + ".json"))
    assert run("changes")["checked"] == 1
    game = run("find", "Gameplay")["items"][0]
    assert run("inspect", "game")["subject"] == game["id"]
    assert run("compare", "game", "--base", "main")["changed_ratio"] == 0
    report = tmp_path / "report.html"
    result = run("verify", "--against", "main", "--html", report, code=2)
    assert result["counts"] == {"missing": 3, "unchanged": 1}
    html = report.read_text()
    assert "data:image/png;base64," in html and "data:video/mp4;base64," in html
    assert run("verify", "--fail-on", "changed")["checked"] == 4
    run("verify", "--html", report, code=1)
    assert report.read_text() == html


@pytest.mark.parametrize("git", [False, True])
def test_auto_record(run, monkeypatch, tmp_path, git):
    if git:
        subprocess.run(["git", "init", "-b", "main", str(tmp_path)], check=True, capture_output=True)
        subprocess.run(["git", "-C", str(tmp_path), "-c", "user.name=Test", "-c", "user.email=a@example.org",
                        "commit", "--allow-empty", "-m", "initial"], check=True, capture_output=True)

    def still(stage, *args):
        shutil.copyfile(FIXTURES / "game.png", Path(stage) / "still.png")
        return dict(cancelled=False)

    monkeypatch.setattr(recorder, "helper", still)
    for _ in range(2):
        run("record", "--provider", "wayland", "--still", "menu")
    assert run("inspect", "menu", "--rev", "main" if git else "local")["status"] == "exact"
    assert run("changes")["checked"] == 1


def test_library_search(tmp_path):
    _, _, store, catalog = cli.get_environment(str(tmp_path))
    for i in range(3):
        manifest = CaptureManifest(capture_id=f"game{i}", resolution=(1920, 1080), metadata={"branch": "feature"})
        catalog.register_capture(manifest)
        catalog.register_events(manifest.capture_id, [GameplayEvent(timestamp_ms=100, event="Victory")])
    for term in ["victory", "feature", "1920 × 1080", manifest.created_at[:10]]:
        result = list_captures_service(store, catalog, query=term, offset=1, limit=1)
        assert result["total"] == 3 and len(result["captures"]) == 1


def test_verify_honors_masks_and_escapes_report_text(run, tmp_path):
    from PIL import Image

    for index in range(2):
        Image.new("RGB", (8, 8), ("white", "black")[index]).save(tmp_path / "menu.png")
        data = dict(revision=str(index), observations=[dict(subject="menu", file="menu.png")])
        if index:
            data["parents"] = ["0"]
        else:
            data["subjects"] = [dict(key="menu", kind="screen")]
        submission = tmp_path / "submit.json"
        submission.write_text(json.dumps(data))
        run("history", "apply", submission)
    observation = run("inspect", "menu")["observation"]
    submission.write_text(json.dumps(dict(revision="1", annotation=dict(
        observation=observation, author="QA", text="<script>unsafe</script>"))))
    run("history", "apply", submission)
    report = tmp_path / "issue.html"
    assert run("verify", "--html", report, code=2)["counts"] == {"changed": 1}
    assert "&lt;script&gt;unsafe&lt;/script&gt;" in report.read_text()
    submission.write_text(json.dumps(dict(revision="1", policies=[
        dict(subject="menu", channel_tolerance=255, reason="Test tolerance")])))
    run("history", "apply", submission)
    assert run("verify")["counts"] == {"within_tolerance": 1}


def test_unmarked_video_is_browsable(run, monkeypatch):
    def video(stage, target):
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=64x48:r=10",
                        "-frames:v", "4", "-c:v", "libvpx", str(Path(stage) / "stream.webm")], check=True)
        return dict(cancelled=False, marks=[], pts_ns=[i * 100_000_000 for i in range(4)])

    monkeypatch.setattr(recorder, "helper", video)
    result = run("record", "--provider", "wayland")
    assert run("inspect", "recording")["observation"] == result["observations"][0]


def test_report_does_not_change_verdict(run, tmp_path):
    from PIL import Image

    for i in range(2):
        Image.new("RGBA", (2, 2), (255 * i, 0, 0, 0)).save(tmp_path / "menu.png")
        data = dict(revision=str(i), observations=[dict(subject="menu", file="menu.png")],
                    parents=["0"] if i else [], subjects=[] if i else [dict(key="menu", kind="screen")])
        submission = tmp_path / "map.json"
        submission.write_text(json.dumps(data))
        run("history", "apply", submission)
    plain = run("verify")
    assert plain["counts"] == {"unchanged": 1}
    assert plain == run("verify", "--html", tmp_path / "report.html")


def test_record_branches_share_automatic_screens(tmp_path, monkeypatch, capsys):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(tmp_path), "-c", "user.name=Test",
                                        "-c", "user.email=test@example.org", *args], text=True).strip()

    git("init", "-q", "-b", "main")
    git("commit", "--allow-empty", "-qm", "initial")
    command = init_project(tmp_path, capsys)
    assert git("status", "--porcelain") == "?? framediff.json"

    def still(stage, *args):
        shutil.copyfile(FIXTURES / "game.png", Path(stage) / "still.png")
        return dict(cancelled=False)

    monkeypatch.setattr(recorder, "helper", still)
    for i in range(2):
        if i:
            git("checkout", "-qb", "feature")
        (tmp_path / "game").write_text(str(i))
        command("record", "--provider", "wayland", "--still", "menu")
    assert command("verify", "--against", "main")["counts"] == {"unchanged": 1}


def test_library_sort_before_pagination(tmp_path):
    _, _, store, catalog = cli.get_environment(str(tmp_path))
    for i in range(3):
        catalog.register_capture(CaptureManifest(capture_id=f"game{i}", build=str(i), created_at=str(2-i)))
        catalog.register_events(f"game{i}", [GameplayEvent(timestamp_ms=n, event="go") for n in range(i)])
    for key in ("events_count", "build"):
        page = list_captures_service(store, catalog, sort_by=key, sort_desc=True, limit=1)
        assert page["captures"][0]["capture_id"] == "game2"

def test_html_report_publishes_only_complete_output_and_escapes_mime(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from framediff import quick

    target = tmp_path / "report.html"
    obs = dict(id="original", event=None, start_ms=None, end_ms=None, variant={}, revision="head")
    issue = dict(subject="menu", key="menu", status="changed", head={"exact": obs})
    monkeypatch.setattr(quick, "annotations", lambda *_: [])
    mime = 'image/png; description="quoted"'
    reader = SimpleNamespace(_history=None,
                             evidence=lambda *_, **kw: {"artifacts": [dict(mime=mime, id="preview", bytes=1)]})

    def fail(_):
        raise RuntimeError("artifact temporarily unavailable")

    reader.artifact_bytes = fail
    with pytest.raises(RuntimeError, match="temporarily"):
        quick.report(reader, target, "head", "base", {"head": {}, "base": {}}, {}, [issue])
    assert not list(tmp_path.iterdir())
    reader.artifact_bytes = lambda _: b"x"
    quick.report(reader, target, "head", "base", {"head": {}, "base": {}}, {}, [issue])
    assert 'description=&quot;quoted&quot;' in target.read_text()
