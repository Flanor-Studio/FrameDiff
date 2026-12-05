"""Measure backup recovery on an isolated copy of a real project with legacy decisions."""

import argparse
from contextlib import closing
import json
from pathlib import Path
import shutil
import sqlite3
import tempfile
from time import perf_counter
from unittest.mock import patch

from framediff.catalog import Catalog
from framediff.history import VisualHistory
from framediff.history_maintenance import backup_project, restore_project
from framediff.media import compute_file_hash
from framediff.store import ArtifactStore, CONFIG_FILENAMES, load_project_config


def decisions_and_operations(path):
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as conn:
        return {name: conn.execute(f"SELECT * FROM {name} ORDER BY rowid").fetchall()
                for name in ("reviews", "review_revisions", "operations")}


def measure(project):
    config = load_project_config(project)
    source = (project / config.artifact_dir).resolve()
    with tempfile.TemporaryDirectory(prefix="framediff-restore-") as temp:
        scratch = Path(temp)
        root = scratch / "project"
        base = root / ".game-observer"
        shutil.copytree(source, base, ignore=shutil.ignore_patterns("staging", "cache", "catalog.db*"))
        for name in [*CONFIG_FILENAMES, "visual-history.json"]:
            if (project / name).is_file():
                shutil.copy2(project / name, root / name)
        db = base / "catalog.db"
        with closing(sqlite3.connect((source / "catalog.db").as_uri() + "?mode=ro", uri=True)) as src:
            with closing(sqlite3.connect(db)) as snapshot:
                src.backup(snapshot)
                for identifier, filename in snapshot.execute("SELECT id,path FROM artifacts").fetchall():
                    snapshot.execute("UPDATE artifacts SET path=? WHERE id=?",
                                     (str(base / Path(filename).relative_to(source)), identifier))
                snapshot.commit()
        legacy = scratch / "legacy.db"
        shutil.copyfile(db, legacy)
        original_rows = decisions_and_operations(db)
        if not original_rows["reviews"]:
            raise ValueError("Qualification requires existing reviews")
        h = VisualHistory(ArtifactStore(base), Catalog(db), config.project_id)
        originals = {p.relative_to(base): compute_file_hash(p) for p in h.store.captures_dir.glob("*/video.mp4")}
        start = perf_counter()
        backup = scratch / "project.backup"
        report = backup_project(h, root, backup)
        elapsed = {"backup_seconds": round(perf_counter() - start, 3)}
        db.unlink()
        for failure in ("deleted_index", "interrupted_migration"):
            if failure == "interrupted_migration":
                shutil.copyfile(legacy, db)
                def interrupted(conn):
                    conn.execute("CREATE TABLE interrupted (x INTEGER)")
                    raise sqlite3.OperationalError("simulated disk full")
                with patch("framediff.history_schema.migrate_history_queries", interrupted):
                    try:
                        Catalog(db)
                    except sqlite3.OperationalError as err:
                        if str(err) != "simulated disk full":
                            raise
                    else:
                        raise ValueError("Source catalog was already at the latest schema")
            start = perf_counter()
            result = restore_project(backup, scratch / failure)
            elapsed[f"{failure}_restore_seconds"] = round(perf_counter() - start, 3)
            dest = Path(result["artifact_dir"])
            restored_rows = decisions_and_operations(dest / "catalog.db")
            for table, old in original_rows.items():
                # Migrations may append fields to legacy tables.
                assert [r[:len(o)] for r, o in zip(restored_rows[table], old)] == old, table
                assert len(restored_rows[table]) == len(old)
            assert all(compute_file_hash(dest / path) == sha for path, sha in originals.items())
            with closing(sqlite3.connect(dest / "catalog.db")) as conn:
                total = conn.execute("SELECT count(*) FROM artifacts").fetchone()[0]
                assert all(Path(name).is_relative_to(dest) and Path(name).is_file()
                           for name, in conn.execute("SELECT path FROM artifacts"))
        return dict(project=config.project_id, captures=len(originals), artifacts=total,
                    verified_review_rows=len(original_rows["reviews"]),
                    verified_revision_rows=len(original_rows["review_revisions"]),
                    verified_operation_rows=len(original_rows["operations"]), backup_bytes=report["bytes"], **elapsed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    print(json.dumps(measure(parser.parse_args().project.resolve()), indent=2))
