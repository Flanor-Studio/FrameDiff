"""Compatibility entry point for aligned comparison evidence."""

from __future__ import annotations

from typing import Any, Optional

from framediff.catalog import Catalog
from framediff.contracts import Artifact, SelectionError
from framediff.service import compare_captures_service
from framediff.store import ArtifactStore


class ComparisonError(Exception):
    """Raised when captures cannot be compared."""


def compare_captures(
    store: ArtifactStore,
    catalog: Catalog,
    before_capture_id: str,
    after_capture_id: str,
    event_name: Optional[str] = None,
    at_ms: Optional[int] = None,
    clip_duration_ms: int = 3000,
    generate_clip: bool = True,
    generate_diff: bool = True,
) -> tuple[list[Artifact], dict[str, Any]]:
    """Use the shared comparison implementation and keep historical metadata keys."""
    try:
        artifacts, metadata, _ = compare_captures_service(
            store, catalog, before_capture_id, after_capture_id, event_name=event_name,
            at_ms=at_ms, generate_clip=generate_clip, generate_diff=generate_diff,
            clip_duration_ms=clip_duration_ms,
        )
    except (FileNotFoundError, SelectionError) as exc:
        raise ComparisonError(str(exc)) from exc
    return artifacts, {**metadata, "alignment_mode": f"event:{event_name}" if event_name else "manual_timestamp"}
