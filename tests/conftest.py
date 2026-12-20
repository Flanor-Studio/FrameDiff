"""Pytest fixtures for generating synthetic test media and mock project environments."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import pytest


@pytest.fixture(scope="session")
def sample_video(tmp_path_factory) -> Path:
    """Generate a 3-second 640x360 synthetic MP4 video with audio tone and test patterns."""
    temp_dir = tmp_path_factory.mktemp("media")
    video_path = temp_dir / "sample_recording.mp4"

    # Use ffmpeg testsrc and sine audio to generate a 3-second clip
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=3:size=640x360:rate=30",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=1000:duration=3",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, check=False)
    assert res.returncode == 0, f"Failed generating test video: {res.stderr.decode()}"
    return video_path


@pytest.fixture
def mock_project(tmp_path: Path, sample_video: Path) -> Path:
    """Set up a mock game project directory with observer.json, mock adapter, and sample recording."""
    project_dir = tmp_path / "my_game"
    project_dir.mkdir(parents=True)

    devtools_dir = project_dir / "devtools"
    devtools_dir.mkdir(parents=True)

    adapter_script = devtools_dir / "mock_adapter.py"
    adapter_script.write_text(
        """import sys
import json
import shutil
from pathlib import Path

def main():
    try:
        raw = sys.stdin.read()
        req = json.loads(raw)
    except Exception as e:
        json.dump({"schema_version": 1, "ok": False, "supported": False, "operation": "unknown", "error": str(e)}, sys.stdout)
        return

    op = req.get("operation")
    if op == "capabilities":
        resp = {
            "schema_version": 1,
            "ok": True,
            "supported": True,
            "operation": op,
            "data": {
                "operations": ["capabilities", "capture", "assets", "inspect"],
                "supported_objects": ["reward_popup", "reward_glow", "player_avatar"]
            }
        }
    elif op == "capture":
        scenario = req.get("scenario")
        output_dir = Path(req.get("output_dir"))
        output_dir.mkdir(parents=True, exist_ok=True)

        # Copy sample video as video.mp4
        src_video = Path(__file__).resolve().parent.parent / "recording.mp4"
        if src_video.exists():
            shutil.copy(src_video, output_dir / "video.mp4")

        # Write manifest.json
        manifest = {
            "schema_version": 1,
            "capture_id": output_dir.name,
            "project_id": "mock-game",
            "scenario": scenario,
            "resolution": [640, 360],
            "time_sync": {"event_clock": "video_relative", "precision_ms": 1.0, "event_offset_ms": 0}
        }
        (output_dir / "manifest.json").write_text(json.dumps(manifest))

        # Write events.jsonl
        events = [
            {"timestamp_ms": 500, "event": "scenario_start", "data": {"scenario": scenario}},
            {"timestamp_ms": 1200, "event": "reward_started", "data": {"type": "gold", "amount": 100}},
            {"timestamp_ms": 2500, "event": "scenario_end", "data": {"status": "success"}}
        ]
        with open(output_dir / "events.jsonl", "w") as f:
            for ev in events:
                f.write(json.dumps(ev) + "\\n")

        # Write runtime.json
        runtime = {
            "objects": {
                "reward_glow": {
                    "active": True,
                    "shader": "Custom/AdditiveGlow",
                    "intensity": 2.5,
                    "color": "#FFD700"
                }
            }
        }
        (output_dir / "runtime.json").write_text(json.dumps(runtime))

        resp = {
            "schema_version": 1,
            "ok": True,
            "supported": True,
            "operation": op,
            "data": {"scenario": scenario, "recorded_duration_ms": 3000}
        }
    elif op == "assets":
        resp = {
            "schema_version": 1,
            "ok": True,
            "supported": True,
            "operation": op,
            "data": {
                "assets": [
                    {
                        "id": "asset_reward_glow_mat",
                        "path": "Assets/Materials/RewardGlow.mat",
                        "type": "material",
                        "dependencies": ["Assets/Textures/Flare.png"],
                        "metadata": {"name": "Reward Glow Material", "shader": "Custom/AdditiveGlow"}
                    },
                    {
                        "id": "asset_coin_sfx",
                        "path": "Assets/Audio/CoinCollect.wav",
                        "type": "audio",
                        "dependencies": [],
                        "metadata": {"duration_s": 0.8, "channels": 2}
                    }
                ]
            }
        }
    elif op == "inspect":
        obj = req.get("object_name")
        if obj == "reward_glow":
            resp = {
                "schema_version": 1,
                "ok": True,
                "supported": True,
                "operation": op,
                "data": {
                    "object": obj,
                    "active": True,
                    "shader": "Custom/AdditiveGlow",
                    "intensity": 2.5
                }
            }
        elif obj == "unsupported_shader_debug":
            resp = {
                "schema_version": 1,
                "ok": False,
                "supported": False,
                "operation": op,
                "error": "Object inspection unsupported for requested object."
            }
        else:
            resp = {
                "schema_version": 1,
                "ok": False,
                "supported": True,
                "operation": op,
                "error": f"Object {obj} not found."
            }
    else:
        resp = {
            "schema_version": 1,
            "ok": False,
            "supported": False,
            "operation": op,
            "error": f"Operation '{op}' not supported"
        }

    json.dump(resp, sys.stdout)

if __name__ == '__main__':
    main()
"""
    )

    # Copy sample recording into project dir
    import shutil
    shutil.copy(sample_video, project_dir / "recording.mp4")

    # Write observer.json
    observer_cfg = {
        "schema_version": 1,
        "project_id": "my-game",
        "adapter_command": [sys.executable, "devtools/mock_adapter.py"],
        "artifact_dir": ".game-observer",
        "asset_roots": ["Assets"],
        "scenario_dir": "devtools/scenarios"
    }
    (project_dir / "observer.json").write_text(json.dumps(observer_cfg, indent=2))

    return project_dir


@pytest.fixture
def sampled_time_manifest():
    """A gameplay track sampled more sparsely than its simulation ticks."""
    from framediff.contracts import CaptureManifest

    return CaptureManifest(
        capture_id="sampled",
        time_sync={"event_clock": "simulation", "precision_ms": 2},
        frames=[
            {"frame_index": 0, "sim_tick": 0, "sim_time_ms": 0, "encoded_pts_ms": 0},
            {"frame_index": 2, "sim_tick": 6, "sim_time_ms": 100, "encoded_pts_ms": 80},
            {"frame_index": 4, "sim_tick": 12, "sim_time_ms": 200, "encoded_pts_ms": 160},
        ],
    )
