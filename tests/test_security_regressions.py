"""Regression tests for path confinement, URL schemes and catalog schema guards."""

from contextlib import closing
from pathlib import Path
import sqlite3

import pytest

from framediff.catalog import Catalog
from framediff.contracts import Artifact
from framediff.history_pack import export_pack, import_pack
from framediff.store import ArtifactStore
from framediff.web_capture import _resolve_url

from test_history_maintenance import approve, first, open_history


def test_web_capture_only_navigates_http_urls():
    assert _resolve_url("http://localhost:3000", "/menu") == "http://localhost:3000/menu"
    assert _resolve_url(None, "https://example.com/a") == "https://example.com/a"
    for step in ("file:///etc/passwd", "javascript:alert(1)", "data:text/html,x"):
        with pytest.raises(ValueError, match="Only http"):
            _resolve_url("http://localhost:3000", step)
    with pytest.raises(ValueError, match="Only http"):
        _resolve_url("file:///etc", None)


@pytest.mark.parametrize("bad_id", ["../escape", "/abs", "..", "a/b"])
def test_save_derived_artifact_rejects_unsafe_ids(tmp_path, bad_id):
    store = ArtifactStore(tmp_path / "store")
    store.get_capture_dir("cap").mkdir(parents=True)
    src = tmp_path / "x.png"
    src.write_bytes(b"png")
    with pytest.raises(ValueError, match="Invalid artifact ID"):
        store.save_derived_artifact("cap", Artifact(id=bad_id, kind="image", path=str(src)), content_path=src)


def test_catalog_rejects_newer_schema(tmp_path):
    db = tmp_path / "catalog.db"
    Catalog(db)
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("INSERT INTO schema_version(version) VALUES (99)")
        conn.commit()
    with pytest.raises(RuntimeError, match="newer than this FrameDiff supports"):
        Catalog(db)


def _edges(db):
    with closing(sqlite3.connect(db)) as conn:
        return (set(conn.execute("SELECT child,parent FROM vh_record_edges")),
                set(conn.execute("SELECT project,id FROM vh_record_tips")))


def test_v5_upgrade_restores_multi_parent_record_dag(tmp_path):
    a, b = open_history(tmp_path / "a"), open_history(tmp_path / "b")
    obs = first(a)["observations"][0]
    initial = approve(a, obs, "release")
    pack = tmp_path / "base.pack"
    export_pack(a, pack)
    import_pack(b, pack)
    approve(a, obs, "left", [initial["id"]])
    approve(b, obs, "right", [initial["id"]])
    remote = tmp_path / "remote.pack"
    export_pack(b, remote, base=pack)
    import_pack(a, remote)  # divergent tips: lag() would chain them linearly
    db = a.store.base_dir / "catalog.db"
    expected = _edges(db)
    assert len(expected[1]) == 2

    # Downgrade the catalog to the v5 layout.
    with closing(sqlite3.connect(db)) as conn:
        conn.execute("DELETE FROM schema_version WHERE version>=6")
        for index in ("vh_observations_at_revision", "vh_assignments_by_subject", "vh_links_by_endpoint"):
            conn.execute(f"DROP INDEX {index}")
        for fts in ("vh_subject_search", "vh_note_search", "vh_branch_note_search"):
            for event in ("insert", "delete", "update"):
                conn.execute(f"DROP TRIGGER {fts}_{event}")
            conn.execute(f"DROP TABLE {fts}")
        for trigger in ("vh_record_tip_insert", "vh_record_tip_delete"):
            conn.execute(f"DROP TRIGGER {trigger}")
        conn.execute("DROP TABLE vh_record_edges")
        conn.execute("DROP TABLE vh_record_tips")
        conn.commit()

    open_history(tmp_path / "a")
    assert _edges(db) == expected
    with closing(sqlite3.connect(db)) as conn:
        assert not conn.execute("SELECT 1 FROM sqlite_master WHERE name='vh_pending_dag_rebuild'").fetchone()
