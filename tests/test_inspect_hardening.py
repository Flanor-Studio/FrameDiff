"""Regression tests for hardened inspection, provenance tracking, and historical isolation."""

import json
from pathlib import Path
import subprocess
import sys
import pytest

from framediff.catalog import Catalog
from framediff.contracts import CaptureManifest
from framediff.store import ArtifactStore


def run_gobs(*args: str, cwd: Path) -> subprocess.CompletedProcess:
    cmd = [sys.executable, "-m", "framediff.cli", *args]
    return subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, check=False)


def test_historical_inspection_isolation(mock_project: Path, sample_video: Path):
    """Historical inspection must only read recorded runtime state and never silently fall back to live code."""
    store = ArtifactStore(base_dir=mock_project / ".game-observer")
    catalog = Catalog(mock_project / ".game-observer" / "catalog.db")

    cap_id = "cap_historical_001"
    manifest = CaptureManifest(capture_id=cap_id, project_id="mock-game")

    # Only record 'recorded_prop', deliberately omit other objects
    runtime_data = {
        "provenance": "running_scene_instance",
        "objects": {
            "known_obj": {
                "color": "#112233",
                "intensity": 1.0
            }
        }
    }
    store.create_capture_bundle(
        capture_id=cap_id,
        video_src=sample_video,
        manifest=manifest,
        runtime_data=runtime_data
    )
    catalog.register_capture(manifest)

    # 1. Query recorded object -> succeeds with state_scope = recorded_runtime
    res_known = run_gobs("inspect", cap_id, "--object", "known_obj", cwd=mock_project)
    assert res_known.returncode == 0
    data_known = json.loads(res_known.stdout)
    assert data_known["ok"] is True
    assert data_known["data"]["state_scope"] == "recorded_runtime"
    assert data_known["data"]["details"]["color"] == "#112233"

    # 2. Query object that exists in live adapter ('reward_glow') but WAS NOT recorded in this capture
    # It must fail and NOT silently query the adapter!
    res_unrecorded = run_gobs("inspect", cap_id, "--object", "reward_glow", cwd=mock_project)
    assert res_unrecorded.returncode == 1
    data_unrecorded = json.loads(res_unrecorded.stdout)
    assert data_unrecorded["ok"] is False
    assert "was not recorded in capture" in data_unrecorded["error"]


def test_live_and_source_inspection(mock_project: Path):
    """Explicit --live flag queries actual_live_runtime; --scope source queries source_declaration."""
    # 1. Query live supported object
    res_live = run_gobs("inspect", "--live", "--object", "reward_glow", cwd=mock_project)
    assert res_live.returncode == 0
    data_live = json.loads(res_live.stdout)
    assert data_live["ok"] is True
    assert data_live["data"]["state_scope"] == "actual_live_runtime"
    assert data_live["data"]["details"]["intensity"] == 2.5

    # 2. Query source declaration
    res_src = run_gobs("inspect", "--scope", "source", "--object", "reward_glow", cwd=mock_project)
    assert res_src.returncode == 0
    data_src = json.loads(res_src.stdout)
    assert data_src["ok"] is True
    assert data_src["data"]["state_scope"] == "source_declaration"
    assert data_src["data"]["details"]["intensity"] == 2.5

    # 3. Query live unsupported object
    res_unsupp = run_gobs("inspect", "--live", "--object", "unsupported_shader_debug", cwd=mock_project)
    assert res_unsupp.returncode == 1
    data_unsupp = json.loads(res_unsupp.stdout)
    assert data_unsupp["ok"] is False
    assert data_unsupp["data"]["supported"] is False
    assert data_unsupp["data"]["state_scope"] == "actual_live_runtime"

    # 4. Query source unsupported object
    res_unsupp_src = run_gobs("inspect", "--scope", "source", "--object", "unsupported_shader_debug", cwd=mock_project)
    assert res_unsupp_src.returncode == 1
    data_unsupp_src = json.loads(res_unsupp_src.stdout)
    assert data_unsupp_src["ok"] is False
    assert data_unsupp_src["data"]["supported"] is False
    assert data_unsupp_src["data"]["state_scope"] == "source_declaration"


def test_decoupled_time_model_and_frame_metadata_contracts():
    """Verify that CaptureManifest and GameplayEvent contracts preserve decoupled timing and per-frame metadata."""
    from framediff.contracts import GameplayEvent

    frame_records = [
        {
            "frame_index": 0,
            "sim_tick": 0,
            "sim_time_ms": 0,
            "acquisition_wall_time_ms": 1120,
            "encoded_pts_ms": 0,
        },
        {
            "frame_index": 12,
            "sim_tick": 36,
            "sim_time_ms": 600,
            "acquisition_wall_time_ms": 6190,
            "encoded_pts_ms": 600,
        },
    ]

    time_model = {
        "model": "decoupled_fixed_timestep",
        "simulation_hertz": 60,
        "simulation_step_seconds": 1 / 60,
        "recording_fps": 20,
        "recording_frame_interval_ms": 50,
        "sim_ticks_per_frame": 3,
        "clocks_reset_at_event": "entered_square_clocks_reset",
    }

    manifest = CaptureManifest(
        capture_id="cap_test_decoupled",
        project_id="test-game",
        scenario="spawn_square",
        time_model=time_model,
        frames=frame_records,
    )

    dumped = manifest.model_dump_json()
    reloaded = CaptureManifest.model_validate_json(dumped)

    assert reloaded.time_model["model"] == "decoupled_fixed_timestep"
    assert reloaded.time_model["simulation_hertz"] == 60
    assert reloaded.time_model["recording_fps"] == 20
    assert len(reloaded.frames) == 2
    assert reloaded.frames[1]["sim_tick"] == 36
    assert reloaded.frames[1]["sim_time_ms"] == 600
    assert reloaded.frames[1]["encoded_pts_ms"] == 600
    assert reloaded.frames[1]["acquisition_wall_time_ms"] == 6190

    # Verify GameplayEvent with sim_tick and sim_time_ms
    event = GameplayEvent(
        timestamp_ms=600,
        event="fountain_observed",
        sim_tick=36,
        sim_time_ms=600,
        data={"landmark": "fountain"},
    )
    ev_dump = event.model_dump_json()
    ev_reloaded = GameplayEvent.model_validate_json(ev_dump)
    assert ev_reloaded.sim_tick == 36
    assert ev_reloaded.sim_time_ms == 600
    assert ev_reloaded.timestamp_ms == 600


def test_inspect_scope_command_semantics(mock_project: Path):
    """Verify scope validation: recorded requires capture ID; scope values are strictly checked."""
    # Calling inspect with --scope recorded but without capture ID must fail
    res = run_gobs("inspect", "--scope", "recorded", "--object", "reward_glow", cwd=mock_project)
    assert res.returncode == 1
    data = json.loads(res.stdout)
    assert data["ok"] is False
    assert "Capture ID is required for recorded runtime inspection" in data["error"]
