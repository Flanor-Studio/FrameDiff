"""The replay CLI and Inspector read the same recorded, playable graph."""

import json
from pathlib import Path
import subprocess
import sys
import time

from fastapi.testclient import TestClient
from framediff.server import create_app


def test_record_browse_explore_and_keep_last_good_replay(mock_project):
    adapter = mock_project / "devtools" / "mock_adapter.py"
    adapter.write_text("""
import json
from pathlib import Path
import shutil
import sys

request = json.load(sys.stdin)
if request["operation"] == "capabilities":
    print(json.dumps(dict(operation="capabilities", data=dict(scenarios=["replay"]))))
    sys.exit()
assert request["scenario"] == "replay"
output = Path(request["output_dir"])
shutil.copyfile(Path("recording.mp4"), output / "video.mp4")
(output / "manifest.json").write_text(json.dumps({
    "capture_id": output.name, "project_id": "mock-game", "build": "test-build",
    "time_sync": {"event_clock": "video_relative"}
}))
events = []
view = "menu"
def event(name, ms, **data):
    events.append(dict(event="replay." + name, timestamp_ms=ms, data=data))
def observe(ms):
    control = "play" if view == "menu" else "back"
    event("view", ms, screen=view, state={"active": view == "game"}, controls=[dict(id=control, rect=[30, 30, 80, 25])])
observe(100)
for ordinal, step in enumerate(request["parameters"]["steps"]):
    button = step["input"]
    event("input", 300 + 800 * ordinal, input=button)
    if button == "play":
        view = "game"
    elif button == "back":
        view = "menu"
    else:
        raise ValueError(button)
    observe(900 + 800 * ordinal)
(output / "events.jsonl").write_text("\\n".join(map(json.dumps, events)))
print(json.dumps(dict(ok=True, operation=request["operation"])))
""")
    declaration = {
        "schema_version": 1, "start": "title",
        "views": {"title": {"label": "Title", "screen": "menu"}, "level": {"label": "Level 1", "screen": "game", "state": {"active": True}}},
        "journeys": {"main": [{"input": "play", "target": "level"}, {"input": "back", "target": "title"}]},
    }
    plan = mock_project / "replay.json"
    plan.write_text(json.dumps(declaration))

    def framediff(*args, success=True):
        result = subprocess.run(
            [sys.executable, "-m", "framediff.cli", "--project", str(mock_project), "replay", *args],
            capture_output=True, text=True,
        )
        response = json.loads(result.stdout)
        assert response["ok"] == success, result.stdout
        assert result.returncode == (0 if success else 1)
        return response

    first = framediff("capture")["data"]
    level = framediff("show", "level")["data"]
    assert [entry["key"] for entry in framediff("list", "LEVEL 1")["data"]["views"]] == ["level"]
    click = first["views"]["title"]["actions"][0]
    assert click["target"] == "level"
    assert click["rect"] == [30, 30, 80, 25]
    assert level["actions"][0]["target"] == "title"
    assert level["capture_id"] == first["journeys"][0]["capture_id"]

    with TestClient(create_app(mock_project), base_url="http://localhost") as browser:
        assert browser.get("/api/v1/replay").json()["data"] == first
        assert browser.get(f"/api/v1/media/{click['clip']}").content
        assert browser.get(f"/api/v1/media/{level['poster']}").content.startswith(b"\x89PNG")
        assert browser.post("/api/v1/replay/capture", json={"view": "level"}).status_code == 403
        csrf = browser.get("/api/v1/session").json()["csrf_token"]
        job = browser.post("/api/v1/replay/capture", json={"view": "level"}, headers={"X-CSRF-Token": csrf})
        assert job.status_code == 202
        for _ in range(100):
            state = browser.get(f"/api/v1/jobs/{job.json()['job_id']}").json()["job"]
            if state["status"] in {"succeeded", "failed"}:
                break
            time.sleep(0.05)
        assert state["status"] == "succeeded", state
        assert state["result"]["capture_id"] != level["capture_id"]

    recaptured = framediff("capture", "level")["data"]
    assert recaptured["screen"] == level["screen"]
    assert recaptured["capture_id"] != level["capture_id"]
    assert recaptured["link"] == recaptured["capture_link"]
    assert Path(recaptured["poster_path"]).read_bytes() == Path(level["poster_path"]).read_bytes()
    discovered = framediff("explore", "play")["data"]
    assert discovered["controls"][0]["id"] == "back"

    declaration["views"]["level"]["state"]["active"] = False
    plan.write_text(json.dumps(declaration))
    failure = framediff("capture", success=False)
    assert "expected active=False, observed True" in failure["error"]
    assert framediff("show")["data"] == first

    declaration["views"]["level"]["state"]["active"] = True
    plan.write_text(json.dumps(declaration))
    result = subprocess.run(
        [sys.executable, "-m", "framediff.cli", "--project", str(mock_project), "refresh"],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stdout
    refreshed = json.loads(result.stdout)["data"]
    assert refreshed["captures"] == {}
    assert refreshed["replay_views"] == 2
    assert refreshed["journeys"] == 1
    assert refreshed["revision"]
    assert framediff("show", "level")["data"]["capture_id"] != level["capture_id"]
