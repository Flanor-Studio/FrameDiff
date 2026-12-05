"""Tests for publication, staged validation, audit, reindex, and owner-aware recovery."""

from __future__ import annotations

import concurrent.futures
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import pytest

from framediff.adapters import AdapterClient
from framediff.catalog import Catalog, is_process_alive
from framediff.contracts import (
    AdapterRequest,
    Artifact,
    CaptureManifest,
    GameplayEvent,
    ProjectConfig,
)
from framediff.media import compute_file_hash
from framediff.publication import (
    PublicationError,
    SidecarValidationError,
    audit_captures,
    publish_capture,
    publish_ingest,
    reindex_captures,
    sync_captures,
    validate_events_file,
    validate_runtime_file,
)
from framediff.store import ArtifactStore


def test_publish_ingest_staged_success(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    cap_id = "cap_ingest_001"
    manifest = CaptureManifest(
        capture_id=cap_id,
        project_id="test_proj",
        scenario="combat_boss",
        build="v1.2.0",
    )

    events_file = tmp_path / "events.jsonl"
    events_file.write_text(
        json.dumps({"timestamp_ms": 100, "event": "spawn", "data": {"type": "boss"}}) + "\n"
        + json.dumps({"timestamp_ms": 300, "event": "hit", "sim_tick": 15}) + "\n"
    )

    runtime_file = tmp_path / "runtime.json"
    runtime_file.write_text(json.dumps({"boss_hp": 100, "phase": 1}))

    cap_dir, vid_art, adapter_data = publish_ingest(
        store,
        catalog,
        sample_video,
        manifest,
        events_path=events_file,
        runtime_path=runtime_file,
    )

    assert cap_dir.is_dir()
    assert (cap_dir / "video.mp4").is_file()
    assert (cap_dir / "manifest.json").is_file()
    assert (cap_dir / "events.jsonl").is_file()
    assert (cap_dir / "runtime.json").is_file()
    assert (cap_dir / "complete.json").is_file()

    # Verification of complete.json record
    comp = store.load_completion(cap_id)
    assert comp is not None
    assert comp["bundle_version"] == 2
    assert "video.mp4" in comp["files"]
    assert "manifest.json" in comp["files"]
    assert "events.jsonl" in comp["files"]
    assert "runtime.json" in comp["files"]

    # Manifest resolution measured by probe
    loaded_manifest = store.load_manifest(cap_id)
    assert loaded_manifest is not None
    assert loaded_manifest.resolution == (640, 360)
    assert loaded_manifest.bundle_version == 2

    # Catalog registration
    assert catalog.get_capture(cap_id) is not None
    assert catalog.get_artifact(vid_art.id) is not None

    # Events in catalog
    cat_events = catalog.get_events(cap_id)
    assert len(cat_events) == 2
    assert cat_events[0].source_order == 0
    assert cat_events[0].occurrence == 0
    assert cat_events[1].source_order == 1
    assert cat_events[1].sim_tick == 15

    # File immutability check
    video_mode = (cap_dir / "video.mp4").stat().st_mode
    assert not (video_mode & 0o222), "Files should be read-only after publication"


def test_malformed_sidecar_diagnostics(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    # 1. Malformed JSON on line 2 of events.jsonl
    bad_events_syntax = tmp_path / "bad_syntax.jsonl"
    bad_events_syntax.write_text(
        '{"timestamp_ms": 100, "event": "start"}\n'
        '{"timestamp_ms": 200, "event": "broken", invalid_json\n'
        '{"timestamp_ms": 300, "event": "end"}\n'
    )

    with pytest.raises(SidecarValidationError) as exc_info:
        publish_ingest(
            store,
            catalog,
            sample_video,
            {"capture_id": "cap_bad_syntax"},
            events_path=bad_events_syntax,
        )
    err = str(exc_info.value)
    assert "bad_syntax.jsonl" in err
    assert "line 2" in err

    # Verify failed work was preserved as incomplete in staging
    staging_dirs = list(store.staging_dir.glob("ingest_cap_bad_syntax*"))
    assert len(staging_dirs) >= 1
    assert (staging_dirs[0] / "incomplete.json").is_file()

    # 2. Schema validation error in events.jsonl (missing timestamp_ms on line 2)
    bad_events_schema = tmp_path / "bad_schema.jsonl"
    bad_events_schema.write_text(
        '{"timestamp_ms": 100, "event": "start"}\n'
        '{"event": "missing_ts"}\n'
    )
    with pytest.raises(SidecarValidationError) as exc_info:
        publish_ingest(
            store,
            catalog,
            sample_video,
            {"capture_id": "cap_bad_schema"},
            events_path=bad_events_schema,
        )
    err = str(exc_info.value)
    assert "bad_schema.jsonl" in err
    assert "line 2" in err

    # 3. Malformed runtime.json
    bad_runtime = tmp_path / "bad_runtime.json"
    bad_runtime.write_text('{"unclosed_brace": true,')
    with pytest.raises(SidecarValidationError) as exc_info:
        publish_ingest(
            store,
            catalog,
            sample_video,
            {"capture_id": "cap_bad_runtime"},
            runtime_path=bad_runtime,
        )
    err = str(exc_info.value)
    assert "bad_runtime.json" in err


def test_publish_capture_success_and_staging(mock_project: Path, tmp_path: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    cfg = ProjectConfig(
        project_id="my-game",
        adapter_command=["python3", "devtools/mock_adapter.py"],
    )
    client = AdapterClient(cfg, project_dir=mock_project)

    manifest = CaptureManifest(
        capture_id="cap_adapter_001",
        scenario="reward_popup",
        build="build_test_10",
    )

    cap_dir, vid_art, adapter_data = publish_capture(store, catalog, client, manifest)

    assert cap_dir.is_dir()
    assert (cap_dir / "video.mp4").is_file()
    assert (cap_dir / "complete.json").is_file()

    loaded_manifest = store.load_manifest("cap_adapter_001")
    assert loaded_manifest is not None
    # Caller scenario and build override
    assert loaded_manifest.scenario == "reward_popup"
    assert loaded_manifest.build == "build_test_10"
    assert loaded_manifest.bundle_version == 2
    assert loaded_manifest.resolution == (640, 360)

    # Events registered
    events = catalog.get_events("cap_adapter_001")
    assert len(events) == 3
    assert events[0].event == "scenario_start"
    assert events[0].source_order == 0
    assert events[0].occurrence == 0


def test_empty_adapter_success_rejection(tmp_path: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    # Adapter script that exits 0 and returns ok=True but produces no video
    dummy_adapter = tmp_path / "empty_adapter.py"
    dummy_adapter.write_text(
        "import sys, json\n"
        "req = json.loads(sys.stdin.read())\n"
        "json.dump({'schema_version': 1, 'ok': True, 'supported': True, 'operation': req.get('operation'), 'data': {}}, sys.stdout)\n"
    )

    cfg = ProjectConfig(
        project_id="test",
        adapter_command=["python3", str(dummy_adapter)],
    )
    client = AdapterClient(cfg, project_dir=tmp_path)

    manifest = CaptureManifest(capture_id="cap_empty_fail", scenario="empty_test")

    with pytest.raises(PublicationError) as exc_info:
        publish_capture(store, catalog, client, manifest)

    assert "valid video recording" in str(exc_info.value).lower()

    # Preserved as incomplete
    staging_dirs = list(store.staging_dir.glob("capture_cap_empty_fail*"))
    assert len(staging_dirs) >= 1
    assert (staging_dirs[0] / "incomplete.json").is_file()


def test_adapter_nonzero_exit_and_timeout(tmp_path: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    # Nonzero exit script
    failing_adapter = tmp_path / "fail_adapter.py"
    failing_adapter.write_text(
        "import sys\n"
        "sys.stderr.write('Fatal crash in game engine\\n')\n"
        "sys.exit(1)\n"
    )
    cfg_fail = ProjectConfig(project_id="test", adapter_command=["python3", str(failing_adapter)])
    client_fail = AdapterClient(cfg_fail, project_dir=tmp_path)

    with pytest.raises(PublicationError) as exc_info:
        publish_capture(store, catalog, client_fail, CaptureManifest(capture_id="cap_fail", scenario="fail"))
    assert "Adapter capture failed" in str(exc_info.value)

    # Mismatched operation
    mismatch_adapter = tmp_path / "mismatch_adapter.py"
    mismatch_adapter.write_text(
        "import sys, json\n"
        "json.dump({'schema_version': 1, 'ok': True, 'supported': True, 'operation': 'assets', 'data': {}}, sys.stdout)\n"
    )
    cfg_mismatch = ProjectConfig(project_id="test", adapter_command=["python3", str(mismatch_adapter)])
    client_mismatch = AdapterClient(cfg_mismatch, project_dir=tmp_path)

    res = client_mismatch.capture(scenario="test", output_dir=tmp_path / "out")
    assert res.ok is False
    assert "Mismatched adapter response" in res.error

    # Timeout test
    sleep_adapter = tmp_path / "sleep_adapter.py"
    sleep_adapter.write_text(
        "import time\n"
        "time.sleep(5)\n"
    )
    cfg_sleep = ProjectConfig(project_id="test", adapter_command=["python3", str(sleep_adapter)])
    client_sleep = AdapterClient(cfg_sleep, project_dir=tmp_path)

    res_timeout = client_sleep.invoke(AdapterRequest(operation="capabilities"), timeout=0.2)
    assert res_timeout.ok is False
    assert "timed out" in res_timeout.error


def test_full_event_round_tripping(tmp_path: Path):
    db_file = tmp_path / "events_test.db"
    catalog = Catalog(db_file)

    cap_id = "cap_events_roundtrip"
    manifest = CaptureManifest(capture_id=cap_id)
    catalog.register_capture(manifest)

    # Repeated events, out of order timestamps, simulation ticks and custom fields
    events = [
        GameplayEvent(timestamp_ms=500, event="jump", sim_tick=10, sim_time_ms=160, extra_note="first_jump"),
        GameplayEvent(timestamp_ms=200, event="coin", data={"val": 5}),
        GameplayEvent(timestamp_ms=800, event="jump", sim_tick=25, sim_time_ms=400, extra_note="second_jump"),
        GameplayEvent(timestamp_ms=900, event="coin", data={"val": 10}),
        GameplayEvent(timestamp_ms=1200, event="jump", sim_tick=40, sim_time_ms=640, extra_note="third_jump"),
    ]

    catalog.register_events(cap_id, events)

    retrieved = catalog.get_events(cap_id)
    assert len(retrieved) == 5

    # Check zero-based source_order
    for idx, ev in enumerate(retrieved):
        assert ev.source_order == idx

    # Check per-name zero-based occurrence
    jumps = [e for e in retrieved if e.event == "jump"]
    coins = [e for e in retrieved if e.event == "coin"]

    assert len(jumps) == 3
    assert jumps[0].occurrence == 0
    assert jumps[1].occurrence == 1
    assert jumps[2].occurrence == 2
    assert jumps[0].sim_tick == 10
    assert getattr(jumps[0], "extra_note", None) == "first_jump"
    assert getattr(jumps[1], "extra_note", None) == "second_jump"

    assert len(coins) == 2
    assert coins[0].occurrence == 0
    assert coins[1].occurrence == 1
    assert coins[0].data == {"val": 5}
    assert coins[1].data == {"val": 10}

    # Filtered get_events preserves occurrence and source_order
    filtered_jumps = catalog.get_events(cap_id, event_name="jump")
    assert len(filtered_jumps) == 3
    assert [j.occurrence for j in filtered_jumps] == [0, 1, 2]
    assert [j.source_order for j in filtered_jumps] == [0, 2, 4]


def test_audit_captures_categories(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    # 1. Valid cataloged v2 capture
    m1 = CaptureManifest(capture_id="cap_valid", bundle_version=2)
    publish_ingest(store, catalog, sample_video, m1)

    # 2. Uncataloged capture (exists on disk with valid files, not in catalog)
    m2 = CaptureManifest(capture_id="cap_uncataloged", bundle_version=2)
    publish_ingest(store, catalog, sample_video, m2)
    with catalog._get_connection() as conn:
        conn.execute("DELETE FROM captures WHERE capture_id = 'cap_uncataloged'")

    # 3. Incomplete capture (missing video.mp4 or has incomplete.json)
    inc_dir = store.get_capture_dir("cap_incomplete")
    inc_dir.mkdir(parents=True)
    (inc_dir / "incomplete.json").write_text(json.dumps({"incomplete": True, "error": "interrupted"}))

    # 4. Legacy capture (missing bundle_version)
    leg_dir = store.get_capture_dir("cap_legacy")
    leg_dir.mkdir(parents=True)
    shutil.copy2(sample_video, leg_dir / "video.mp4")
    (leg_dir / "manifest.json").write_text(json.dumps({"capture_id": "cap_legacy", "bundle_version": None}))
    catalog.register_capture(CaptureManifest(capture_id="cap_legacy"))

    # 5. Invalid capture (corrupt video file where complete.json hash mismatches)
    m5 = CaptureManifest(capture_id="cap_tampered", bundle_version=2)
    publish_ingest(store, catalog, sample_video, m5)
    # Modify video file to cause hash mismatch
    tamp_video = store.get_capture_dir("cap_tampered") / "video.mp4"
    os.chmod(tamp_video, 0o666)
    with open(tamp_video, "ab") as f:
        f.write(b"corrupted_tamper_bytes")

    report = audit_captures(store, catalog)

    uncataloged_ids = [c["capture_id"] for c in report["uncataloged"]]
    incomplete_ids = [c["capture_id"] for c in report["incomplete"]]
    legacy_ids = [c["capture_id"] for c in report["legacy"]]
    invalid_ids = [c["capture_id"] for c in report["invalid"]]

    assert "cap_uncataloged" in uncataloged_ids
    assert "cap_incomplete" in incomplete_ids
    assert "cap_legacy" in legacy_ids
    assert "cap_tampered" in invalid_ids
    assert "cap_valid" not in uncataloged_ids
    assert "cap_valid" not in invalid_ids


def test_reindex_captures_derived_manifests_and_reviews(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    # Ingest capture
    manifest = CaptureManifest(capture_id="cap_reindex", bundle_version=2)
    cap_dir, vid_art, _ = publish_ingest(store, catalog, sample_video, manifest)

    # Add a 0.2.0 structured derived artifact: derived/<art_id>/artifact.json
    dummy_frame = tmp_path / "frame.png"
    dummy_frame.write_bytes(b"\x89PNG\r\n\x1a\nfake_image_data")

    derived_art = Artifact(
        id="frame_001",
        kind="image",
        path="frame.png",
        capture_id="cap_reindex",
        width=640,
        height=360,
        timestamp_ms=500,
        content_hash=compute_file_hash(dummy_frame),
    )
    store.save_derived_artifact("cap_reindex", derived_art, dummy_frame)

    # Add a legacy flat derived artifact
    legacy_sheet = cap_dir / "derived" / "sheet_legacy.png"
    legacy_sheet.write_bytes(b"\x89PNG\r\n\x1a\nfake_sheet")

    # Save a review and operation
    catalog.save_review(
        review_id="rev_001",
        target_type="capture",
        target_id="cap_reindex",
        reviewer="agent_reviewer",
        decision="accepted",
        observations="Clean run",
    )
    catalog.record_operation_start("op_001", "frame_extraction")
    catalog.record_operation_end("op_001", status="succeeded")

    # Perform reindex
    report = reindex_captures(store, catalog)

    assert "cap_reindex" in report["reindexed_captures"]
    assert report["preserved_reviews"] >= 1
    assert report["preserved_operations"] >= 1

    # Verify review was preserved
    saved_rev = catalog.get_review("rev_001")
    assert saved_rev is not None
    assert saved_rev.decision == "accepted"
    assert saved_rev.observations == "Clean run"

    # Verify operations were preserved
    saved_op = catalog.get_operation("op_001")
    assert saved_op is not None
    assert saved_op.status == "succeeded"

    # Verify derived artifacts reconstructed
    art_new = catalog.get_artifact("frame_001")
    assert art_new is not None
    assert art_new.legacy is False
    assert Path(art_new.path).is_file()
    assert art_new.width == 640

    art_legacy = catalog.get_artifact("sheet_legacy")
    assert art_legacy is not None
    assert art_legacy.legacy is True
    assert Path(art_legacy.path).is_file()


def test_owner_aware_operation_recovery(tmp_path: Path):
    catalog = Catalog(tmp_path / "test_ops.db")

    current_pid = os.getpid()
    assert is_process_alive(current_pid) is True
    assert is_process_alive(99999999) is False

    # Op 1: Alive process (should NOT be marked interrupted)
    catalog.record_operation_start(
        op_id="op_active",
        name="test_active",
        owner_pid=current_pid,
        timeout_s=600,
    )

    # Op 2: Dead process (should be marked interrupted)
    catalog.record_operation_start(
        op_id="op_dead_process",
        name="test_dead",
        owner_pid=99999999,
        timeout_s=600,
    )

    # Op 3: Timed out operation (timeout_s = 5, but updated_at in the past)
    catalog.record_operation_start(
        op_id="op_timed_out",
        name="test_timeout",
        owner_pid=current_pid,
        timeout_s=5,
    )
    with catalog._get_connection() as conn:
        conn.execute("UPDATE operations SET updated_at = '2020-01-01T00:00:00Z' WHERE id = 'op_timed_out'")

    recovered = catalog.reconcile_interrupted_operations()
    assert recovered == 2

    # Op 1 must still be running
    op1 = catalog.get_operation("op_active")
    assert op1 is not None
    assert op1.status == "running"

    # Op 2 must be interrupted due to process termination
    op2 = catalog.get_operation("op_dead_process")
    assert op2 is not None
    assert op2.status == "interrupted"
    assert "99999999 terminated" in (op2.error or "")

    # Op 3 must be interrupted due to timeout
    op3 = catalog.get_operation("op_timed_out")
    assert op3 is not None
    assert op3.status == "interrupted"
    assert "timed out" in (op3.error or "")


def test_concurrent_writers_and_sync(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "test.db")

    def publish_worker(idx: int) -> str:
        cap_id = f"cap_concurrent_{idx:03d}"
        manifest = CaptureManifest(capture_id=cap_id, scenario="concurrency")
        publish_ingest(store, catalog, sample_video, manifest)
        return cap_id

    # 4 concurrent ingest operations
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(publish_worker, i) for i in range(4)]
        results = [f.result() for f in futures]

    assert len(results) == 4
    for cap_id in results:
        assert catalog.get_capture(cap_id) is not None
        assert store.get_video_path(cap_id) is not None

    # Test sync_captures
    new_sync_count = sync_captures(store, catalog)
    assert new_sync_count == 0  # Already cataloged


def test_same_capture_id_has_one_published_winner(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(tmp_path / "artifacts")
    catalog = Catalog(store.base_dir / "catalog.db")
    manifest = CaptureManifest(capture_id="one_winner")

    def publish(_):
        try:
            return publish_ingest(store, catalog, sample_video, manifest)[0]
        except PublicationError:
            return None

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(publish, range(2)))

    destination = store.get_capture_dir(manifest.capture_id)
    assert results.count(destination) == 1
    assert results.count(None) == 1
    assert not any(path.is_dir() for path in destination.iterdir())
    assert store.verify_capture_integrity(manifest.capture_id) == (True, [])
    report = audit_captures(store, catalog)
    assert [entry["capture_id"] for entry in report["incomplete"]] == [manifest.capture_id]
    assert not report["invalid"]
