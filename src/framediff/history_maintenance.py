"""Back up and restore a whole store, including database-only legacy decisions."""

from contextlib import closing
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import tempfile

from .catalog import Catalog
from .contracts import DEFAULT_ARTIFACT_DIR
from .history import VisualHistory
from .history_archive import safe_name, staged_archive, write_archive
from .history_guard import publication_lease
from .history_media import sync_dir
from .history_pack import dependencies, export_pack, import_pack
from .media import compute_file_hash
from .publication import audit_captures, sync_captures
from .store import ArtifactStore, CONFIG_FILENAMES, PRIMARY_CONFIG_FILENAME, find_project_root


BACKUP = "gobs-store-backup"


def _records(history, conn):
    return (history._read_record(row[0]) for row in conn.execute("SELECT sequence FROM vh_records ORDER BY sequence"))


def _tree(files, base, directory):
    if directory.is_symlink():
        raise ValueError(f"Cannot back up symbolic link {directory}")
    for path in directory.rglob("*"):
        if path.is_symlink():
            raise ValueError(f"Cannot back up symbolic link {path}")
        if path.is_file():
            files["store/" + path.relative_to(base).as_posix()] = path


def _artifact_files(conn, base):
    base = base.resolve()
    paths = {}
    for identifier, filename, sha in conn.execute("SELECT id,path,content_hash FROM artifacts"):
        path = Path(filename)
        if not path.is_absolute():
            path = base / path
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(base):
            raise ValueError(f"Missing or external catalog artifact {identifier!r}: {path}")
        if sha and compute_file_hash(path) != sha:
            raise ValueError(f"Catalog artifact checksum mismatch for {identifier!r}")
        paths[identifier] = path.resolve().relative_to(base).as_posix()
    return paths


def backup_project(history, project_root, output, config_files=()):
    project_root, base = Path(project_root).resolve(), history.store.base_dir
    with publication_lease(history.media.root, exclusive=True), tempfile.TemporaryDirectory(dir=history.store.staging_dir) as tmp, history.catalog.capture_index_rebuild() as conn:
        history._recover(conn)
        conn.commit()
        # Copy the same committed snapshot used to collect the archive inventory.
        conn.execute("BEGIN")
        captures = audit_captures(history.store, history.catalog)
        if captures["invalid"]:
            raise ValueError(f"Cannot back up store with invalid captures: {captures['invalid']}")
        files = {}
        for sha in dependencies(_records(history, conn))[0]:
            files["store/history/objects/" + sha] = history.media.verified_path(sha)
        _tree(files, base, history.records)
        _tree(files, base, history.store.captures_dir)
        _tree(files, base, base / "derived")
        for path in [*base.glob("catalog.db.pre-*"), history.media.root / "migration-report.json"]:
            if path.is_file():
                files["store/" + path.relative_to(base).as_posix()] = path
        for name in (*CONFIG_FILENAMES, "visual-history.json", *config_files):
            path = project_root / name
            if name in config_files and not path.is_file():
                raise ValueError(f"Missing configuration file {path}")
            if path.is_file():
                if path.is_symlink() or not path.resolve().is_relative_to(project_root):
                    raise ValueError("Backup configuration must be a regular file in the project")
                files["config/" + path.resolve().relative_to(project_root).as_posix()] = path
        artifact_paths = _artifact_files(conn, base)
        for name in artifact_paths.values():
            files["store/" + name] = base / name
        snapshot = Path(tmp) / "catalog.db"
        with closing(sqlite3.connect(snapshot)) as dest:
            conn.backup(dest)
            if dest.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("SQLite snapshot failed its integrity check")
        conn.commit()
        files["store/catalog.db"] = snapshot
        manifest = write_archive(output, BACKUP, dict(project=history.project, artifact_paths=artifact_paths), files)
    return dict(archive=str(output), files=len(files), checksum=manifest["checksum"], bytes=Path(output).stat().st_size)


