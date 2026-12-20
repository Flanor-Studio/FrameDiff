"""Publication, ingestion, audit, and reindexing for FrameDiff.

Manages the lifecycle of capture bundles and derived artifacts:
- Staged validation and atomic directory publication.
- Malformed sidecar diagnostics with line numbers.
- Completion records with SHA-256 integrity verification.
- Capture catalog audit, repair, and reindexing.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
import shutil
from typing import Any, Callable, Dict, List, Optional, Tuple

from framediff import __version__
from framediff.adapters import AdapterClient
from framediff.catalog import Catalog
from framediff.contracts import (
    Artifact,
    CAPTURE_BUNDLE_VERSION,
    CaptureManifest,
    GameplayEvent,
)
from framediff.history_guard import publication_lease
from framediff.media import compute_file_hash, probe_media
from framediff.store import ArtifactStore

logger = logging.getLogger(__name__)


class PublicationError(RuntimeError):
    """Raised when publication or staging cannot be completed."""
    pass


class SidecarValidationError(ValueError):
    """Raised when an event or runtime sidecar file is malformed, with file and line details."""

    def __init__(
        self,
        message: str,
        *,
        path: Optional[str] = None,
        line: Optional[int] = None,
        column: Optional[int] = None,
        details: Optional[Dict[str, Any]] = None,
    ):
        super().__init__(message)
        self.path = path
        self.line = line
        self.column = column
        self.details = details or {}


def validate_events_file(file_path: Path) -> List[GameplayEvent]:
    """Validate events.jsonl line-by-line, raising SidecarValidationError with file and line details."""
    if not file_path.is_file():
        raise SidecarValidationError(f"Events file not found: {file_path}", path=str(file_path))

    events: List[GameplayEvent] = []
    with file_path.open("rb") as f:
        for line_num, line in enumerate(f, start=1):
            try:
                stripped = line.decode("utf-8").strip()
            except UnicodeDecodeError as exc:
                raise SidecarValidationError(
                    f"Malformed event record in {file_path.name!r} at line {line_num}: invalid UTF-8",
                    path=str(file_path), line=line_num,
                ) from exc
            if not stripped:
                continue

            try:
                data = json.loads(stripped)
            except json.JSONDecodeError as e:
                raise SidecarValidationError(
                    f"Malformed event record in '{file_path.name}' at line {line_num}: invalid JSON ({e.msg})",
                    path=str(file_path),
                    line=line_num,
                    column=e.colno,
                ) from e

            if not isinstance(data, dict):
                raise SidecarValidationError(
                    f"Malformed event record in '{file_path.name}' at line {line_num}: expected JSON object, got {type(data).__name__}",
                    path=str(file_path),
                    line=line_num,
                )

            try:
                ev = GameplayEvent.model_validate(data)
                events.append(ev)
            except Exception as e:
                raise SidecarValidationError(
                    f"Malformed event record in '{file_path.name}' at line {line_num}: {e}",
                    path=str(file_path),
                    line=line_num,
                ) from e

    return events


def validate_runtime_file(file_path: Path) -> Dict[str, Any]:
    """Validate runtime.json, raising SidecarValidationError with file and line details."""
    if not file_path.is_file():
        raise SidecarValidationError(f"Runtime file not found: {file_path}", path=str(file_path))

    try:
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except json.JSONDecodeError as e:
        raise SidecarValidationError(
            f"Malformed runtime sidecar in '{file_path.name}' at line {e.lineno}, column {e.colno}: {e.msg}",
            path=str(file_path),
            line=e.lineno,
            column=e.colno,
        ) from e
    except Exception as e:
        raise SidecarValidationError(
            f"Malformed runtime sidecar in '{file_path.name}': {e}",
            path=str(file_path),
        ) from e

    if not isinstance(data, dict):
        raise SidecarValidationError(
            f"Malformed runtime sidecar in '{file_path.name}': expected JSON object, got {type(data).__name__}",
            path=str(file_path),
        )

    return data


def _regular_file(path: Path) -> bool:
    return path.is_file() and not path.is_symlink()


def _probe_video(path: Path) -> dict[str, Any]:
    if not _regular_file(path) or path.stat().st_size == 0:
        raise PublicationError("Publication requires a valid video recording")
    probe = probe_media(path)
    if not probe["has_video"] or not probe["width"] or not probe["height"]:
        raise PublicationError("Recording does not have a video stream with known dimensions")
    return probe


def _load_manifest(
    path: Path, overrides: dict[str, Any] | None = None, *, default_project_id: str = "default",
) -> CaptureManifest:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("expected a JSON object")
        return CaptureManifest.model_validate({"project_id": default_project_id, **data, **(overrides or {})})
    except (OSError, ValueError) as exc:
        raise SidecarValidationError(
            f"Invalid manifest {path}: {exc}", path=str(path),
            line=getattr(exc, "lineno", 1), column=getattr(exc, "colno", None),
        ) from exc


def _publish(
    store: ArtifactStore,
    catalog: Catalog,
    manifest: CaptureManifest | dict[str, Any],
    operation: str,
    stage_inputs: Callable[[Path, CaptureManifest], tuple[CaptureManifest, dict[str, Any] | None]],
) -> tuple[Path, Artifact, dict[str, Any] | None]:
    manifest = CaptureManifest.model_validate(manifest).model_copy()
    capture_id = manifest.capture_id
    destination = store.get_capture_dir(capture_id)
    stage = store.create_staging_dir(f"{operation}_{capture_id}")
    try:
        manifest, response = stage_inputs(stage, manifest)
        video = stage / "video.mp4"
        probe = _probe_video(video)
        manifest.resolution = probe["width"], probe["height"]
        manifest.bundle_version = CAPTURE_BUNDLE_VERSION

        events_path = stage / "events.jsonl"
        runtime_path = stage / "runtime.json"
        events = validate_events_file(events_path) if events_path.is_file() else []
        if runtime_path.is_file():
            validate_runtime_file(runtime_path)
        with publication_lease(store.base_dir / "history"):
            try:
                hashes = store._finalize_capture(stage, destination, manifest)
            except FileExistsError as exc:
                raise PublicationError(str(exc)) from exc
            artifact = _video_artifact(destination, probe, hashes["video.mp4"])
            catalog.register_capture_index(manifest, events, [artifact])
    except BaseException as exc:
        if stage.is_dir():
            try:
                (stage / "incomplete.json").write_text(
                    json.dumps({"capture_id": capture_id, "error": str(exc), "incomplete": True}),
                    encoding="utf-8",
                )
            except OSError:
                logger.warning("Failed to mark stage incomplete at %s", stage)
        raise

    return destination, artifact, response


def publish_ingest(
    store: ArtifactStore,
    catalog: Catalog,
    recording: Path,
    manifest: CaptureManifest | dict[str, Any],
    *,
    manifest_path: Path | None = None,
    events_path: Path | None = None,
    runtime_path: Path | None = None,
) -> tuple[Path, Artifact, dict[str, Any] | None]:
    """Copy, validate and atomically publish a supplied recording and sidecars."""

    def stage_inputs(stage: Path, supplied: CaptureManifest):
        shutil.copyfile(recording, stage / "video.mp4")
        if manifest_path is not None:
            overrides = {"capture_id": supplied.capture_id}
            for field in ("scenario", "build", "project_id"):
                if field in supplied.model_fields_set and getattr(supplied, field) is not None:
                    overrides[field] = getattr(supplied, field)
            supplied = _load_manifest(manifest_path, overrides, default_project_id=supplied.project_id)
        for source, name in ((events_path, "events.jsonl"), (runtime_path, "runtime.json")):
            if source is None:
                continue
            try:
                shutil.copyfile(source, stage / name)
            except OSError as exc:
                raise SidecarValidationError(f"Cannot copy sidecar {source}: {exc}", path=str(source)) from exc
        return supplied, None

    sources = {"events.jsonl": events_path, "runtime.json": runtime_path}
    try:
        return _publish(store, catalog, manifest, "ingest", stage_inputs)
    except SidecarValidationError as exc:
        source = sources.get(Path(exc.path).name) if exc.path else None
        if source is None:
            raise
        raise SidecarValidationError(
            f"{source}: {exc}", path=str(source), line=exc.line, column=exc.column,
        ) from exc


def publish_capture(
    store: ArtifactStore,
    catalog: Catalog,
    adapter: AdapterClient,
    manifest: CaptureManifest | dict[str, Any],
    *,
    parameters: dict[str, Any] | None = None,
    timeout: float = 120,
) -> tuple[Path, Artifact, dict[str, Any] | None]:
    """Run an adapter in an isolated staging directory and finalize its bundle."""

    def stage_inputs(stage: Path, supplied: CaptureManifest):
        response = adapter.capture(
            scenario=supplied.scenario or "default", output_dir=stage, parameters=parameters, timeout=timeout,
        )
        if not response.ok or not response.supported:
            raise PublicationError(f"Adapter capture failed: {response.error or 'capture is unsupported'}")
        for name in ("manifest.json", "events.jsonl", "runtime.json", "video.mp4", "complete.json"):
            path = stage / name
            if path.is_symlink() or (path.exists() and not path.is_file()):
                raise PublicationError(f"Adapter produced an invalid file: {name}")
        if not (stage / "video.mp4").is_file():
            raise PublicationError("Adapter reported success but did not produce a valid video recording")
        path = stage / "manifest.json"
        if path.is_file():
            overrides = {"capture_id": supplied.capture_id}
            for field in ("scenario", "build"):
                if getattr(supplied, field) is not None:
                    overrides[field] = getattr(supplied, field)
            supplied = _load_manifest(path, overrides, default_project_id=supplied.project_id)
        return supplied, response.data

    return _publish(store, catalog, manifest, "capture", stage_inputs)


def _video_artifact(directory: Path, probe: dict[str, Any], digest: str) -> Artifact:
    return Artifact(
        id=f"{directory.name}_video", kind="video", path=str((directory / "video.mp4").resolve()),
        width=probe["width"], height=probe["height"], duration_ms=probe["duration_ms"],
        capture_id=directory.name, content_hash=digest, tool_version=__version__,
    )


def _load_capture_index(store: ArtifactStore, directory: Path):
    capture_id = directory.name
    if not _regular_file(directory / "manifest.json"):
        raise PublicationError("Missing or invalid manifest.json")
    manifest = _load_manifest(directory / "manifest.json")
    if manifest.bundle_version is not None and manifest.bundle_version >= CAPTURE_BUNDLE_VERSION:
        if manifest.capture_id != capture_id:
            raise PublicationError(f"Manifest capture ID differs from directory name {capture_id!r}")
        valid, errors = store.verify_capture_integrity(capture_id)
        if not valid:
            raise PublicationError("Integrity check failed: " + ", ".join(errors))
    else:
        manifest.capture_id = capture_id
    probe = _probe_video(directory / "video.mp4")
    events_path = directory / "events.jsonl"
    events = validate_events_file(events_path) if events_path.is_file() else []
    runtime_path = directory / "runtime.json"
    if runtime_path.is_file():
        validate_runtime_file(runtime_path)
    video = _video_artifact(directory, probe, compute_file_hash(directory / "video.mp4"))
    return manifest, events, video


def _incomplete(directory: Path) -> str | None:
    marker = directory / "incomplete.json"
    if marker.is_file():
        try:
            return json.loads(marker.read_text(encoding="utf-8")).get("error") or "Incomplete capture"
        except (OSError, ValueError, AttributeError):
            return "Incomplete capture"
    video = directory / "video.mp4"
    if not _regular_file(video) or video.stat().st_size == 0:
        return "Missing or empty video.mp4"
    manifest_path = directory / "manifest.json"
    if not manifest_path.exists():
        return "Missing manifest.json"
    if manifest_path.is_file() and not (directory / "complete.json").is_file():
        if (_load_manifest(manifest_path).bundle_version or 0) >= CAPTURE_BUNDLE_VERSION:
            return "Missing complete.json"
    return None


def _derived_artifacts(directory: Path, capture_id: str | None, catalog: Catalog):
    if not directory.is_dir() or directory.is_symlink():
        return
    for entry in sorted(directory.iterdir()):
        if entry.name.startswith(".") or entry.is_symlink():
            continue
        try:
            if entry.is_dir():
                sidecar = entry / "artifact.json"
                if not _regular_file(sidecar):
                    continue
                artifact = Artifact.model_validate_json(sidecar.read_text(encoding="utf-8"))
                if (
                    artifact.id != entry.name or artifact.capture_id != capture_id
                    or Path(artifact.path).name != artifact.path or "/" in artifact.path or "\\" in artifact.path
                ):
                    continue
                content = entry / artifact.path
                if not _regular_file(content) or compute_file_hash(content) != artifact.content_hash:
                    continue
                artifact.path = str(content.resolve())
                yield artifact
            elif entry.is_file() and entry.suffix.lower() in (".png", ".jpg", ".jpeg", ".mp4", ".mov", ".mkv", ".wav", ".mp3", ".aac", ".ogg"):
                known = catalog.find_artifact_by_path(entry)
                kind = "image"
                if entry.suffix.lower() in (".mp4", ".mov", ".mkv"):
                    kind = "video"
                elif entry.suffix.lower() in (".wav", ".mp3", ".aac", ".ogg"):
                    kind = "audio"
                elif "diff" in entry.stem:
                    kind = "diff"
                artifact = known or Artifact(id=entry.stem, kind=kind, path=str(entry.resolve()), capture_id=capture_id)
                yield artifact.model_copy(update={"legacy": True, "content_hash": compute_file_hash(entry)})
        except (OSError, ValueError) as exc:
            logger.debug("Skipping invalid derived artifact %s: %s", entry, exc)


def _capture_directories(store: ArtifactStore) -> list[Path]:
    return sorted(path for path in store.captures_dir.iterdir() if path.is_dir() and not path.is_symlink())


def audit_captures(store: ArtifactStore, catalog: Catalog) -> dict[str, Any]:
    """Report uncataloged, incomplete, legacy and invalid captures."""
    directories = _capture_directories(store)
    report = {"uncataloged": [], "incomplete": [], "legacy": [], "invalid": [], "total_on_disk": len(directories)}
    for stage in sorted(store.staging_dir.iterdir()):
        if not stage.is_dir() or stage.is_symlink():
            continue
        marker = stage / "incomplete.json"
        try:
            data = json.loads(marker.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                data = {}
        except (OSError, ValueError):
            data = {}
        report["incomplete"].append({
            "capture_id": data.get("capture_id", stage.name), "path": str(stage),
            "reason": data.get("error") or "Unpublished staging directory",
        })
    for directory in directories:
        row = {"capture_id": directory.name, "path": str(directory)}
        try:
            reason = _incomplete(directory)
            if reason is not None:
                report["incomplete"].append({**row, "reason": reason})
                continue
            manifest, _, _ = _load_capture_index(store, directory)
        except (OSError, ValueError, RuntimeError) as exc:
            report["invalid"].append({**row, "reason": str(exc)})
            continue
        if (manifest.bundle_version or 0) < CAPTURE_BUNDLE_VERSION or any(
            artifact.legacy for artifact in _derived_artifacts(directory / "derived", directory.name, catalog)
        ):
            report["legacy"].append(row)
        if catalog.get_capture(directory.name) is None:
            report["uncataloged"].append(row)
    return report


def reindex_captures(store: ArtifactStore, catalog: Catalog) -> dict[str, Any]:
    """Replace the catalog index from disk, keeping reviews and operation history."""
    entries = []
    skipped_incomplete = []
    skipped_invalid = []
    with catalog.capture_index_rebuild() as connection:
        for directory in _capture_directories(store):
            try:
                if _incomplete(directory) is not None:
                    skipped_incomplete.append(directory.name)
                    continue
                manifest, events, video = _load_capture_index(store, directory)
                artifacts = [video, *_derived_artifacts(directory / "derived", directory.name, catalog)]
                entries.append((manifest, events, artifacts))
            except (OSError, ValueError, RuntimeError):
                skipped_invalid.append(directory.name)
        standalone = list(_derived_artifacts(store.base_dir / "derived", None, catalog))
        catalog.replace_capture_index(entries, standalone, connection=connection)
    return {
        "reindexed_captures": [manifest.capture_id for manifest, _, _ in entries],
        "reindexed_events": sum(len(events) for _, events, _ in entries),
        "reindexed_artifacts": sum(len(artifacts) for _, _, artifacts in entries) + len(standalone),
        "skipped_incomplete": skipped_incomplete, "skipped_invalid": skipped_invalid,
        "preserved_reviews": len(catalog.list_reviews()),
        "preserved_operations": len(catalog.list_operations(limit=-1)),
    }


def sync_captures(store: ArtifactStore, catalog: Catalog) -> int:
    """Discover published inputs and derived evidence missing from the catalog."""
    count = 0
    for directory in _capture_directories(store):
        capture_id = directory.name
        manifest = catalog.get_capture(capture_id)
        video = catalog.get_artifact(f"{capture_id}_video")
        if manifest is None or video is None:
            try:
                if _incomplete(directory) is not None:
                    continue
                indexed_manifest, events, indexed_video = _load_capture_index(store, directory)
                catalog.register_capture_index(indexed_manifest, events, [indexed_video])
                count += int(manifest is None)
            except (OSError, ValueError, RuntimeError) as exc:
                logger.debug("Skipping invalid capture %s: %s", directory, exc)
                continue
        for artifact in _derived_artifacts(directory / "derived", capture_id, catalog):
            known = catalog.get_artifact(artifact.id)
            if known is None or known.legacy != artifact.legacy:
                catalog.register_artifact(artifact)
    return count
