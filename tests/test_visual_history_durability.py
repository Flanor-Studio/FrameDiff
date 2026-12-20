from concurrent.futures import ThreadPoolExecutor
import errno
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys

import pytest

from framediff import history as history_module
from framediff import history_media, history_schema
from framediff.catalog import Catalog
from framediff.contracts import CaptureManifest
from framediff.history import VisualHistory
from framediff.history_models import Submission
from framediff.media import compute_file_hash
from framediff.publication import publish_ingest
from framediff.store import ArtifactStore


FIXTURE = Path(__file__).parent / "fixtures" / "visual-history"


def history(root, project="demo"):
    store = ArtifactStore(root)
    return VisualHistory(store, Catalog(store.base_dir / "catalog.db"), project)


def submit(h, **values):
    return h.apply(Submission.model_validate({"revision": "a", **values}), FIXTURE)


def initial():
    return dict(submission="first", subjects=[{"kind": "screen", "key": "game"}],
                observations=[{"file": "game.png", "subject": "game"}])


def test_concurrent_identical_submissions_and_independent_reviews(tmp_path):
    h = history(tmp_path)
    with ThreadPoolExecutor(max_workers=4) as pool:
        receipts = list(pool.map(lambda _: submit(h, **initial()), range(4)))
    assert receipts == [receipts[0]] * 4
    first = receipts[0]["observations"][0]
    second = submit(h, submission="repeat", observations=initial()["observations"])["observations"][0]
    assert first != second
    assert len(list(h.media.blobs.iterdir())) == 1
    with pytest.raises(ValueError, match="different content"):
        submit(h, submission="first", branch="changed")
    submit(h, decisions=[dict(observation=first, reviewer="tester", decision="accepted", reason="correct"),
                         dict(observation=second, reviewer="tester", decision="needs_work", reason="wrong run")])
    assert h.rebuild()["records"] == 3
    with h.catalog._get_connection() as conn:
        reviews = {r[0]: json.loads(r[1]) for r in conn.execute("SELECT observation,data FROM vh_decisions")}
    assert reviews[first]["decision"] == "accepted"
    assert reviews[second]["decision"] == "needs_work"
    assert reviews[second]["subject"] == receipts[0]["subjects"][0]
    assert history(tmp_path, receipts[0]["project"]).observation(first) == h.observation(first)


def test_process_exit_after_record_publication_recovers_once(tmp_path):
    h = history(tmp_path)
    script = """
import json, os, sys
from pathlib import Path
from framediff import history
from framediff.catalog import Catalog
from framediff.history_models import Submission
from framediff.store import ArtifactStore
store = ArtifactStore(Path(sys.argv[1]))
h = history.VisualHistory(store, Catalog(store.base_dir / 'catalog.db'), 'demo')
publish = history.publish_file
def crash(staged, destination, **options):
    publish(staged, destination, **options)
    os._exit(19)
history.publish_file = crash
h.apply(Submission.model_validate_json(sys.argv[2]), Path(sys.argv[3]))
"""
    result = subprocess.run([sys.executable, "-c", script, str(tmp_path),
                             json.dumps(dict(revision="a", **initial())), str(FIXTURE)], check=False)
    assert result.returncode == 19
    with h.catalog._get_connection() as conn:
        assert conn.execute("SELECT count(*) FROM vh_observations").fetchone()[0] == 0
    restarted = history(tmp_path)
    receipt = submit(restarted, **initial())
    assert restarted.observation(receipt["observations"][0])["subject"] == receipt["subjects"][0]
    assert restarted.rebuild()["records"] == 1


@pytest.mark.parametrize("failure", ["media", "record"])
def test_enospc_never_exposes_partial_submission_and_retry_succeeds(tmp_path, monkeypatch, failure):
    h = history(tmp_path)

    def disk_full(source, dest, **options):
        if failure == "media":
            Path(dest).write_bytes(b"incomplete")
        raise OSError(errno.ENOSPC, os.strerror(errno.ENOSPC))

    with monkeypatch.context() as patch:
        if failure == "media":
            patch.setattr(history_media.shutil, "copyfile", disk_full)
        else:
            patch.setattr(history_module, "publish_file", disk_full)
        with pytest.raises(OSError) as err:
            submit(h, **initial())
        assert err.value.errno == errno.ENOSPC
    assert not list(h.records.glob("*.json"))
    assert not list(h.store.staging_dir.iterdir())
    with h.catalog._get_connection() as conn:
        for table in ("vh_records", "vh_subjects", "vh_observations"):
            assert conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0
    receipt = submit(h, **initial())
    assert h.observation(receipt["observations"][0])["media"]["sha256"] == compute_file_hash(FIXTURE / "game.png")


