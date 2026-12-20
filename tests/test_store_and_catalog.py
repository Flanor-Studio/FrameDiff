"""Tests for storage management and SQLite FTS5 catalog indexing."""

from pathlib import Path
import json
import pytest

from framediff.catalog import Catalog
from framediff.contracts import (
    Artifact,
    CaptureManifest,
    GameplayEvent,
)
from framediff.store import ArtifactStore, find_project_root, load_project_config


def test_default_artifact_dir_and_legacy_discovery(tmp_path):
    nested = tmp_path / "subdir"
    nested.mkdir()
    assert load_project_config(tmp_path).artifact_dir == ".framediff"
    (tmp_path / ".framediff").mkdir()
    assert find_project_root(nested) == tmp_path
    (tmp_path / ".framediff").rmdir()

    (tmp_path / ".game-observer").mkdir()
    assert load_project_config(nested).artifact_dir == ".game-observer"
    (tmp_path / "observer.json").write_text('{"project_id":"old-project"}')
    assert load_project_config(nested).artifact_dir == ".game-observer"

    (tmp_path / ".framediff").mkdir()
    (tmp_path / "observer.json").unlink()
    assert load_project_config(nested).artifact_dir == ".framediff"

    (tmp_path / "observer.json").write_text('{"artifact_dir":".game-observer"}')
    assert load_project_config(nested).artifact_dir == ".game-observer"


