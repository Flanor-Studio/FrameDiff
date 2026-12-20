"""Portable project packs preserve authored records and allocate journal positions locally."""

import json
import re
import sqlite3
import shutil
from zipfile import ZipFile

from .history import validate_record
from .history_archive import read_manifest, safe_name, staged_archive, write_archive
from .history_guard import publication_lease
from .history_media import digest, packed, publish_file, sync_dir
from .media import compute_file_hash
from .publication import _load_capture_index
from .store import ArtifactStore


PACK = "gobs-project-pack"
CAPTURE_FILES = {"manifest.json", "runtime.json", "events.jsonl", "complete.json"}


def dependencies(records):
    blobs, captures = set(), {}
    for rec in records:
        for mark in [*rec["observations"], *rec.get("inbox", [])]:
            sha = mark["media"]["sha256"]
            if not isinstance(sha, str) or not re.fullmatch("[0-9a-f]{64}", sha):
                raise ValueError("Invalid record object dependency")
            blobs.add(sha)
            if mark.get("capture") and captures.setdefault(mark["capture"], sha) != sha:
                raise ValueError("Conflicting originals for capture")
    return blobs, captures


def export_pack(history, output, release=None, base=None):
    with history.catalog.capture_index_rebuild() as conn:
        history._recover(conn)
        records = [history._read_record(r[0], original=True) for r in conn.execute(
            "SELECT sequence FROM vh_records WHERE project=? ORDER BY sequence", (history.project,))]
        if release:
            end = next((i for i, rec in enumerate(records) if rec.get("release") == release), None)
            if end is None:
                raise ValueError(f"Unknown release {release!r}")
            records = records[:end + 1]
        if not records:
            raise ValueError("No records in selected project")
        project_id = records[0]["project_id"]
        blobs, captures = dependencies(records)
        available = set()
        if base:
            with ZipFile(base) as archive:
                prior = read_manifest(archive, PACK)
            if prior["project_id"] != project_id:
                raise ValueError("Incremental base belongs to a different project")
            available.update(prior["objects"])
        files = {}
        for rec in records:
            files[f"records/{safe_name(rec['id'])}.json"] = packed(rec).encode()
        for sha in blobs:
            original = history.media.verified_path(sha)
            if sha not in available:
                files["objects/" + sha] = original
        for cap, sha in captures.items():
            directory = history.store.get_capture_dir(cap)
            manifest, _, video = _load_capture_index(history.store, directory)
            if manifest.project_id != history.project or video.content_hash != sha:
                raise ValueError(f"Conflicting capture dependency {cap}")
            for name in CAPTURE_FILES:
                if (directory / name).exists():
                    files[f"captures/{cap}/{name}"] = directory / name
        manifest = write_archive(output, PACK, dict(project=history.project, project_id=project_id, release=release,
                                 records=[r["id"] for r in records], objects=sorted(blobs)), files)
    return dict(archive=str(output), checksum=manifest["checksum"], project=project_id, release=release,
                records=len(records), objects=len(blobs), included_objects=len(blobs - available))


def import_pack(history, source):
    with staged_archive(source, PACK, history.store.staging_dir) as (manifest, stage):
        with publication_lease(history.media.root, exclusive=True), history.catalog.capture_index_rebuild() as conn:
            history._recover(conn)
            try:
                return _import(history, conn, manifest, stage)
            except (KeyError, TypeError, sqlite3.IntegrityError) as exc:
                raise ValueError(f"Invalid project pack: {exc}") from exc