def restore_project(archive, destination):
    destination = Path(destination).absolute()
    if destination.is_symlink() or destination.exists() and (not destination.is_dir() or any(destination.iterdir())):
        raise ValueError("Restore needs a fresh or empty project directory")
    destination = destination.resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    with staged_archive(archive, BACKUP, destination.parent) as (manifest, stage):
        if "store/catalog.db" not in manifest["files"] or any(
                not name.startswith(("store/", "config/")) for name in manifest["files"]):
            raise ValueError("Invalid backup inventory")
        project_stage = stage / "project"
        project_stage.mkdir()
        configs = stage / "config"
        if configs.exists():
            shutil.copytree(configs, project_stage, dirs_exist_ok=True)
        cfg_file = next((project_stage / n for n in CONFIG_FILENAMES if (project_stage / n).is_file()),
                        project_stage / PRIMARY_CONFIG_FILENAME)
        config = json.loads(cfg_file.read_bytes()) if cfg_file.exists() else {"project_id": manifest["project"]}
        artifact_dir = config.get("artifact_dir", DEFAULT_ARTIFACT_DIR)
        try:
            safe_name(artifact_dir)
        except ValueError:
            artifact_dir = DEFAULT_ARTIFACT_DIR
        config.update(artifact_dir=artifact_dir)
        cfg_file.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
        store_path = project_stage / artifact_dir
        store_path.parent.mkdir(parents=True, exist_ok=True)
        (stage / "store").rename(store_path)
        store = ArtifactStore(store_path)
        catalog = Catalog(store_path / "catalog.db")
        final_store = destination / artifact_dir
        with catalog.capture_index_rebuild() as conn:
            if conn.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("Invalid backup database")
            for identifier, name in manifest["artifact_paths"].items():
                if "store/" + safe_name(name) not in manifest["files"]:
                    raise ValueError("Missing artifact dependency in backup")
                conn.execute("UPDATE artifacts SET path=? WHERE id=?", (str(store_path / name), identifier))
        h = VisualHistory(store, catalog, manifest["project"])
        if os.name == "posix":
            for directory in (h.records, h.media.blobs):
                for path in directory.iterdir():
                    if path.is_file():
                        path.chmod(0o444)
            for directory in store.captures_dir.iterdir():
                if directory.is_dir():
                    store.make_capture_immutable(directory)
        audit = h.rebuild()
        if audit["missing_or_corrupt_objects"]:
            raise ValueError("Restored journal has missing originals")
        captures = audit_captures(store, catalog)
        if captures["invalid"]:
            raise ValueError(f"Restored backup has invalid captures: {captures['invalid']}")
        sync_captures(store, catalog)
        with catalog.capture_index_rebuild() as conn:
            for identifier, name in _artifact_files(conn, store_path).items():
                conn.execute("UPDATE artifacts SET path=? WHERE id=?", (str(final_store / name), identifier))
            counts = {name: conn.execute(f"SELECT count(*) FROM {name}").fetchone()[0]
                      for name in ("reviews", "review_revisions", "operations", "vh_branch_reviews", "vh_observations")}
        project_stage.rename(destination)
        sync_dir(destination.parent)
    return dict(destination=str(destination), artifact_dir=str(final_store), records=audit["records"], **counts)


def verify_store(history):
    with history.catalog.capture_index_rebuild() as conn:
        conn.execute("SAVEPOINT verify_store")
        journal = history._rebuild(conn)
        conn.execute("ROLLBACK TO verify_store")
        database = [r[0] for r in conn.execute("PRAGMA integrity_check")]
        _artifact_files(conn, history.store.base_dir)
        captures = audit_captures(history.store, history.catalog)
    return dict(healthy=database == ["ok"] and not journal["missing_or_corrupt_objects"] and not captures["invalid"],
                database=database, history=journal, captures=captures)