def test_missing_original_audit_keeps_other_evidence_and_restores_reviews(tmp_path):
    h = history(tmp_path)
    first = submit(h, **initial())["observations"][0]
    second = submit(h, observations=[{"file": "flow.mp4", "subject": "game"}])["observations"][0]
    submit(h, decisions=[dict(observation=first, reviewer="tester", decision="accepted", reason="valid")])
    sha = h.observation(first)["media"]["sha256"]
    original = h.media.path(sha)
    original.unlink()
    assert h.rebuild() == dict(records=3, missing_or_corrupt_objects=[sha], unavailable_observations=[first])
    with pytest.raises(ValueError, match="Unknown observation"):
        h.observation(first)
    assert h.observation(second)["media"]["mime"] == "video/mp4"
    original.write_bytes(b"corrupted")
    assert h.rebuild()["missing_or_corrupt_objects"] == [sha]
    original.unlink()
    assert submit(h, **initial())["observations"] == [first]
    assert h.observation(first)["media"]["sha256"] == sha
    assert h.rebuild()["missing_or_corrupt_objects"] == []
    with h.catalog._get_connection() as conn:
        assert conn.execute("SELECT observation FROM vh_decisions").fetchone()[0] == first


def test_v1_replay_then_checksum_and_dependency_audit(tmp_path):
    h = history(tmp_path)
    receipt = submit(h, **initial())
    one = h.records / "0000000000000001.json"
    original = json.loads(one.read_text())
    original["schema_version"] = 1
    del original["checksum"]
    del original["corrections"]
    one.chmod(0o600)
    one.write_text(json.dumps(original))
    assert h.rebuild()["records"] == 1
    assert submit(h, **initial()) == receipt
    submit(h, revision="b", parents=["a"])
    two = h.records / "0000000000000002.json"
    damaged = json.loads(two.read_text())
    damaged["record_parents"] = []
    two.chmod(0o600)
    two.write_text(json.dumps(damaged))
    with pytest.raises(ValueError, match="checksum"):
        h.rebuild()
    del damaged["checksum"]
    damaged["checksum"] = history_media.digest(damaged)
    two.write_text(json.dumps(damaged))
    with pytest.raises(ValueError, match="parent"):
        h.rebuild()
    two.rename(h.records / "0000000000000003.json")
    with pytest.raises(ValueError, match="Gap"):
        h.rebuild()
    with h.catalog._get_connection() as conn:
        assert conn.execute("SELECT count(*) FROM vh_records").fetchone()[0] == 2


def test_subject_changes_corrections_and_branch_snapshots(tmp_path):
    h = history(tmp_path)
    receipt = submit(h, subjects=[dict(kind="screen", key="first", aliases=["old"]), dict(kind="screen", key="second")],
                     observations=[dict(file="game.png", subject="first")])
    first, second = receipt["subjects"]
    obs = receipt["observations"][0]
    with pytest.raises(ValueError, match="predecessors"):
        submit(h, subjects=[dict(op="merge", key="bad", kind="screen", predecessors=["first", "old"])])
    submit(h, revision="b", parents=["a"], corrections=[dict(observation=obs, subject="second", reason="misidentified")])
    submit(h, revision="c", parents=["b"])
    submit(h, revision="sibling", parents=["a"])
    assert h.rebuild()["records"] == 4
    with h.catalog._get_connection() as conn:
        assigned = [tuple(r) for r in conn.execute("SELECT rev,subject,reason FROM vh_assignments ORDER BY rev")]
    assert assigned == [("b", second, "misidentified"), ("c", second, "misidentified")]
    assert h.observation(obs)["subject"] == first


