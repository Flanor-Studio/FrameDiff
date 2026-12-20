from concurrent.futures import ThreadPoolExecutor, TimeoutError as FuturesTimeoutError
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import tempfile
from threading import Event
from zipfile import ZipFile

import pytest

from framediff.catalog import Catalog
from framediff.history import VisualHistory
from framediff.history_maintenance import backup_project, restore_project, retention, verify_store
from framediff.history_models import Submission
from framediff.history_pack import export_pack, import_pack
from framediff.history_review import approved, decision, review, ReviewChange
from framediff.media import compute_file_hash
from framediff.publication import publish_ingest
from framediff.store import ArtifactStore


FIXTURE = Path(__file__).parent / "fixtures/visual-history"
VARIANT = {"viewport": [96, 64]}


def open_history(root):
    store = ArtifactStore(root / ".framediff")
    return VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "demo")


def submit(history, revision="a", **fields):
    return history.apply(Submission(revision=revision, **fields), FIXTURE)


def first(history):
    return submit(history, subjects=[dict(key="game", kind="screen")], branch="main",
                  observations=[dict(subject="game", file="game.png")])


def approve(history, obs, reason, expected=()):
    return review(history, "main", "a", ReviewChange(action="supersede" if expected else "approve",
                  observation=obs, reviewer="test", reason=reason, expected=list(expected)))


def test_divergent_offline_decisions_reconcile_and_roundtrip(tmp_path):
    a, b, c = (open_history(tmp_path / folder) for folder in ("a", "b", "c"))
    base, remote, merged = (tmp_path / name for name in ("base.pack", "remote.pack", "merged.pack"))
    obs = first(a)["observations"][0]
    initial = approve(a, obs, "release")
    submit(a, release="v1")
    export_pack(a, base, release="v1")
    assert import_pack(b, base)["imported_objects"] == 1
    assert import_pack(b, base)["imported_records"] == 0
    left = approve(a, obs, "local decision", [initial["id"]])
    right = approve(b, obs, "offline decision", [initial["id"]])
    assert export_pack(b, remote, base=base)["included_objects"] == 0
    with pytest.raises(ValueError, match="incremental object"):
        import_pack(c, remote)
    import_pack(a, remote)
    ref = approved(a, "main", "game", VARIANT)
    assert ref["status"] == "conflict"
    assert set(ref["expected"]) == {left["id"], right["id"]}
    resolved = approve(a, obs, "Resolved both offline decisions", ref["expected"])
    export_pack(a, merged)
    for copy in (a, b, c):
        import_pack(copy, merged)
        copy.rebuild()
        assert approved(copy, "main", "game", VARIANT)["reference"] == resolved
        assert decision(copy, left["id"]) == left and decision(copy, right["id"]) == right
    assert import_pack(a, remote)["imported_records"] == 0


def test_corrupt_unexpected_and_escaping_members_leave_no_records(tmp_path):
    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    first(a)
    good = tmp_path / "good.pack"
    export_pack(a, good)
    for bad in ("checksum", "extra", "../outside", "C:/external"):
        bad_path = tmp_path / "bad.pack"
        with ZipFile(good) as source, ZipFile(bad_path, "w") as dest:
            for info in source.infolist():
                data = source.read(info)
                if bad == "checksum" and info.filename.startswith("objects/"):
                    data = b"changed"
                dest.writestr(info, data)
            if bad != "checksum":
                dest.writestr(bad, "surprise")
        with pytest.raises(ValueError):
            import_pack(b, bad_path)
        assert not list(b.records.glob("*.json"))
        assert not list(b.media.blobs.iterdir())
    assert not (tmp_path / "outside").exists()


def test_pack_carries_timed_capture_sidecars_and_import_retries(tmp_path):
    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    publish_ingest(a.store, a.catalog, FIXTURE / "flow.mp4", dict(capture_id="run", project_id="demo"),
                   events_path=FIXTURE / "events.jsonl")
    rec = submit(a, branch="main", subjects=[dict(key="game", kind="screen")],
                 observations=[dict(subject="game", capture="run", at_ms=400, end_ms=700)])
    obs = rec["observations"][0]
    archive = tmp_path / "marked.pack"
    export_pack(a, archive)
    import_pack(b, archive)
    assert import_pack(b, archive)["imported_captures"] == 0
    assert b.observation(obs) == a.observation(obs)
    assert a.store.load_events("run") == b.store.load_events("run")
    assert b.catalog.get_artifact("run_video").path == str(b.store.get_video_path("run"))