def _cached_previews(cache):
    previews = {}
    for path in cache.iterdir():
        if not path.is_symlink() and path.is_file() and re.fullmatch(
                r"(?:pixels-)?[0-9a-f]{64}(?:_[a-zA-Z0-9._-]+)?\.(?:png|jpg|webp|json|mp4)", path.name):
            previews[path] = path.stat().st_size
    query = cache / "query"
    if query.is_dir() and not query.is_symlink():
        for entry in query.iterdir():
            if not re.fullmatch("[0-9a-f]{64}", entry.name) or entry.is_symlink() or not entry.is_dir():
                continue
            members = list(entry.iterdir())
            names = {member.name for member in members}
            if names in ({"meta.json", "media.png"}, {"meta.json", "media.mp4"}) and all(
                    not m.is_symlink() and m.is_file() for m in members):
                previews[entry] = sum(m.stat().st_size for m in members)
    return previews


def _remove_cached_preview(path):
    if path.is_dir() and not path.is_symlink():
        # A concurrent regeneration can claim this name after the rename.
        with tempfile.TemporaryDirectory(dir=path.parent, prefix=".retire-") as trash:
            try:
                path.rename(Path(trash) / "preview")
            except FileNotFoundError:
                pass
    else:
        path.unlink(missing_ok=True)


def retention(history, *, apply=False, previews=False):
    # Readers hold the shared lease from before publishing an original until the
    # record transaction commits. Private staging directories are never candidates.
    with publication_lease(history.media.root, exclusive=True), history.catalog.capture_index_rebuild() as conn:
        history._recover(conn)
        pinned = dependencies(_records(history, conn))[0]
        originals = [path for path in sorted(history.media.blobs.iterdir())
                     if re.fullmatch("[0-9a-f]{64}", path.name) and path.name not in pinned
                     and not path.is_symlink() and path.is_file()]
        cached = _cached_previews(history.media.cache)
        targets = originals + (list(cached) if previews else [])
        reclaim = sum(path.stat().st_size for path in originals) + (sum(cached.values()) if previews else 0)
        if apply:
            for path in targets:
                _remove_cached_preview(path)
            for directory in {p.parent for p in targets}:
                sync_dir(directory)
    return dict(dry_run=not apply, pinned_originals=len(pinned), unreferenced_originals=[p.name for p in originals],
                cached_previews=sorted(p.relative_to(history.media.cache).as_posix() for p in cached), include_previews=previews, reclaimable_bytes=reclaim)


def add_parsers(actions):
    pack = actions.add_parser("pack-export", help="Export immutable project history and original media")
    pack.add_argument("archive", type=Path)
    pack.add_argument("--release", help="End the journal at the named release record")
    pack.add_argument("--base", type=Path, help="Omit originals provided by an earlier project pack")
    actions.add_parser("pack-import", help="Validate and merge a project pack").add_argument("archive", type=Path)
    backup = actions.add_parser("backup", help="Snapshot the catalog, journal, captures and project configuration")
    backup.add_argument("archive", type=Path)
    backup.add_argument("--config-file", action="append", default=[], help="Additional project-relative declaration file")
    restore = actions.add_parser("restore", help="Recover a backup into a fresh project directory")
    restore.add_argument("archive", type=Path)
    restore.add_argument("destination", type=Path)
    actions.add_parser("verify", help="Verify SQLite, legacy artifacts, capture bundles and the journal")
    gc = actions.add_parser("retention", help="List or reclaim unreferenced originals and cached previews")
    gc.add_argument("--apply", action="store_true")
    gc.add_argument("--previews", action="store_true", help="Also reclaim regenerable cache files")


def run_maintenance(args, history):
    if args.action == "pack-export":
        return export_pack(history, args.archive, args.release, args.base)
    if args.action == "pack-import":
        return import_pack(history, args.archive)
    if args.action == "restore":
        return restore_project(args.archive, args.destination)
    if args.action == "backup":
        return backup_project(history, find_project_root(Path(args.project_dir) if args.project_dir else None),
                              args.archive, args.config_file)
    if args.action == "verify":
        return verify_store(history)
    return retention(history, apply=args.apply, previews=args.previews)
