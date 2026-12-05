"""Focused acceptance test suite covering edge cases and guarantees required by FrameDiff inspector."""

import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from framediff.catalog import Catalog
from framediff.contracts import CaptureManifest, GameplayEvent
from framediff.server import create_app
from framediff.service import (
    compare_captures_service,
    crop_service,
    extract_audio_service,
    extract_frame_service,
    sync_captures_from_disk,
)
from framediff.store import ArtifactStore


@pytest.fixture
def advanced_project(tmp_path: Path, sample_video: Path):
    proj_dir = tmp_path / "advanced_proj"
    proj_dir.mkdir()
    art_dir = proj_dir / ".game-observer"
    art_dir.mkdir()

    cfg = {"schema_version": 1, "project_id": "advanced-test", "artifact_dir": ".game-observer"}
    (proj_dir / "observer.json").write_text(json.dumps(cfg))

    store = ArtifactStore(base_dir=art_dir)
    catalog = Catalog(art_dir / "catalog.db")

    # Capture 1: Baseline
    m1 = CaptureManifest(
        capture_id="cap_base_001",
        project_id="advanced-test",
        scenario="town_square",
        build="v1.0.0",
        seed=42,
        resolution=(1920, 1080),
        time_sync={"event_clock": "video_relative"},
        frames=[
            {"frame_index": 0, "sim_tick": 0, "sim_time_ms": 0, "encoded_pts_ms": 0},
            {"frame_index": 1, "sim_tick": 30, "sim_time_ms": 500, "encoded_pts_ms": 500},
        ],
    )
    ev1 = [
        GameplayEvent(timestamp_ms=100, event="player_spawn", sim_tick=6),
        GameplayEvent(timestamp_ms=500, event="bell_rung", sim_tick=30),
        GameplayEvent(timestamp_ms=800, event="bell_rung", sim_tick=48),  # Repeated event
    ]
    store.create_capture_bundle("cap_base_001", sample_video, m1, ev1, {"objects": {}})

    # Capture 2: Target (different build, mismatched resolution for testing caveats)
    m2 = CaptureManifest(
        capture_id="cap_target_002",
        project_id="advanced-test",
        scenario="town_square",
        build="v1.1.0",
        seed=42,
        resolution=(1280, 720),
        time_sync={"event_clock": "video_relative"},
        frames=[
            {"frame_index": 0, "sim_tick": 0, "sim_time_ms": 0, "encoded_pts_ms": 0},
            {"frame_index": 1, "sim_tick": 30, "sim_time_ms": 500, "encoded_pts_ms": 500},
        ],
    )
    ev2 = [
        GameplayEvent(timestamp_ms=100, event="player_spawn", sim_tick=6),
        GameplayEvent(timestamp_ms=500, event="bell_rung", sim_tick=30),
    ]
    store.create_capture_bundle("cap_target_002", sample_video, m2, ev2, {"objects": {}})

    sync_captures_from_disk(store, catalog)
    return proj_dir, store, catalog


def test_comparison_mismatches_and_event_occurrences(advanced_project):
    """Verify comparison detects resolution/build caveats and handles repeated event occurrences."""
    proj_dir, store, catalog = advanced_project

    # Compare aligning on 1st occurrence of repeated event 'bell_rung'
    arts, meta, op = compare_captures_service(
        store=store,
        catalog=catalog,
        before_capture_id="cap_base_001",
        after_capture_id="cap_target_002",
        event_name="bell_rung",
        event_occurrence=0,
        generate_clip=False,
        generate_diff=True,
    )

    assert op.status == "succeeded"
    assert meta["before_timestamp_ms"] == 500
    assert meta["after_timestamp_ms"] == 500

    # Verify resolution mismatch caveat surfaced
    caveat_types = [c["type"] for c in meta["caveats"]]
    assert "resolution_mismatch" in caveat_types
    assert "build_difference" in caveat_types

    # Verify diff image artifact generated and metrics note present
    diff_art = next(a for a in arts if a.kind == "diff")
    assert "metrics_basis" in diff_art.transform_params


def test_absent_audio_rejection(tmp_path: Path):
    """When capture video has no audio stream, audio extraction must raise clear error without fabricating audio."""
    import subprocess
    proj_dir = tmp_path / "no_audio_proj"
    proj_dir.mkdir()
    art_dir = proj_dir / ".game-observer"
    art_dir.mkdir()
    store = ArtifactStore(base_dir=art_dir)
    catalog = Catalog(art_dir / "catalog.db")

    # Generate an MP4 without audio stream (-an)
    no_audio_video = tmp_path / "silent_no_stream.mp4"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "lavfi", "-i", "testsrc=duration=1:size=320x240:rate=10", "-an", "-c:v", "libx264", str(no_audio_video)],
        capture_output=True,
        check=True,
    )

    manifest = CaptureManifest(capture_id="cap_no_audio", project_id="test", scenario="silent")
    store.create_capture_bundle("cap_no_audio", no_audio_video, manifest, [], {})
    sync_captures_from_disk(store, catalog)

    with pytest.raises(ValueError, match="no audio stream"):
        extract_audio_service(
            store=store,
            catalog=catalog,
            capture_id="cap_no_audio",
            from_ms=0,
            to_ms=500,
        )


def test_interrupted_jobs_reconciliation(advanced_project):
    """Operations left in 'running' or 'queued' upon restart must be marked 'interrupted'."""
    proj_dir, store, catalog = advanced_project

    # Manually insert an abandoned running operation into SQLite
    catalog.record_operation_start(
        op_id="op_abandoned_999",
        name="extract_clip",
        caller="cli",
        status="running",
    )

    # Calling reconcile should transition it to interrupted
    count = catalog.reconcile_interrupted_operations()
    assert count >= 1

    abandoned = catalog.get_operation("op_abandoned_999")
    assert abandoned.status == "interrupted"
    assert "terminated" in abandoned.error.lower()


def test_cached_derivation_reuse_recording(advanced_project):
    """Repeated extraction of the same frame must record cached reuse in outputs."""
    _, store, catalog = advanced_project

    # First extraction
    art1, op1 = extract_frame_service(store, catalog, "cap_base_001", at_ms=300)
    assert op1.outputs.get("cached") is False

    # Second extraction at same timestamp
    art2, op2 = extract_frame_service(store, catalog, "cap_base_001", at_ms=300)
    assert art2.id == art1.id
    assert op2.outputs.get("cached") is True


def test_nested_crops_ancestry_and_coordinate_accumulation(advanced_project):
    """Nested crops must accumulate original rectangle coordinates and preserve parent ID."""
    _, store, catalog = advanced_project

    art_frame, _ = extract_frame_service(store, catalog, "cap_base_001", at_ms=100)

    # First crop: (100, 100, 400, 300)
    crop1, _ = crop_service(store, catalog, art_frame.id, (100, 100, 400, 300))
    assert crop1.crop_rect == (100, 100, 400, 260)
    assert crop1.transform_params["requested_rect"] == [100, 100, 400, 300]
    assert crop1.source_artifact_id == art_frame.id

    # Second nested crop from crop1: relative (50, 40, 100, 80)
    # Original coordinates should be (100+50, 100+40, 100, 80) = (150, 140, 100, 80)
    crop2, _ = crop_service(store, catalog, crop1.id, (50, 40, 100, 80))
    assert crop2.crop_rect == (150, 140, 100, 80)
    assert crop2.source_artifact_id == crop1.id
    assert crop2.transform_params["parent_artifact_id"] == crop1.id