def test_backup_restore_legacy_and_modern_decisions_after_index_loss(tmp_path):
    root = tmp_path / "game"
    h = open_history(root)
    (root / "visual-history.json").write_text('{"version":1}')
    (root / "observer.json").write_text('{"project_id":"demo","custom_setting":true}')
    publish_ingest(h.store, h.catalog, FIXTURE / "flow.mp4", dict(capture_id="legacy", project_id="demo"),
                   events_path=FIXTURE / "events.jsonl")
    for state in ("needs_work", "accepted"):
        h.catalog.save_review("legacy-review", "capture", "legacy", "qa", state, observations=state)
    h.catalog.record_operation_start("op", "qualify")
    h.catalog.record_operation_end("op", "succeeded")
    old_review = h.catalog.get_review("legacy-review")
    old_operation = h.catalog.get_operation("op")
    obs = first(h)["observations"][0]
    choice = approve(h, obs, "baseline")
    backup = tmp_path / "project.backup"
    summary = backup_project(h, root, backup)
    assert summary["bytes"] == backup.stat().st_size
    # Simulate a bad schema change in the disposable source, followed by full index loss.
    with closing(sqlite3.connect(h.catalog.db_path)) as conn:
        conn.execute("DROP TABLE review_revisions")
        conn.commit()
    h.catalog.db_path.unlink()
    dest = tmp_path / "restored"
    result = restore_project(backup, dest)
    assert result["review_revisions"] == 2 and result["vh_branch_reviews"] == 1
    assert result["operations"] == result["vh_observations"] == result["reviews"] == 1
    loaded = open_history(dest)
    assert verify_store(loaded)["healthy"]
    assert loaded.catalog.get_review("legacy-review") == old_review
    assert loaded.catalog.get_operation("op") == old_operation
    assert decision(loaded, choice["id"]) == approved(loaded, "main", "game", VARIANT)["reference"] == choice
    assert loaded.media.verified_path(loaded.observation(obs)["media"]["sha256"]).read_bytes() == (FIXTURE / "game.png").read_bytes()
    video = loaded.catalog.get_artifact("legacy_video")
    assert Path(video.path) == loaded.store.get_video_path("legacy")
    assert compute_file_hash(Path(video.path)) == compute_file_hash(FIXTURE / "flow.mp4")
    assert json.loads((dest / "observer.json").read_text())["custom_setting"]
    assert (dest / "visual-history.json").read_bytes() == (root / "visual-history.json").read_bytes()
    with pytest.raises(ValueError, match="fresh"):
        restore_project(backup, dest)


def test_retention_dry_run_waits_for_publisher_and_keeps_staging(tmp_path, monkeypatch):
    h = open_history(tmp_path)
    orphan = h.media.blobs / ("0" * 64)
    orphan.write_bytes(b"orphan")
    preview = h.media.cache / (("1" * 64) + ".png")
    preview.write_bytes(b"cache")
    query = h.media.cache / "query"
    cached = query / ("2" * 64)
    cached.mkdir(parents=True)
    (cached / "meta.json").write_text("{}")
    (cached / "media.png").write_bytes(b"preview")
    active = query / ".render-in-progress"
    active.mkdir()
    stage = h.store.create_staging_dir() / "in-progress"
    stage.write_bytes(b"unfinished")
    dry = retention(h)
    assert dry["dry_run"] and dry["reclaimable_bytes"] == 6
    assert dry["cached_previews"] == [preview.name, f"query/{cached.name}"] and orphan.is_file()
    ready, release = Event(), Event()
    original = h.media.import_file

    def hold(*args):
        value = original(*args)
        ready.set()
        assert release.wait(10)
        return value

    monkeypatch.setattr(h.media, "import_file", hold)
    with ThreadPoolExecutor(max_workers=2) as pool:
        publish = pool.submit(first, h)
        assert ready.wait(10)
        cleanup = pool.submit(retention, h, apply=True, previews=True)
        with pytest.raises((TimeoutError, FuturesTimeoutError)):
            cleanup.result(timeout=.15)
        release.set()
        obs = publish.result()["observations"][0]
        assert cleanup.result()["pinned_originals"] == 1
    assert stage.read_bytes() == b"unfinished" and not orphan.exists() and not preview.exists()
    assert active.is_dir() and not cached.exists()
    h.media.verified_path(h.observation(obs)["media"]["sha256"])


