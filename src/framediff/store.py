"""Artifact storage, capture bundles, and caching."""

from __future__ import annotations

from collections import defaultdict
import datetime
import json
import os
import re
from pathlib import Path
import shutil
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple
import uuid

from framediff.contracts import (
    Artifact,
    CAPTURE_BUNDLE_VERSION,
    DEFAULT_ARTIFACT_DIR,
    CaptureManifest,
    DERIVATION_VERSION,
    GameplayEvent,
    ProjectConfig,
)
from framediff.media import compute_file_hash


PRIMARY_CONFIG_FILENAME = "framediff.json"
LEGACY_CONFIG_FILENAMES = ["observer.json", "game-observer.json", ".observer.json"]
CONFIG_FILENAMES = [PRIMARY_CONFIG_FILENAME, *LEGACY_CONFIG_FILENAMES]
LEGACY_ARTIFACT_DIR = ".game-observer"


def find_config_file(root: Path) -> Optional[Path]:
    """Return the active config file path under root, preferring framediff.json."""
    resolved = Path(root).resolve()
    for cfg in CONFIG_FILENAMES:
        cfg_file = resolved / cfg
        if cfg_file.is_file():
            return cfg_file
    return None


def _write_json_atomic(path: Path, data: Dict[str, Any]) -> None:
    """Atomically write JSON data to path using a sibling temporary file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(data, stream, indent=2)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp_path, path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def migrate_legacy_config(
    root: Path,
    *,
    defaults: Optional[Dict[str, Any]] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Safely migrate legacy observer config files to framediff.json.

    Preserves all existing user keys (including unknown/custom keys) and only
    removes the legacy file after framediff.json is atomically written and
    validated.
    """
    resolved = Path(root).resolve()
    primary = resolved / PRIMARY_CONFIG_FILENAME

    if primary.is_file() and not force:
        with open(primary, "r", encoding="utf-8") as f:
            existing = json.load(f)
        return {"path": primary, "migrated_from": None, "config": existing}

    for legacy_name in LEGACY_CONFIG_FILENAMES:
        legacy_path = resolved / legacy_name
        if not legacy_path.is_file():
            continue
        with open(legacy_path, "r", encoding="utf-8") as f:
            legacy_data = json.load(f)
        if not isinstance(legacy_data, dict):
            raise ValueError(f"Legacy config {legacy_name} must contain a JSON object")

        merged: Dict[str, Any] = {}
        if defaults:
            for key, value in defaults.items():
                if key not in legacy_data:
                    merged[key] = value
        merged.update(legacy_data)
        merged.setdefault("schema_version", 1)
        merged.setdefault("project_id", resolved.name)

        # Validate before writing
        ProjectConfig.model_validate(merged)

        _write_json_atomic(primary, merged)
        # Re-read and verify clean parse before deleting legacy file
        with open(primary, "r", encoding="utf-8") as f:
            verified = json.load(f)
        ProjectConfig.model_validate(verified)

        legacy_path.unlink()
        return {"path": primary, "migrated_from": legacy_name, "config": verified}

    if primary.is_file():
        with open(primary, "r", encoding="utf-8") as f:
            existing = json.load(f)
        return {"path": primary, "migrated_from": None, "config": existing}

    return {"path": None, "migrated_from": None, "config": None}


def find_project_root(start_dir: Optional[Path] = None) -> Path:
    """Find the project root by locating framediff.json, legacy configs, .framediff, or .git."""
    current = (start_dir or Path.cwd()).resolve()
    for parent in [current, *current.parents]:
        for cfg in CONFIG_FILENAMES:
            if (parent / cfg).exists():
                return parent
        if any((parent / name).is_dir() for name in (DEFAULT_ARTIFACT_DIR, LEGACY_ARTIFACT_DIR)):
            return parent
        if (parent / ".git").exists():
            return parent
    return current