def test_artifact_store_bundle_creation(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    cap_id = "cap_test_001"
    manifest = CaptureManifest(
        capture_id=cap_id,
        project_id="test_game",
        scenario="intro_screen",
    )
    events = [
        GameplayEvent(timestamp_ms=100, event="intro_start"),
        GameplayEvent(timestamp_ms=800, event="intro_end"),
    ]
    runtime = {"objects": {"title": {"text": "My Game"}}}

    cap_dir = store.create_capture_bundle(
        capture_id=cap_id,
        video_src=sample_video,
        manifest=manifest,
        events=events,
        runtime_data=runtime,
    )

    assert cap_dir.is_dir()
    assert (cap_dir / "video.mp4").is_file()
    assert (cap_dir / "manifest.json").is_file()
    assert (cap_dir / "events.jsonl").is_file()
    assert (cap_dir / "runtime.json").is_file()
    assert (cap_dir / "derived").is_dir()

    loaded_manifest = store.load_manifest(cap_id)
    assert loaded_manifest is not None
    assert loaded_manifest.scenario == "intro_screen"

    loaded_events = store.load_events(cap_id)
    assert len(loaded_events) == 2
    assert loaded_events[1].event == "intro_end"

    loaded_runtime = store.load_runtime(cap_id)
    assert loaded_runtime["objects"]["title"]["text"] == "My Game"


def test_bundle_publication_preserves_winner_and_discards_failed_stages(tmp_path: Path, sample_video: Path):
    from concurrent.futures import ThreadPoolExecutor

    store = ArtifactStore(tmp_path / "artifacts")

    def publish(scenario):
        manifest = CaptureManifest(capture_id="shared", scenario=scenario)
        try:
            store.create_capture_bundle("shared", sample_video, manifest, runtime_data={"scenario": scenario})
        except FileExistsError:
            return None
        return scenario

    with ThreadPoolExecutor(max_workers=2) as writers:
        outcomes = list(writers.map(publish, ["first", "second"]))
    winner, = [scenario for scenario in outcomes if scenario is not None]
    completion = store.load_completion("shared")
    assert publish("replacement") is None
    assert store.load_completion("shared") == completion
    assert store.load_manifest("shared").scenario == winner
    assert store.load_runtime("shared") == {"scenario": winner}
    assert store.verify_capture_integrity("shared") == (True, [])

    with pytest.raises(TypeError):
        store.create_capture_bundle("failed", sample_video, CaptureManifest(capture_id="failed"),
                                    runtime_data={"invalid": object()})
    assert not store.get_capture_dir("failed").exists()
    assert not list(store.staging_dir.iterdir())


def test_catalog_indexing_and_fts5(tmp_path: Path):
    db_file = tmp_path / "test_catalog.db"
    catalog = Catalog(db_file)

    # 1. Register capture
    manifest = CaptureManifest(capture_id="cap_001", project_id="proj", scenario="combat")
    catalog.register_capture(manifest)

    # 2. Register events
    events = [
        GameplayEvent(timestamp_ms=500, event="attack_start", data={"target": "boss"}),
        GameplayEvent(timestamp_ms=1500, event="reward_started", data={"item": "rare_sword"}),
    ]
    catalog.register_events("cap_001", events)

    retrieved_events = catalog.get_events("cap_001")
    assert len(retrieved_events) == 2
    assert retrieved_events[0].event == "attack_start"

    # Query filtered event
    reward_events = catalog.get_events("cap_001", event_name="reward_started")
    assert len(reward_events) == 1
    assert reward_events[0].timestamp_ms == 1500

    # 3. Register artifacts
    art = Artifact(
        id="frame_001",
        kind="image",
        path="/tmp/f.png",
        capture_id="cap_001",
        timestamp_ms=500,
        width=1920,
        height=1080,
    )
    catalog.register_artifact(art)

    fetched_art = catalog.get_artifact("frame_001")
    assert fetched_art is not None
    assert fetched_art.timestamp_ms == 500

    # 4. Register assets and FTS5 search
    assets = [
        {
            "id": "asset_reward_glow",
            "path": "Assets/VFX/RewardGlow.prefab",
            "type": "prefab",
            "dependencies": ["Assets/Shaders/Glow.shader"],
            "metadata": {"description": "Golden reward popup glow effect", "tag": "vfx"},
        },
        {
            "id": "asset_boss_model",
            "path": "Assets/Models/DragonBoss.fbx",
            "type": "model",
            "dependencies": [],
            "metadata": {"description": "Fierce red dragon model"},
        },
    ]
    catalog.register_assets(assets)

    # Full text search for "reward glow"
    search_results = catalog.search_assets("reward glow")
    assert len(search_results) >= 1
    assert search_results[0]["asset_id"] == "asset_reward_glow"

    # Search for "dragon"
    search_dragon = catalog.search_assets("dragon")
    assert len(search_dragon) >= 1
    assert search_dragon[0]["asset_id"] == "asset_boss_model"


def test_store_staging_and_derived_saving(tmp_path: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    stage_dir = store.create_staging_dir("custom_stage")
    assert stage_dir.is_dir()
    assert stage_dir.parent == store.staging_dir

    cap_id = "cap_deriv_001"
    cap_dir = store.get_capture_dir(cap_id)
    cap_dir.mkdir(parents=True)

    test_img = tmp_path / "source.png"
    test_img.write_bytes(b"\x89PNG\r\n\x1a\ntest_pixel_bytes")

    art = Artifact(
        id="art_crop_01",
        kind="image",
        path=str(test_img),
        width=100,
        height=100,
        crop_rect=(10, 10, 50, 50),
    )

    saved_art = store.save_derived_artifact(cap_id, art, content_path=test_img)
    assert saved_art.legacy is False
    assert saved_art.derivation_version == 1
    assert Path(saved_art.path).is_file()

    # Verify directory structure: derived/<artifact-id>/artifact.json
    art_dir = store.get_derived_dir(cap_id) / "art_crop_01"
    assert (art_dir / "artifact.json").is_file()
    assert (art_dir / "source.png").is_file()

    with open(art_dir / "artifact.json", "r", encoding="utf-8") as f:
        meta = json.load(f)
    assert meta["path"] == "source.png"  # Relative path inside artifact.json
    assert meta["legacy"] is False


def test_catalog_migrations_from_v1_db(tmp_path: Path):
    import sqlite3
    db_file = tmp_path / "legacy_v1.db"

    # Create a v1 SQLite database without v2 columns
    with sqlite3.connect(str(db_file)) as conn:
        conn.executescript(
            """
            CREATE TABLE captures (
                capture_id TEXT PRIMARY KEY,
                project_id TEXT,
                scenario TEXT,
                build TEXT,
                seed INTEGER,
                created_at TEXT,
                manifest_json TEXT
            );
            CREATE TABLE events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                capture_id TEXT,
                timestamp_ms INTEGER,
                event TEXT,
                data_json TEXT
            );
            CREATE TABLE artifacts (
                id TEXT PRIMARY KEY,
                capture_id TEXT,
                source_artifact_id TEXT,
                kind TEXT,
                path TEXT,
                width INTEGER,
                height INTEGER,
                duration_ms INTEGER,
                timestamp_ms INTEGER,
                crop_rect_json TEXT,
                transform_params_json TEXT,
                tool_version TEXT,
                content_hash TEXT,
                created_at TEXT
            );
            CREATE TABLE operations (
                id TEXT PRIMARY KEY,
                parent_id TEXT,
                name TEXT NOT NULL,
                caller TEXT NOT NULL,
                project_id TEXT,
                capture_id TEXT,
                artifact_ids_json TEXT,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                duration_ms INTEGER,
                status TEXT NOT NULL,
                stage TEXT,
                inputs_json TEXT,
                outputs_json TEXT,
                error TEXT
            );
            INSERT INTO captures VALUES ('cap_legacy_01', 'proj', 'scene', 'bld', 1, '2026-01-01', '{}');
            INSERT INTO events VALUES (1, 'cap_legacy_01', 100, 'old_event', '{}');
            INSERT INTO events VALUES (2, 'cap_legacy_01', 60, 'other_event', '{}');
            INSERT INTO events VALUES (3, 'cap_legacy_01', 180, 'old_event', '{}');
            """
        )

    # Initialize Catalog on top of existing v1 database
    catalog = Catalog(db_file)

    # Check that new columns were added and old records preserved
    events = catalog.get_events("cap_legacy_01")
    assert [e.event for e in events] == ["old_event", "other_event", "old_event"]
    assert [(e.source_order, e.occurrence) for e in events] == [(0, 0), (1, 0), (2, 1)]

    # Register new artifact with derivation_version and legacy flags
    art = Artifact(
        id="art_migrated",
        kind="image",
        path="/tmp/test.png",
        derivation_version=1,
        legacy=False,
    )
    catalog.register_artifact(art)

    fetched = catalog.get_artifact("art_migrated")
    assert fetched is not None
    assert fetched.derivation_version == 1
    assert fetched.legacy is False


def test_catalog_connections_close_and_rollback(tmp_path):
    import sqlite3
    import pytest

    catalog = Catalog(tmp_path / "catalog.db")
    with catalog._get_connection() as conn:
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 30000
    with pytest.raises(sqlite3.ProgrammingError, match="closed"):
        conn.execute("SELECT 1")
    with pytest.raises(ValueError):
        with catalog._get_connection() as failed:
            failed.execute("INSERT INTO schema_version VALUES (999)")
            raise ValueError("abort")
    with pytest.raises(sqlite3.ProgrammingError, match="closed"):
        failed.execute("SELECT 1")
    with catalog._get_connection() as conn:
        assert not conn.execute("SELECT 1 FROM schema_version WHERE version=999").fetchone()

def test_concurrent_process_startup_migration_and_review_writes(tmp_path):
    import subprocess
    import sys

    (tmp_path / "observer.json").write_text('{"project_id":"shared","custom":true}')
    script = """
import sys
from pathlib import Path
from framediff.catalog import Catalog
from framediff.history_guard import publication_lease
from framediff.store import migrate_legacy_config

root = Path(sys.argv[1])
migrate_legacy_config(root)
catalog = Catalog(root / "catalog.db")
lease = root / "history"
with publication_lease(lease, exclusive=True):
    with publication_lease(lease / ".." / "history"):
        catalog.save_review("shared", "capture", "capture", sys.argv[2], "accepted")
"""
    workers = [subprocess.Popen([sys.executable, "-c", script, str(tmp_path), str(i)], stderr=subprocess.PIPE)
               for i in range(6)]
    try:
        for worker in workers:
            _, stderr = worker.communicate(timeout=20)
            assert worker.returncode == 0, stderr.decode()
    finally:
        for worker in workers:
            if worker.poll() is None:
                worker.kill()
                worker.wait()
    catalog = Catalog(tmp_path / "catalog.db")
    assert len(catalog.get_review("shared").revisions) == len(workers)
    assert '"custom": true' in (tmp_path / "framediff.json").read_text()
    assert not (tmp_path / "observer.json").exists()


def test_immutable_bundle_does_not_chmod_symlink_target(tmp_path):
    outside = tmp_path / "outside.txt"
    outside.write_text("unchanged")
    mode = outside.stat().st_mode
    bundle = tmp_path / "bundle"
    bundle.mkdir()
    (bundle / "runtime.json").symlink_to(outside)
    ArtifactStore(tmp_path / "store").make_capture_immutable(bundle)
    assert outside.stat().st_mode == mode