def test_offline_approval_import_and_divergent_descendants_exchange(tmp_path):
    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    pack_base = tmp_path / "base.pack"

    # 1. Store A at main@a, export to B
    rec_a = submit(a, branch="main", subjects=[dict(key="game", kind="screen")],
                   observations=[dict(subject="game", file="game.png")])
    obs_a = rec_a["observations"][0]
    export_pack(a, pack_base)
    import_pack(b, pack_base)

    # 2. Store A advances to b, Store B approves a offline on main
    submit(a, revision="b", parents=["a"], branch="main")
    choice_a = review(b, "main", "a", ReviewChange(action="approve", observation=obs_a,
                      reviewer="offline_user", reason="offline approval", expected=[]))
    pack_b = tmp_path / "b.pack"
    export_pack(b, pack_b)

    # 3. Store A imports offline pack: receiver head preserved at b
    import_pack(a, pack_b)
    with a.catalog._get_connection() as conn:
        head_a = conn.execute("SELECT rev FROM vh_refs WHERE project='demo' AND name='main'").fetchone()[0]
        assert head_a == "b"

    # Reference inherited from a is approved
    assert approved(a, "main", "game", VARIANT)["reference"] == choice_a
    assert approved(a, "main", "game", VARIANT, revision="a")["reference"] == choice_a

    # Reindex preserves receiver branch head and approval
    a.rebuild()
    with a.catalog._get_connection() as conn:
        head_a_rebuild = conn.execute("SELECT rev FROM vh_refs WHERE project='demo' AND name='main'").fetchone()[0]
        assert head_a_rebuild == "b"
    assert approved(a, "main", "game", VARIANT)["reference"] == choice_a

    # 4. Advance Store A on b, and Store B on c (divergent descendants of a)
    obs_b = a.apply(Submission(revision="b", branch="main",
                    observations=[dict(subject="game", file="game.png")]), FIXTURE)["observations"][0]
    dec_b = review(a, "main", "b", ReviewChange(action="supersede", observation=obs_b,
                   reviewer="a_user", reason="A decision on b", expected=[choice_a["id"]]))

    obs_c = b.apply(Submission(revision="c", parents=["a"], branch="main",
                    observations=[dict(subject="game", file="game.png")]), FIXTURE)["observations"][0]
    dec_c = review(b, "main", "c", ReviewChange(action="supersede", observation=obs_c,
                   reviewer="b_user", reason="B decision on c", expected=[choice_a["id"]]))

    # Exchange in both directions
    pack_a_adv = tmp_path / "a_adv.pack"
    export_pack(a, pack_a_adv)
    import_pack(b, pack_a_adv)
    with b.catalog._get_connection() as conn:
        assert conn.execute("SELECT rev FROM vh_refs WHERE project='demo' AND name='main'").fetchone()[0] == "c"

    pack_b_adv = tmp_path / "b_adv.pack"
    export_pack(b, pack_b_adv)
    import_pack(a, pack_b_adv)
    with a.catalog._get_connection() as conn:
        assert conn.execute("SELECT rev FROM vh_refs WHERE project='demo' AND name='main'").fetchone()[0] == "b"

    # Merge b and c on Store A and surface divergence before promotion
    submit(a, revision="m", parents=["b", "c"], branch="main", map_parent="b")
    conflict = approved(a, "main", "game", VARIANT)
    assert conflict["status"] == "conflict"
    assert set(conflict["expected"]) == {dec_b["id"], dec_c["id"]}