def _import(history, conn, manifest, stage):
    files, ids = manifest["files"], manifest["records"]
    if not isinstance(ids, list) or not ids or len(set(ids)) != len(ids):
        raise ValueError("Invalid pack record inventory")
    records, expected, prior_ids = [], set(), set()
    for identifier in ids:
        if "/" in safe_name(identifier):
            raise ValueError("Invalid record ID")
        name = f"records/{identifier}.json"
        expected.add(name)
        if name not in files:
            raise ValueError("Pack lacks a declared record")
        rec = validate_record(json.loads((stage / name).read_bytes()))
        if ((rec["id"], rec["project"], rec["project_id"]) != (identifier, manifest["project"], manifest["project_id"])
                or not set(rec["record_parents"]) <= prior_ids):
            raise ValueError("Invalid pack record identity or ancestry")
        prior_ids.add(identifier)
        records.append(rec)
    blobs, captures = dependencies(records)
    if sorted(blobs) != manifest["objects"]:
        raise ValueError("Pack object inventory disagrees with record dependencies")
    sources, new_blobs = {}, {}
    for sha in blobs:
        name, dest = f"objects/{sha}", history.media.path(sha)
        if name in files:
            expected.add(name)
            if files[name] != sha:
                raise ValueError("Object digest differs from its address")
        if dest.exists():
            sources[sha] = history.media.verified_path(sha)
        elif name in files:
            sources[sha] = new_blobs[sha] = stage / name
        else:
            raise ValueError(f"Missing incremental object {sha}")
    staged_store = ArtifactStore(stage)
    capture_rows, new_captures = [], {}
    for cap, sha in captures.items():
        dest = history.store.get_capture_dir(cap)
        directory = staged_store.get_capture_dir(cap)
        for name in CAPTURE_FILES:
            member = f"captures/{cap}/{name}"
            if member in files:
                expected.add(member)
        if not (directory / "manifest.json").is_file():
            raise ValueError(f"Missing capture {cap}")
        if (directory / "video.mp4").exists():
            raise ValueError("Unexpected video.mp4 in pack capture")
        (directory / "video.mp4").hardlink_to(sources[sha])
        capture, events, artifact = _load_capture_index(staged_store, directory)
        if capture.project_id != manifest["project"]:
            raise ValueError("Capture belongs to a different project")
        if dest.exists():
            for name in CAPTURE_FILES | {"video.mp4"}:
                path = dest / name
                if path.is_symlink() or path.exists() != (directory / name).exists() or (
                        path.exists() and compute_file_hash(path) != compute_file_hash(directory / name)):
                    raise ValueError(f"Conflicting capture {cap}")
        else:
            new_captures[dest] = directory
        artifact.path = str(dest / "video.mp4")
        capture_rows.append((capture, events, artifact))
    if set(files) != expected:
        raise ValueError("Unexpected pack payload")

    # Validate every SQL projection before publishing any staged dependency.
    sequence = conn.execute("SELECT coalesce(max(sequence),0) FROM vh_records").fetchone()[0]
    envelopes = []
    for rec in records:
        existing = conn.execute("SELECT sequence FROM vh_records WHERE id=?", (rec["id"],)).fetchone()
        if existing:
            if history._read_record(existing[0], original=True) != rec:
                raise ValueError("Conflicting immutable record identity")
            continue
        sequence += 1
        history._index(conn, dict(rec, sequence=sequence, _imported=True))
        env = dict(envelope_version=1, sequence=sequence, imported_record=rec)
        env["checksum"] = digest(env)
        temp = stage / f"{sequence:016d}.json"
        temp.write_text(packed(env), encoding="utf-8")
        envelopes.append(temp)
    for capture, events, artifact in capture_rows:
        history.catalog.register_capture_index(capture, events, [artifact], connection=conn)
    published_files, published_captures = [], []
    try:
        for sha, path in new_blobs.items():
            dest = history.media.path(sha)
            if dest.exists():
                history.media.verified_path(sha)
                continue
            published_files.append(dest)
            publish_file(path, dest, immutable=True)
        for dest, directory in new_captures.items():
            history.store.make_capture_immutable(directory)
            directory.rename(dest)
            published_captures.append(dest)
            sync_dir(dest.parent)
        for path in envelopes:
            dest = history.records / path.name
            if dest.exists():
                raise ValueError("Conflicting record envelope")
            published_files.append(dest)
            publish_file(path, dest, immutable=True)
        if any(conn.execute("SELECT 1 FROM vh_unavailable WHERE blob=?", (sha,)).fetchone() for sha in blobs):
            history._rebuild(conn)
        conn.commit()
    except BaseException:
        for path in reversed(published_files):
            path.unlink(missing_ok=True)
        for directory in reversed(published_captures):
            shutil.rmtree(directory)
        for parent in {path.parent for path in [*published_files, *published_captures]}:
            sync_dir(parent)
        raise
    return dict(project=manifest["project_id"], project_key=manifest["project"], records=len(records),
                imported_records=len(envelopes), imported_objects=len(new_blobs), imported_captures=len(new_captures))