def load_project_config(project_dir: Optional[Path] = None) -> ProjectConfig:
    """Load project config from framediff.json (or legacy observer.json) read-only."""
    root = find_project_root(project_dir)
    artifact_dir = DEFAULT_ARTIFACT_DIR
    if not (root / artifact_dir).exists() and (root / LEGACY_ARTIFACT_DIR).is_dir():
        artifact_dir = LEGACY_ARTIFACT_DIR
    for cfg in CONFIG_FILENAMES:
        cfg_file = root / cfg
        if cfg_file.is_file():
            try:
                with open(cfg_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                data.setdefault("artifact_dir", artifact_dir)
                return ProjectConfig.model_validate(data)
            except Exception:
                pass
    return ProjectConfig(project_id=root.name, artifact_dir=artifact_dir)


class ArtifactStore:
    """Manages files and capture bundles in the artifact directory."""

    def __init__(self, base_dir: Optional[Path] = None):
        if base_dir:
            self.base_dir = base_dir.resolve()
        else:
            root = find_project_root()
            cfg = load_project_config(root)
            artifact_dir_path = Path(cfg.artifact_dir)
            if artifact_dir_path.is_absolute():
                self.base_dir = artifact_dir_path
            else:
                self.base_dir = (root / artifact_dir_path).resolve()

        self.captures_dir = self.base_dir / "captures"
        self.captures_dir.mkdir(parents=True, exist_ok=True)
        self.staging_dir = self.base_dir / "staging"
        self.staging_dir.mkdir(parents=True, exist_ok=True)

    def generate_capture_id(self, scenario: Optional[str] = None) -> str:
        """Generate a sequential or timestamped capture ID."""
        return f"cap_{time.time_ns()}_{uuid.uuid4().hex[:12]}"

    def get_capture_dir(self, capture_id: str) -> Path:
        """Return the path of a single capture directory."""
        if (
            not re.fullmatch(r"[A-Za-z0-9_.-]+", capture_id)
            or capture_id in (".", "..") or capture_id.endswith(".")
        ):
            raise ValueError(f"Invalid capture ID: {capture_id!r}")
        path = self.captures_dir / capture_id
        if path.is_symlink():
            raise ValueError(f"Capture directory cannot be a symbolic link: {capture_id!r}")
        return path

    def get_derived_dir(self, capture_id: str) -> Path:
        """Return the derived artifact directory for a capture."""
        d = self.get_capture_dir(capture_id) / "derived"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def create_staging_dir(self, prefix: str = "stage") -> Path:
        """Create a unique staging directory on the artifact filesystem."""
        ts = int(time.time() * 1000)
        uid = uuid.uuid4().hex[:8]
        stage_dir = self.staging_dir / f"{prefix}_{ts}_{uid}"
        stage_dir.mkdir()
        return stage_dir

    def write_completion(
        self,
        capture_dir: Path,
        file_hashes: Dict[str, str],
        bundle_version: int = CAPTURE_BUNDLE_VERSION,
    ) -> Path:
        """Write completion record complete.json containing SHA-256 hashes of finalized inputs."""
        complete_file = capture_dir / "complete.json"
        record = {
            "bundle_version": bundle_version,
            "published_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "files": file_hashes,
        }
        with open(complete_file, "w", encoding="utf-8") as f:
            json.dump(record, f, indent=2)
        return complete_file

    def load_completion(self, capture_id: str) -> Optional[Dict[str, Any]]:
        """Load complete.json for a capture if present."""
        path = self.get_capture_dir(capture_id) / "complete.json"
        if not path.is_file():
            return None
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None

    def verify_capture_integrity(self, capture_id: str) -> Tuple[bool, List[str]]:
        """Verify capture input file hashes against complete.json."""
        cap_dir = self.get_capture_dir(capture_id)
        comp = self.load_completion(capture_id)
        if not comp:
            manifest = self.load_manifest(capture_id)
            if manifest and getattr(manifest, "bundle_version", None) is None:
                return True, []  # Legacy capture
            return False, ["Missing complete.json"]

        if not isinstance(comp, dict) or comp.get("bundle_version") != CAPTURE_BUNDLE_VERSION:
            return False, ["Invalid completion record version"]
        files_map = comp.get("files")
        required = {"manifest.json", "video.mp4"}
        required.update(name for name in ("events.jsonl", "runtime.json") if (cap_dir / name).exists())
        if not isinstance(files_map, dict) or not required <= files_map.keys():
            return False, ["Completion record is missing capture inputs"]

        errors: List[str] = []
        for rel_name, expected_hash in files_map.items():
            if not isinstance(rel_name, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+", rel_name):
                errors.append(f"Invalid completion entry: {rel_name!r}")
                continue
            f_path = cap_dir / rel_name
            if not f_path.is_file() or f_path.is_symlink():
                errors.append(f"Missing or invalid file: {rel_name}")
                continue
            if not isinstance(expected_hash, str) or compute_file_hash(f_path) != expected_hash:
                errors.append(f"Hash mismatch on {rel_name}")
        return not errors, errors

    def make_capture_immutable(self, capture_dir: Path) -> None:
        """Mark capture input files read-only to ensure immutability after publication."""
        for entry in capture_dir.iterdir():
            if entry.is_file():
                try:
                    os.chmod(entry, 0o444)
                except Exception:
                    pass

    def save_derived_artifact(
        self,
        capture_id: str,
        artifact: Artifact,
        content_path: Optional[Path] = None,
    ) -> Artifact:
        """Save a derived artifact into derived/<artifact-id>/ with its local artifact.json manifest."""
        art_dir = self.get_derived_dir(capture_id) / artifact.id
        art_dir.mkdir(parents=True, exist_ok=True)

        file_name = Path(artifact.path).name
        dst_content = art_dir / file_name

        if content_path and content_path.resolve() != dst_content.resolve():
            shutil.copy2(content_path, dst_content)

        content_hash = artifact.content_hash or compute_file_hash(dst_content)

        # In artifact.json, path is relative to the artifact directory
        rel_artifact = artifact.model_copy()
        rel_artifact.path = file_name
        rel_artifact.content_hash = content_hash
        rel_artifact.legacy = False
        if rel_artifact.derivation_version is None:
            rel_artifact.derivation_version = DERIVATION_VERSION

        manifest_file = art_dir / "artifact.json"
        with open(manifest_file, "w", encoding="utf-8") as f:
            f.write(rel_artifact.model_dump_json(indent=2))

        # Return artifact pointing to absolute path on disk
        result = artifact.model_copy()
        result.path = str(dst_content.resolve())
        result.content_hash = content_hash
        result.legacy = False
        if result.derivation_version is None:
            result.derivation_version = DERIVATION_VERSION
        return result

    def create_capture_bundle(
        self,
        capture_id: str,
        video_src: Path,
        manifest: CaptureManifest,
        events: Optional[List[GameplayEvent]] = None,
        runtime_data: Optional[Dict[str, Any]] = None,
    ) -> Path:
        """Publish a complete bundle without replacing previously published evidence."""
        destination = self.get_capture_dir(capture_id)
        published = manifest.model_copy(update={"capture_id": capture_id, "bundle_version": CAPTURE_BUNDLE_VERSION})
        with tempfile.TemporaryDirectory(dir=self.staging_dir) as temp:
            stage = Path(temp)
            shutil.copy2(video_src, stage / "video.mp4")
            (stage / "derived").mkdir()
            with (stage / "events.jsonl").open("w", encoding="utf-8") as stream:
                for event in events or ():
                    stream.write(event.model_dump_json() + "\n")
            with (stage / "runtime.json").open("w", encoding="utf-8") as stream:
                json.dump(runtime_data or {}, stream, indent=2)
            self._finalize_capture(stage, destination, published)
        # Preserve the bundle version returned through the caller's manifest.
        manifest.bundle_version = published.bundle_version
        return destination

    def _finalize_capture(self, stage: Path, destination: Path, manifest: CaptureManifest) -> Dict[str, str]:
        """Seal staged inputs and publish the complete directory in one rename."""
        (stage / "manifest.json").write_text(manifest.model_dump_json(indent=2), encoding="utf-8")
        names = ["manifest.json", "video.mp4"]
        names.extend(name for name in ("events.jsonl", "runtime.json") if (stage / name).is_file())
        hashes = {name: compute_file_hash(stage / name) for name in names}
        self.write_completion(stage, hashes)
        self.make_capture_immutable(stage)
        if destination.exists():
            raise FileExistsError(f"Capture directory already exists: {destination}")
        try:
            stage.rename(destination)
        except OSError as exc:
            # Concurrent publishers always rename nonempty bundles: only one can win.
            if destination.exists():
                raise FileExistsError(f"Capture directory already exists: {destination}") from exc
            raise
        return hashes

    def load_manifest(self, capture_id: str) -> Optional[CaptureManifest]:
        """Load manifest.json for a capture."""
        path = self.get_capture_dir(capture_id) / "manifest.json"
        if not path.is_file():
            return None
        with open(path, "r", encoding="utf-8") as f:
            return CaptureManifest.model_validate_json(f.read())

    def load_events(self, capture_id: str) -> List[GameplayEvent]:
        """Load events from events.jsonl for a capture, preserving source order and occurrences."""
        path = self.get_capture_dir(capture_id) / "events.jsonl"
        events: List[GameplayEvent] = []
        if not path.is_file():
            return events
        occ_counts: Dict[str, int] = defaultdict(int)
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    try:
                        ev = GameplayEvent.model_validate_json(line)
                        ev.source_order = len(events)
                        ev.occurrence = occ_counts[ev.event]
                        occ_counts[ev.event] += 1
                        events.append(ev)
                    except Exception:
                        pass
        return events

    def load_runtime(self, capture_id: str) -> Dict[str, Any]:
        """Load runtime.json for a capture."""
        path = self.get_capture_dir(capture_id) / "runtime.json"
        if not path.is_file():
            return {}
        with open(path, "r", encoding="utf-8") as f:
            try:
                return json.load(f)
            except Exception:
                return {}

    def get_video_path(self, capture_id: str) -> Optional[Path]:
        """Get the video.mp4 path for a capture."""
        video_path = self.get_capture_dir(capture_id) / "video.mp4"
        return video_path if video_path.is_file() else None

    def find_cached_artifact(self, artifact_path: Path) -> Optional[str]:
        """Return content hash if file already exists and is non-empty."""
        if artifact_path.is_file() and artifact_path.stat().st_size > 0:
            return compute_file_hash(artifact_path)
        return None
