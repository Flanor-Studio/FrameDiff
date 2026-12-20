"""Publish deterministic media artifacts and their sidecars in one directory."""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any, Callable

from framediff import __version__
from framediff.catalog import Catalog
from framediff.contracts import Artifact, DERIVATION_VERSION, FrameSelection
from framediff.history_guard import publication_lease
from framediff.media import compute_file_hash, decode_frames
from framediff.store import ArtifactStore


@dataclass(frozen=True)
class Derivation:
    operation: str
    kind: str
    suffix: str
    capture_id: str | None
    inputs: list[dict[str, Any]]
    parameters: dict[str, Any]

    @property
    def id(self) -> str:
        key = {
            "version": DERIVATION_VERSION, "operation": self.operation, "capture_id": self.capture_id,
            "inputs": self.inputs, "parameters": self.parameters,
        }
        encoded = json.dumps(key, separators=(",", ":"), sort_keys=True, allow_nan=False)
        return f"{self.operation}_{sha256(encoded.encode()).hexdigest()}"


class DerivationJob:
    """Allocate temporary output on the artifact filesystem and publish verified results."""

    def __init__(self, store: ArtifactStore, catalog: Catalog):
        self.store = store
        self.catalog = catalog

    def root(self, request: Derivation) -> Path:
        if request.capture_id is not None:
            return self.store.get_derived_dir(request.capture_id)
        root = self.store.base_dir / "derived"
        root.mkdir(parents=True, exist_ok=True)
        return root

    def cached(self, request: Derivation) -> Artifact | None:
        directory = self.root(request) / request.id
        if not directory.exists():
            return None
        artifact = Artifact.model_validate_json((directory / "artifact.json").read_text(encoding="utf-8"))
        expected_name = "media" + request.suffix
        if (
            artifact.id != request.id or artifact.path != expected_name
            or artifact.derivation_version != DERIVATION_VERSION
            or artifact.content_hash != compute_file_hash(directory / expected_name)
        ):
            raise ValueError(f"Invalid cached derivation {request.id}")
        artifact.path = str((directory / expected_name).resolve())
        self.catalog.register_artifact(artifact)
        return artifact

    def publish(self, request: Derivation, rendered: dict[str, Any], **attributes: Any) -> Artifact:
        source = Path(rendered["path"])
        root = self.root(request)
        with publication_lease(self.store.base_dir / "history"), TemporaryDirectory(prefix=".publish-", dir=root) as name:
            stage = Path(name) / request.id
            stage.mkdir()
            filename = "media" + request.suffix
            source.replace(stage / filename)
            artifact = Artifact(
                id=request.id, kind=request.kind, capture_id=request.capture_id, path=filename,
                width=rendered.get("width"), height=rendered.get("height"),
                duration_ms=rendered.get("duration_ms"), content_hash=compute_file_hash(stage / filename),
                derivation_version=DERIVATION_VERSION, legacy=False, tool_version=__version__,
                transform_params={
                    **request.parameters, "operation": request.operation, "inputs": request.inputs,
                }, **attributes,
            )
            (stage / "artifact.json").write_text(artifact.model_dump_json(indent=2), encoding="utf-8")
            try:
                stage.rename(root / request.id)
            except OSError:
                if not (root / request.id).is_dir():
                    raise
            published = self.cached(request)
            if published is None:
                raise RuntimeError(f"Derivation {request.id} was not published")
            return published

    def render(
        self, request: Derivation, render_file: Callable[[Path], dict[str, Any]], **attributes: Any
    ) -> Artifact:
        existing = self.cached(request)
        if existing is not None:
            return existing
        with TemporaryDirectory(prefix=".render-", dir=self.store.base_dir) as name:
            path = Path(name) / ("media" + request.suffix)
            return self.publish(request, render_file(path), **attributes)

    def frames(self, entries: list[tuple[str, Path, FrameSelection]]) -> list[tuple[Artifact, bool]]:
        """Decode uncached selections in batches and retain entry order."""
        requests = [
            Derivation("frame", "image", ".png", capture_id, [selection.identity.model_dump(mode="json")], {
                "frame": selection.model_dump(mode="json"), "requested_ms": selection.requested_ms,
                "actual_ms": selection.actual_ms, "pixel_format": "rgba",
            })
            for capture_id, _, selection in entries
        ]
        results = {request.id: (artifact, True) for request in requests if (artifact := self.cached(request))}
        pending: dict[Path, dict[str, tuple[Derivation, FrameSelection, Path]]] = {}
        with TemporaryDirectory(prefix=".frames-", dir=self.store.base_dir) as name:
            for request, (_, video, selection) in zip(requests, entries):
                if request.id not in results:
                    output = Path(name) / f"{request.id}.png"
                    pending.setdefault(video, {})[request.id] = (request, selection, output)
            for video, batch in pending.items():
                items = list(batch.values())
                rendered = decode_frames(video, [(selection, path) for _, selection, path in items])
                for (request, _, _), result in zip(items, rendered):
                    artifact = self.publish(
                        request, result, timestamp_ms=result["timestamp_ms"],
                        source_artifact_id=f"{request.capture_id}_video",
                    )
                    results[request.id] = (artifact, False)
        return [results[request.id] for request in requests]
