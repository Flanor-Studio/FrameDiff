"""Checksummed, streaming archives shared by project packs and backups."""

from contextlib import contextmanager
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import tempfile
from zipfile import BadZipFile, ZIP_STORED, ZipFile

from .history_media import digest, packed, publish_file
from .media import compute_file_hash


def safe_name(name):
    if not isinstance(name, str) or not name or "\\" in name or ":" in name or "\0" in name:
        raise ValueError("Invalid archive path")
    path = PurePosixPath(name)
    if (path.is_absolute() or any(p in ("", ".", "..") or p.endswith((".", " ")) or
                                  re.fullmatch(r"CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³]", p.split(".")[0].rstrip(), re.I)
                                  for p in name.split("/"))):
        raise ValueError(f"Invalid archive path {name!r}")
    return name


def write_archive(output, kind, metadata, files):
    """Publish a complete new archive. Files maps member names to bytes or regular files."""
    output = Path(output)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        staged = Path(tmp) / "archive"
        with ZipFile(staged, "w", compression=ZIP_STORED, allowZip64=True) as archive:
            entries = {}
            for name, source in sorted(files.items()):
                safe_name(name)
                if isinstance(source, bytes):
                    archive.writestr(name, source)
                    sha = hashlib.sha256(source).hexdigest()
                else:
                    if source.is_symlink() or not source.is_file():
                        raise ValueError(f"Missing or nonregular archive input {source}")
                    sha_hash = hashlib.sha256()
                    with source.open("rb") as inp, archive.open(name, "w", force_zip64=True) as dest:
                        for block in iter(lambda: inp.read(1024 * 1024), b""):
                            sha_hash.update(block)
                            dest.write(block)
                    sha = sha_hash.hexdigest()
                entries[name] = sha
            manifest = dict(format=kind, version=1, files=entries, **metadata)
            manifest["checksum"] = digest(manifest)
            archive.writestr("manifest.json", packed(manifest))
        publish_file(staged, output)
        return manifest


def read_manifest(archive, kind):
    infos = archive.infolist()
    names = set()
    for info in infos:
        name = safe_name(info.filename)
        if name in names or info.compress_type != ZIP_STORED or stat.S_ISLNK(info.external_attr >> 16):
            raise ValueError(f"Invalid or duplicate archive member {name!r}")
        names.add(name)
    if "manifest.json" not in names or archive.getinfo("manifest.json").file_size > 64 * 1024 * 1024:
        raise ValueError("Missing or oversized archive manifest")
    manifest = json.loads(archive.read("manifest.json"))
    if (not isinstance(manifest, dict) or manifest.get("format") != kind or manifest.get("version") != 1
            or digest({k: v for k, v in manifest.items() if k != "checksum"}) != manifest.get("checksum")):
        raise ValueError("Archive format or manifest checksum mismatch")
    entries = manifest.get("files")
    if (not isinstance(entries, dict) or names != set(entries) | {"manifest.json"} or "manifest.json" in entries
            or any(not isinstance(v, str) or not re.fullmatch("[0-9a-f]{64}", v) for v in entries.values())):
        raise ValueError("Archive inventory does not match payload")
    return manifest


@contextmanager
def staged_archive(source, kind, parent):
    try:
        with ZipFile(source) as archive, tempfile.TemporaryDirectory(dir=parent) as tmp:
            manifest = read_manifest(archive, kind)
            stage = Path(tmp)
            for name, sha in manifest["files"].items():
                target = stage / name
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(name) as inp, target.open("xb") as out:
                    shutil.copyfileobj(inp, out, length=1024 * 1024)
                if compute_file_hash(target) != sha:
                    raise ValueError(f"Checksum mismatch for {name}")
            yield manifest, stage
    except BadZipFile as exc:
        raise ValueError(f"Invalid {kind} archive: {exc}") from exc
