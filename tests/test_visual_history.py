import json
from pathlib import Path
import subprocess
import sys

FIXTURE = Path(__file__).parent / "fixtures/visual-history"


def command(project, *args):
    result = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(project), *args],
                            capture_output=True, text=True)
    assert result.returncode == 0, result.stderr + result.stdout
    return json.loads(result.stdout)["data"]


def test_flow_survives_restart_and_reindex(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"demo"}')
    for name in ("release", "candidate"):
        command(tmp_path, "history", "apply", str(FIXTURE / f"{name}.json"))
    expected = json.loads((FIXTURE / "expected.json").read_text())
    row = command(tmp_path, "history", "show", expected["subject"], "--rev", expected["revision"])
    assert row["coverage"] == expected["coverage"]
    obs = row["observation"]
    assert (obs["revision"], obs["at_ms"], obs["end_ms"]) == ("release-1", 400, 700)
    command(tmp_path, "reindex")
    restored = command(tmp_path, "history", "show", row["id"], "--rev", "release-1")
    assert restored["observation"]["id"] == obs["id"]
    assert restored["coverage"] == "observed"
    assert command(tmp_path, "history", "show", "win", "--rev", "release-1")["label"] == "Victory"
    assert command(tmp_path, "history", "show", "win", "--rev", "feature")["label"] == "Results"


def test_imported_bundle_mark_and_unknown_variant(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"demo"}')
    command(tmp_path, "history", "apply", str(FIXTURE / "release.json"))
    command(tmp_path, "ingest", str(FIXTURE / "flow.mp4"), "--events", str(FIXTURE / "events.jsonl"))
    report = command(tmp_path, "history", "migrate")
    capture, = report["unassigned"]
    receipt = command(tmp_path, "observe", "finish", "--rev", "release-1", "--capture", capture,
                      "--at-ms", "400", "--end-ms", "700", "--event", "finish_pressed", "--occurrence", "0")
    marked = command(tmp_path, "history", "observation", receipt["observations"][0], "--project-id", receipt["project"])
    assert marked["capture"] == capture
    assert marked["event"] == "finish_pressed"
    assert marked["occurrence"] == 0
    assert command(tmp_path, "history", "migrate")["unassigned"] == []
    known = command(tmp_path, "history", "show", "finish", "--rev", "release-1",
                    "--variant", '{"viewport":[96,64],"locale":"fa-IR"}')
    assert known["coverage"] == "missing"
    assert known["match"] == "alternate_variant"


def test_correction_and_still_media(tmp_path):
    from fastapi.testclient import TestClient
    from framediff.server import create_app

    (tmp_path / "observer.json").write_text('{"project_id":"demo"}')
    receipt = command(tmp_path, "history", "apply", str(FIXTURE / "release.json"))
    command(tmp_path, "history", "apply", str(FIXTURE / "candidate.json"))
    project = receipt["project"]
    original = command(tmp_path, "history", "show", "game", "--rev", "release-1")["observation"]

    with TestClient(create_app(tmp_path), base_url="http://localhost") as client:
        path = f"/api/v1/history/observations/{original['id']}/media"
        response = client.get(path, params={"project": project, "frame": 0})
        assert response.status_code == 200
        assert response.headers["content-type"] == "image/png"
        assert response.content == (FIXTURE / "game.png").read_bytes()
        assert "clock" not in original
        assert "frame" not in original

        params = {"project": project, "rev": "candidate-2"}
        body = {"observation": original["id"], "subject": "results", "reason": "Manual observation correction"}
        endpoint = "/api/v1/history/assignment"
        assert client.post(endpoint, params=params, json=body).status_code == 403
        token = client.get("/api/v1/session").json()["csrf_token"]
        assert client.post(endpoint, params=params, json=body, headers={"X-CSRF-Token": token}).status_code == 200
        assert client.get(path, params={"project": project, "frame": 0}).content == response.content

    same = command(tmp_path, "history", "show", "game", "--rev", "release-1")["observation"]
    assert same["id"] == original["id"]
    candidates = command(tmp_path, "history", "show", "results", "--rev", "candidate-2")["history"]
    assert any(o["id"] == original["id"] and o["assignment"]["reason"] == body["reason"] for o in candidates)


def test_explicit_git_producer_detached_and_dirty(tmp_path):
    def git(*args):
        return subprocess.check_output(["git", "-C", str(tmp_path), *args], text=True).strip()

    git("init", "-q")
    config = tmp_path / "observer.json"
    config.write_text('{"project_id":"demo"}')
    definition = tmp_path / "map.json"
    definition.write_text('{"subjects":[{"key":"game","kind":"screen"}]}')
    git("add", "observer.json", "map.json")
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "Reference")
    head = git("rev-parse", "HEAD")
    git("checkout", "--detach", "-q")
    clean = command(tmp_path, "history", "apply", str(definition), "--producer-checkout", str(tmp_path))
    assert clean["revision"] == head
    (tmp_path / "scene.txt").write_text("Dirty content")
    definition.write_text("{}")
    dirty = command(tmp_path, "history", "apply", str(definition), "--producer-checkout", str(tmp_path))
    row = command(tmp_path, "map", "--full", "--rev", dirty["revision"])
    assert dirty["revision"].startswith(head + "-dirty-")
    assert row["revision_data"]["parents"] == [head]
    assert row["subjects"][0]["id"] == clean["subjects"][0]