def test_legacy_migration_retries_and_restores_preupgrade_catalog(tmp_path, monkeypatch):
    old_root = tmp_path / "original"
    store = ArtifactStore(old_root)
    db = old_root / "catalog.db"
    # Build a version-2 catalog using the same original tables and indexes.
    with monkeypatch.context() as patch:
        patch.setattr(history_schema, "migrate", lambda conn: None)
        patch.setattr(history_schema, "migrate_assignments", lambda conn: None)
        old = Catalog(db)
    manifest = CaptureManifest(capture_id="published", project_id="demo", build="v1",
                               language="FA", reduced_effects=True, staged_view=True,
                               frames=[{"sample": i} for i in range(100)], metadata={"engine": "example"})
    publish_ingest(store, old, FIXTURE / "flow.mp4", manifest)
    legacy = store.get_capture_dir("older")
    legacy.mkdir()
    (legacy / "manifest.json").write_text(json.dumps(dict(capture_id="older", project_id="demo")))
    shutil.copyfile(FIXTURE / "flow.mp4", legacy / "video.mp4")
    partial = store.get_capture_dir("partial")
    partial.mkdir()
    shutil.copyfile(FIXTURE / "flow.mp4", partial / "video.mp4")
    (partial / "manifest.json").write_text(json.dumps(dict(capture_id="partial", bundle_version=2)))
    unreadable = store.get_capture_dir("invalid")
    unreadable.mkdir()
    shutil.copyfile(FIXTURE / "flow.mp4", unreadable / "video.mp4")
    (unreadable / "manifest.json").write_text("invalid")
    for decision in ("needs_work", "accepted"):
        old.save_review("review", "capture", "published", "tester", decision, observations=decision)
    old.record_operation_start("op", "inspect")
    old.record_operation_end("op", "succeeded")
    saved_review = old.get_review("review")
    saved_operation = old.get_operation("op")

    h = history(old_root)
    backup = old_root / "catalog.db.pre-history"
    with sqlite3.connect(backup) as snapshot:
        assert snapshot.execute("SELECT MAX(version) FROM schema_version").fetchone()[0] == 2
    saved_hash = compute_file_hash(backup)
    report = h.migrate()
    assert h.migrate() == report
    assert json.loads((h.media.root / "migration-report.json").read_text()) == report
    assert report == dict(imported=["older", "published"], unassigned=["older", "published"], unreadable=["invalid"],
                          partial=["partial"], preserved_reviews=1, preserved_review_revisions=2, preserved_operations=1)
    receipt = submit(h, subjects=initial()["subjects"], observations=[dict(subject="game", capture="published")])
    obs = h.observation(receipt["observations"][0])
    assert obs["producer_manifest"]["build"] == "v1"
    assert obs["producer_manifest"]["staged_view"] is True
    assert "frames" not in obs["producer_manifest"]
    assert obs["variant"]["locale"] == "FA" and obs["variant"]["reduced_effects"] is True
    assert "reduced_motion" not in obs["variant"]
    assert json.loads(obs["variant_key"])["locale"] == "fa"
    assert h.migrate()["unassigned"] == ["older"]

    restored_root = tmp_path / "restored"
    shutil.copytree(store.captures_dir, restored_root / "captures")
    shutil.copytree(h.media.root, restored_root / "history")
    shutil.copyfile(backup, restored_root / "catalog.db")
    restored = history(restored_root)
    assert restored.migrate() == h.migrate()
    assert restored.catalog.get_review("review") == saved_review
    assert restored.catalog.get_operation("op") == saved_operation
    assert restored.observation(obs["id"]) == obs
    for cap in ("older", "published"):
        artifact = restored.catalog.get_artifact(cap + "_video")
        assert Path(artifact.path) == restored.store.get_capture_dir(cap) / "video.mp4"
        assert artifact.content_hash == compute_file_hash(FIXTURE / "flow.mp4")
    assert compute_file_hash(backup) == saved_hash


def test_interrupted_upgrade_rolls_back_and_preserves_first_backup(tmp_path, monkeypatch):
    store = ArtifactStore(tmp_path)
    db = store.base_dir / "catalog.db"
    with monkeypatch.context() as patch:
        patch.setattr(history_schema, "migrate_assignments", lambda conn: None)
        legacy = Catalog(db)
    legacy.save_review("review", "capture", "legacy", "reviewer", "accepted", observations="ready")
    saved = legacy.get_review("review")

    def interrupted(conn):
        conn.execute("CREATE TABLE vh_assignments (incomplete INTEGER)")
        raise sqlite3.OperationalError("disk full")

    with monkeypatch.context() as patch:
        patch.setattr(history_schema, "migrate_assignments", interrupted)
        with pytest.raises(sqlite3.OperationalError, match="disk full"):
            Catalog(db)
    backup = db.with_name("catalog.db.pre-v4")
    snapshot_hash = compute_file_hash(backup)
    with sqlite3.connect(db) as conn:
        assert conn.execute("SELECT MAX(version) FROM schema_version").fetchone()[0] == 3
        assert not conn.execute("SELECT 1 FROM sqlite_master WHERE name='vh_assignments'").fetchone()
    assert Catalog(db).get_review("review") == saved
    assert compute_file_hash(backup) == snapshot_hash


def test_media_cannot_escape_submission_directory(tmp_path):
    h = history(tmp_path / "store")
    base = tmp_path / "submission"
    base.mkdir()
    outside = tmp_path / "outside.png"
    shutil.copyfile(FIXTURE / "game.png", outside)
    (base / "linked.png").symlink_to(outside)
    for file in ("../outside.png", str(outside), "linked.png"):
        with pytest.raises(ValueError, match="inside the submission directory"):
            h.apply(Submission(revision="a", subjects=[dict(key="game", kind="screen")],
                observations=[dict(subject="game", file=file)]), base)
    assert not list(h.media.blobs.iterdir())