def test_backup_and_restore_rejects_corrupted_events_sidecar(tmp_path):
    root = tmp_path / "project"
    h = open_history(root)
    (root / "observer.json").write_text('{"project_id":"demo"}')
    publish_ingest(h.store, h.catalog, FIXTURE / "flow.mp4", dict(capture_id="cap1", project_id="demo"),
                   events_path=FIXTURE / "events.jsonl")

    # 1. Alter events.jsonl, leaving complete.json intact
    events_file = h.store.get_capture_dir("cap1") / "events.jsonl"
    events_file.chmod(0o644)
    events_file.write_text('{"event": "tampered", "timestamp_ms": 999}\n')

    # Backup should fail
    backup_file = tmp_path / "corrupt.backup"
    with pytest.raises(ValueError, match="invalid captures"):
        backup_project(h, root, backup_file)

    # Restore a valid backup where capture in backup was tampered or destination fails
    events_file.write_text((FIXTURE / "events.jsonl").read_text())
    valid_backup = tmp_path / "valid.backup"
    backup_project(h, root, valid_backup)

    # Tamper with the events.jsonl inside the zip archive
    tampered_backup = tmp_path / "tampered.backup"
    with ZipFile(valid_backup) as zin, ZipFile(tampered_backup, "w") as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename.endswith("events.jsonl"):
                data = b'{"tampered": true}\n'
            # Update checksum in manifest.json so read_manifest passes archive checksum
            zout.writestr(item, data)

    # Re-calculate manifest checksum in tampered_backup
    manifest = json.loads(ZipFile(valid_backup).read("manifest.json"))
    manifest["files"]["store/captures/cap1/events.jsonl"] = compute_file_hash(FIXTURE / "game.png")  # arbitrary wrong
    from framediff.history_media import digest, packed
    from framediff.history_archive import write_archive
    # Or simply: create a store, backup it, then in the restored stage alter events.jsonl
    # Test restore_project directly when complete.json mismatch occurs
    dest = tmp_path / "restore_dest"
    # Even simpler: restore_project with valid backup where complete.json disagrees:
    # Use monkeypatch or a backup created from store that had events altered after complete.json was created
    # If we alter events.jsonl before writing archive, write_archive computes new sha for zip entry,
    # but store.verify_capture_integrity checks against complete.json!
    tampered_store_backup = tmp_path / "tampered_store.backup"
    events_file.write_text('{"event": "tampered_again"}\n')
    # Force writing backup archive manually or by skipping backup check:
    from framediff.history_archive import write_archive
    with tempfile.TemporaryDirectory() as tmp_dir:
        # Create backup files map directly
        from framediff.history_maintenance import _records, _artifact_files, _tree, dependencies, BACKUP
        with h.catalog.capture_index_rebuild() as conn:
            files = {}
            for sha in dependencies(_records(h, conn))[0]:
                files["store/history/objects/" + sha] = h.media.verified_path(sha)
            _tree(files, h.store.base_dir, h.records)
            _tree(files, h.store.base_dir, h.store.captures_dir)
            files["config/observer.json"] = root / "observer.json"
            snapshot = Path(tmp_dir) / "catalog.db"
            with sqlite3.connect(h.catalog.db_path) as read, sqlite3.connect(snapshot) as dest_db:
                read.backup(dest_db)
            files["store/catalog.db"] = snapshot
            write_archive(tampered_store_backup, BACKUP, dict(project="demo", artifact_paths={}), files)

    # Now verify restore_project rejects it and leaves destination unpublished
    with pytest.raises(ValueError, match="invalid captures"):
        restore_project(tampered_store_backup, dest)
    assert not dest.exists()


def test_backup_includes_recovered_index_and_restores_via_symlink(tmp_path):
    import shutil

    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    receipt = first(a)
    shutil.copytree(a.records, b.records, dirs_exist_ok=True)
    shutil.copytree(a.media.blobs, b.media.blobs, dirs_exist_ok=True)
    archive = tmp_path / "recovered.backup"
    backup_project(b, tmp_path / "b", archive)
    with ZipFile(archive) as zipped:
        db = tmp_path / "snapshot.db"
        db.write_bytes(zipped.read("store/catalog.db"))
    with closing(sqlite3.connect(db)) as conn:
        assert conn.execute("SELECT id FROM vh_observations").fetchone()[0] == receipt["observations"][0]
    # Include a capture so path rewriting must agree with ArtifactStore's resolved root.
    publish_ingest(b.store, b.catalog, FIXTURE / "flow.mp4", dict(capture_id="run", project_id="demo"))
    archive = tmp_path / "with-capture.backup"
    backup_project(b, tmp_path / "b", archive)
    alias = tmp_path / "alias"
    alias.symlink_to(tmp_path / "b", target_is_directory=True)
    result = restore_project(archive, alias / "restored")
    restored = open_history(tmp_path / "b" / "restored")
    assert result["destination"] == str((alias / "restored").resolve())
    assert Path(restored.catalog.get_artifact("run_video").path).is_file()


def test_pack_failure_removes_published_blobs_captures_and_envelopes(tmp_path, monkeypatch):
    from framediff import history_pack

    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    publish_ingest(a.store, a.catalog, FIXTURE / "flow.mp4", dict(capture_id="run", project_id="demo"))
    submit(a, branch="main", subjects=[dict(key="game", kind="screen")],
           observations=[dict(subject="game", capture="run", at_ms=400)])
    submit(a, "next", parents=["a"], branch="main", observations=[dict(subject="game", file="game.png")])
    archive = tmp_path / "failure.pack"
    export_pack(a, archive)
    publish = history_pack.publish_file

    def fail(staged, destination, **kwargs):
        publish(staged, destination, **kwargs)
        if destination.parent == b.records and destination.name == "0000000000000002.json":
            raise OSError("simulated full disk")

    with monkeypatch.context() as patch:
        patch.setattr(history_pack, "publish_file", fail)
        with pytest.raises(OSError, match="full disk"):
            import_pack(b, archive)
    assert not list(b.records.iterdir())
    assert not list(b.media.blobs.iterdir())
    assert not list(b.store.captures_dir.iterdir())
    assert b.rebuild()["records"] == 0
    assert import_pack(b, archive)["imported_records"] == 2
