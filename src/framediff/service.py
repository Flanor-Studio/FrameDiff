"""Shared domain services for FrameDiff.

Used by both the CLI and the local Inspector backend.
Never invokes the CLI through a shell; operates directly on Python models and stores.
All operations are instrumented in the SQLite catalog.
"""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import uuid

from PIL import Image

from framediff.adapters import AdapterClient
from framediff.alignment import event_seek_time, resolve_selection
from framediff.catalog import Catalog
from framediff.contracts import (
    Alignment,
    Artifact,
    CaptureManifest,
    FrameSelection,
    GameplayEvent,
    OperationRecord,
    ProjectConfig,
    ReviewRecord,
    SelectionError,
)
from framediff.derivation import Derivation, DerivationJob
from framediff.media import (
    build_frame_index,
    calculate_effective_crop,
    compute_file_hash,
    create_contact_sheet,
    create_diff_image,
    create_side_by_side_image,
    create_side_by_side_video,
    crop_image,
    extract_audio,
    extract_clip,
    get_decoder_version,
    probe_media,
    select_frame,
)
from framediff.publication import sync_captures
from framediff.store import ArtifactStore

logger = logging.getLogger(__name__)


def generate_operation_id(name: str) -> str:
    """Generate a readable operation ID."""
    return f"op_{name}_{uuid.uuid4().hex}"


def generate_review_id(target_type: str, target_id: str) -> str:
    """Generate a consistent or unique review ID."""
    clean_target = target_id.replace(":", "_").replace("/", "_")
    rand = uuid.uuid4().hex[:4]
    return f"rev_{target_type}_{clean_target}_{rand}"


# ---------------------------------------------------------------------------
# Capture Discovery and Catalog Synchronization
# ---------------------------------------------------------------------------

def sync_captures_from_disk(store: ArtifactStore, catalog: Catalog) -> int:
    """Discover published captures through the shared publication module."""
    return sync_captures(store, catalog)


def list_captures_service(
    store: ArtifactStore,
    catalog: Catalog,
    scenario: Optional[str] = None,
    query: Optional[str] = None,
    sort_by: str = "created_at",
    sort_desc: bool = True,
    limit: int = 50,
    offset: int = 0,
    review_status: Optional[str] = None,
) -> Dict[str, Any]:
    """List captures with metadata, filters, pagination, and sync from disk."""
    sync_captures_from_disk(store, catalog)
    all_raw = catalog.list_captures()
    decisions = catalog.capture_review_decisions()
    scenarios = sorted({row["scenario"] for row in all_raw if row["scenario"]})

    captures: List[Dict[str, Any]] = []
    for raw in all_raw:
        cap_id = raw["capture_id"]
        manifest = catalog.get_capture(cap_id)
        if not manifest:
            continue

        decision = decisions.get(cap_id, "unreviewed")
        if review_status and review_status != decision:
            continue

        # Check filters
        if scenario and manifest.scenario != scenario:
            continue
        if query:
            q_lower = query.lower()
            text_corpus = f"{cap_id} {manifest.scenario or ''} {manifest.build or ''} {manifest.project_id}".lower()
            if q_lower not in text_corpus:
                continue

        # Check video and duration
        video_art = catalog.get_artifact(f"{cap_id}_video")
        duration_ms = video_art.duration_ms if video_art else None
        resolution = manifest.resolution
        if not resolution and video_art and video_art.width and video_art.height:
            resolution = (video_art.width, video_art.height)

        # Status check
        video_file = store.get_video_path(cap_id)
        has_video = video_file is not None and video_file.is_file()
        status = "completed" if has_video else "incomplete"

        # Derived artifacts count
        derived_arts = catalog.list_artifacts_for_capture(cap_id)
        derived_count = len([a for a in derived_arts if a.kind != "video" or a.id != f"{cap_id}_video"])

        # Events count
        events = catalog.get_events(cap_id)

        # Find thumbnail: first derived image or contact sheet or None
        thumb_art = next((a for a in derived_arts if a.kind in ("contact_sheet", "image")), None)
        thumbnail_id = thumb_art.id if thumb_art else None

        captures.append({
            "capture_id": cap_id,
            "project_id": manifest.project_id,
            "scenario": manifest.scenario,
            "build": manifest.build,
            "seed": manifest.seed,
            "created_at": manifest.created_at,
            "resolution": resolution,
            "duration_ms": duration_ms,
            "status": status,
            "review_status": decision,
            "events_count": len(events),
            "derived_count": derived_count,
            "thumbnail_artifact_id": thumbnail_id,
            "time_model": manifest.time_model,
        })

    # Sort
    def sort_key(item: Dict[str, Any]) -> Any:
        val = item.get(sort_by)
        if val is None:
            return "" if isinstance(sort_by, str) else 0
        return val

    captures.sort(key=sort_key, reverse=sort_desc)
    total_count = len(captures)
    paginated = captures[offset : offset + limit]

    return {
        "total": total_count,
        "offset": offset,
        "limit": limit,
        "captures": paginated,
        "scenarios": scenarios,
    }


def get_capture_service(
    store: ArtifactStore,
    catalog: Catalog,
    capture_id: str,
) -> Optional[Dict[str, Any]]:
    """Retrieve full capture details: manifest, events, runtime snapshot, artifacts, and time model."""
    manifest = catalog.get_capture(capture_id)
    if not manifest:
        # Try disk load
        manifest = store.load_manifest(capture_id)
        if manifest:
            catalog.register_capture(manifest)
        else:
            return None

    events = catalog.get_events(capture_id)
    if not events:
        events = store.load_events(capture_id)
        if events:
            catalog.register_events(capture_id, events)

    runtime_data = store.load_runtime(capture_id)
    video_path = store.get_video_path(capture_id)
    video_art = catalog.get_artifact(f"{capture_id}_video")

    probe_info = None
    if video_path and video_path.is_file():
        try:
            probe_info = probe_media(video_path)
        except Exception:
            pass

    artifacts = catalog.list_artifacts_for_capture(capture_id)

    # Frame timing index from manifest if available
    frames = getattr(manifest, "frames", [])

    # Runtime snapshot timestamp check
    has_snapshot_timestamp = bool(
        isinstance(runtime_data, dict)
        and (runtime_data.get("timestamp_ms") is not None or runtime_data.get("sim_tick") is not None)
    )

    return {
        "manifest": manifest.model_dump(),
        "video": {
            "available": video_path is not None and video_path.is_file(),
            "artifact_id": f"{capture_id}_video" if video_art else None,
            "probe": probe_info,
        },
        "events": [{**e.model_dump(), "video_seek_ms": event_seek_time(manifest, e)} for e in events],
        "runtime": runtime_data,
        "runtime_snapshot_timestamped": has_snapshot_timestamp,
        "artifacts": [a.model_dump() for a in artifacts],
        "frames_index": frames,
    }


# ---------------------------------------------------------------------------
# Media Derivations with Operation History
# ---------------------------------------------------------------------------

def _record_operation(
    catalog: Catalog, name: str, caller: str, capture_id: str | None,
    inputs: dict[str, Any], parent_op_id: str | None,
) -> str:
    op_id = generate_operation_id(name)
    catalog.record_operation_start(
        op_id=op_id, name=name, caller=caller, capture_id=capture_id, inputs=inputs,
        parent_id=parent_op_id, status="running", stage="resolving_inputs", owner_pid=os.getpid(),
    )
    return op_id


def _finish_operation(
    catalog: Catalog, op_id: str, records: list[Artifact], **outputs: Any,
) -> OperationRecord:
    catalog.record_operation_end(
        op_id, status="succeeded", outputs=outputs, artifact_ids=[artifact.id for artifact in records],
    )
    operation = catalog.get_operation(op_id)
    assert operation is not None
    return operation


def _capture_video(store: ArtifactStore, capture_id: str) -> Path:
    video = store.get_video_path(capture_id)
    if video is None:
        raise FileNotFoundError(f"Video recording not found for capture {capture_id!r}")
    return video


def extract_frame_service(
    store: ArtifactStore,
    catalog: Catalog,
    capture_id: str,
    at_ms: float,
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[Artifact, OperationRecord]:
    """Extract a measured frame and keep the request in operation history."""
    op_id = _record_operation(catalog, "extract_frame", caller, capture_id, {"at_ms": at_ms}, parent_op_id)
    try:
        video = _capture_video(store, capture_id)
        selection = select_frame(build_frame_index(video, store.base_dir / "frame-index"), at_ms)
        catalog.update_operation_stage(op_id, "decoding_frame")
        [(artifact, cached)] = DerivationJob(store, catalog).frames([(capture_id, video, selection)])
        operation = _finish_operation(
            catalog, op_id, [artifact], artifact_id=artifact.id, actual_pts_ms=selection.actual_ms, cached=cached,
        )
        return artifact, operation
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        raise


def crop_service(
    store: ArtifactStore,
    catalog: Catalog,
    frame_ref: str,
    rect: Tuple[int, int, int, int],
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[Artifact, OperationRecord]:
    """Crop an image and retain both the local and original image coordinates."""
    op_id = _record_operation(catalog, "crop_image", caller, None, {"frame_ref": frame_ref, "rect": rect}, parent_op_id)
    try:
        source = catalog.get_artifact(frame_ref)
        path = Path(source.path if source else frame_ref).resolve()
        with Image.open(path) as image:
            effective = calculate_effective_crop(image.size, rect)
        px, py = source.crop_rect[:2] if source and source.crop_rect else (0, 0)
        x, y, width, height = effective
        root_rect = (px + x, py + y, width, height)
        source_id = source.id if source else None
        inputs = [{"artifact_id": source_id, "sha256": compute_file_hash(path)}]
        parameters = {
            "local_rect": list(rect), "requested_rect": list(rect), "effective_rect": list(effective),
            "original_coords_rect": list(root_rect), "parent_artifact_id": source_id,
        }
        if source and source.transform_params and "frame" in source.transform_params:
            parameters["frame"] = source.transform_params["frame"]
        request = Derivation("crop", "image", ".png", source.capture_id if source else None, inputs, parameters)
        artifact = DerivationJob(store, catalog).render(
            request, lambda output: crop_image(path, output, rect), crop_rect=root_rect,
            source_artifact_id=source_id, timestamp_ms=source.timestamp_ms if source else None,
        )
        return artifact, _finish_operation(catalog, op_id, [artifact], artifact_id=artifact.id, width=width, height=height)
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        raise


def extract_clip_service(
    store: ArtifactStore,
    catalog: Catalog,
    capture_id: str,
    from_ms: int,
    to_ms: int,
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[Artifact, OperationRecord]:
    """Extract a short bounded video interval."""
    return _extract_interval(store, catalog, capture_id, from_ms, to_ms, caller, parent_op_id, audio=False)


def extract_audio_service(
    store: ArtifactStore,
    catalog: Catalog,
    capture_id: str,
    from_ms: int,
    to_ms: int,
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[Artifact, OperationRecord]:
    """Extract a bounded audio interval from a capture with a recorded audio stream."""
    return _extract_interval(store, catalog, capture_id, from_ms, to_ms, caller, parent_op_id, audio=True)


def _extract_interval(
    store: ArtifactStore, catalog: Catalog, capture_id: str, from_ms: int, to_ms: int,
    caller: str, parent_op_id: str | None, *, audio: bool,
) -> tuple[Artifact, OperationRecord]:
    kind = "audio" if audio else "video"
    operation = "extract_audio" if audio else "extract_clip"
    if to_ms <= from_ms:
        raise ValueError(f"Invalid {kind} bounds: start must precede end")
    if not audio and to_ms - from_ms > 60000:
        raise ValueError("Clip duration exceeds the 60 second limit")
    parameters = {"from_ms": from_ms, "to_ms": to_ms}
    op_id = _record_operation(catalog, operation, caller, capture_id, parameters, parent_op_id)
    try:
        video = _capture_video(store, capture_id)
        if audio and not probe_media(video)["has_audio"]:
            raise ValueError(f"Capture {capture_id!r} has no audio stream")
        request = Derivation(
            operation, kind, ".wav" if audio else ".mp4", capture_id,
            [{"sha256": compute_file_hash(video), "decoder_version": get_decoder_version()}], parameters,
        )
        renderer = extract_audio if audio else extract_clip
        artifact = DerivationJob(store, catalog).render(
            request, lambda output: renderer(video, output, from_ms, to_ms),
            source_artifact_id=f"{capture_id}_video", timestamp_ms=from_ms,
        )
        return artifact, _finish_operation(
            catalog, op_id, [artifact], artifact_id=artifact.id, duration_ms=artifact.duration_ms,
        )
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        raise


def overview_service(
    store: ArtifactStore,
    catalog: Catalog,
    capture_id: str,
    num_frames: int = 4,
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[List[Artifact], OperationRecord]:
    """Generate a timestamped contact sheet from the shared video index."""
    num_frames = max(1, min(16, num_frames))
    op_id = _record_operation(catalog, "overview", caller, capture_id, {"num_frames": num_frames}, parent_op_id)
    try:
        video = _capture_video(store, capture_id)
        index = build_frame_index(video, store.base_dir / "frame-index")
        step = index.duration_ms / (num_frames + 1)
        times = [step * index_number for index_number in range(1, num_frames + 1)] if step else [0.0]
        selections = [select_frame(index, time_ms) for time_ms in times]
        job = DerivationJob(store, catalog)
        frames = job.frames([(capture_id, video, selection) for selection in selections])
        artifacts = [artifact for artifact, _ in frames]
        items = [(artifact.path, selection.actual_ms) for artifact, selection in zip(artifacts, selections)]
        inputs = [
            {"artifact_id": artifact.id, "sha256": artifact.content_hash, **selection.identity.model_dump(mode="json")}
            for artifact, selection in zip(artifacts, selections)
        ]
        columns = min(4, num_frames)
        request = Derivation(
            "overview", "contact_sheet", ".png", capture_id, inputs, {"num_frames": num_frames, "columns": columns},
        )
        sheet = job.render(
            request, lambda output: create_contact_sheet(items, output, cols=columns),
            source_artifact_id=f"{capture_id}_video",
        )
        result = [sheet, *artifacts]
        return result, _finish_operation(catalog, op_id, result, contact_sheet_id=sheet.id, frames_extracted=len(artifacts))
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        raise


def capture_selection(
    store: ArtifactStore, catalog: Catalog, capture_id: str, **selector: Any,
) -> tuple[CaptureManifest, Path, Alignment, FrameSelection]:
    """Resolve a capture and one selector with the shared timeline."""
    video = _capture_video(store, capture_id)
    manifest = catalog.get_capture(capture_id) or store.load_manifest(capture_id) or CaptureManifest(capture_id=capture_id)
    event_name = selector.get("event_name")
    events = []
    if event_name is not None:
        events = catalog.get_events(capture_id, event_name)
        if not events:
            events = store.load_events(capture_id)
    alignment, selection = resolve_selection(build_frame_index(video, store.base_dir / "frame-index"), manifest, events, **selector)
    return manifest, video, alignment, selection


def comparison_caveats(before: CaptureManifest, after: CaptureManifest) -> list[dict[str, str]]:
    caveats = []
    for field, code, severity in (
        ("scenario", "scenario_mismatch", "warning"), ("build", "build_difference", "info"),
        ("resolution", "resolution_mismatch", "warning"), ("seed", "seed_difference", "info"),
    ):
        left, right = getattr(before, field), getattr(after, field)
        if left != right:
            caveats.append({"type": code, "severity": severity, "message": f"Different {field}: {left!r} vs {right!r}"})
    return caveats


def compare_captures_service(
    store: ArtifactStore,
    catalog: Catalog,
    before_capture_id: str,
    after_capture_id: str,
    event_name: Optional[str] = None,
    event_occurrence: int = 0,
    at_ms: Optional[int] = None,
    sim_tick: Optional[int] = None,
    generate_clip: bool = True,
    generate_diff: bool = True,
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
    *,
    before_occurrence: int | None = None,
    after_occurrence: int | None = None,
    before_ms: int | None = None,
    after_ms: int | None = None,
    clip_duration_ms: int = 3000,
) -> Tuple[List[Artifact], Dict[str, Any], OperationRecord]:
    """Compare independently resolved anchors and preserve their provenance."""
    op_inputs = {
        "before_capture_id": before_capture_id, "after_capture_id": after_capture_id, "event_name": event_name,
        "event_occurrence": event_occurrence, "at_ms": at_ms, "sim_tick": sim_tick,
        "before_occurrence": before_occurrence, "after_occurrence": after_occurrence,
        "before_ms": before_ms, "after_ms": after_ms, "generate_clip": generate_clip, "generate_diff": generate_diff,
    }
    op_id = _record_operation(catalog, "compare_captures", caller, after_capture_id, op_inputs, parent_op_id)
    try:
        if event_name is None and (before_occurrence is not None or after_occurrence is not None):
            raise SelectionError("occurrence_without_event", "Separate occurrences require an event name.")
        before, before_video, before_alignment, before_frame = capture_selection(
            store, catalog, before_capture_id, at_ms=before_ms if before_ms is not None else at_ms,
            event_name=event_name, occurrence=before_occurrence if before_occurrence is not None else event_occurrence,
            sim_tick=sim_tick,
        )
        after, after_video, after_alignment, after_frame = capture_selection(
            store, catalog, after_capture_id, at_ms=after_ms if after_ms is not None else at_ms,
            event_name=event_name, occurrence=after_occurrence if after_occurrence is not None else event_occurrence,
            sim_tick=sim_tick,
        )
        caveats = comparison_caveats(before, after)
        job = DerivationJob(store, catalog)
        catalog.update_operation_stage(op_id, "decoding_aligned_frames")
        [(before_art, _), (after_art, _)] = job.frames([
            (before_capture_id, before_video, before_frame), (after_capture_id, after_video, after_frame),
        ])
        ts_before, ts_after = before_frame.actual_ms, after_frame.actual_ms
        source_ids = f"{before_capture_id}:{after_capture_id}"
        inputs = [
            {"artifact_id": artifact.id, "sha256": artifact.content_hash, "frame": selection.identity.model_dump(mode="json")}
            for artifact, selection in ((before_art, before_frame), (after_art, after_frame))
        ]
        alignment = {"before": before_alignment.model_dump(), "after": after_alignment.model_dump()}
        before_basis, after_basis = before_alignment.basis, after_alignment.basis
        basis = before_basis if before_basis == after_basis else "mixed"
        parameters = {
            "comparison": "side_by_side", "alignment": basis, "alignment_details": alignment,
            "before_timestamp_ms": ts_before, "after_timestamp_ms": ts_after,
        }
        artifacts = [job.render(
            Derivation("cmp_sbs", "image", ".png", after_capture_id, inputs, parameters),
            lambda output: create_side_by_side_image(
                before_art.path, after_art.path, output,
                label_before=f"BEFORE ({before_capture_id} @ {ts_before:g} ms)",
                label_after=f"AFTER ({after_capture_id} @ {ts_after:g} ms)",
            ),
            timestamp_ms=round(ts_after), source_artifact_id=source_ids,
        )]

        if generate_diff:
            diff_parameters = {
                **parameters, "comparison": "pixel_diff",
                "metrics_basis": "Pixel differences describe visual change between the selected frames.",
            }
            artifacts.append(job.render(
                Derivation("cmp_diff", "diff", ".png", after_capture_id, inputs, diff_parameters),
                lambda output: create_diff_image(before_art.path, after_art.path, output),
                timestamp_ms=round(ts_after), source_artifact_id=source_ids,
            ))

        if generate_clip:
            lead_in = min(500, ts_before, ts_after)
            clip_parameters = {
                **parameters, "comparison": "synchronized_clip", "duration_ms": clip_duration_ms,
                "start_before_ms": ts_before - lead_in, "start_after_ms": ts_after - lead_in,
            }
            try:
                artifacts.append(job.render(
                    Derivation("cmp_clip", "video", ".mp4", after_capture_id, inputs, clip_parameters),
                    lambda output: create_side_by_side_video(
                        before_video, after_video, output, start_before_ms=clip_parameters["start_before_ms"],
                        start_after_ms=clip_parameters["start_after_ms"], duration_ms=clip_duration_ms,
                    ),
                    timestamp_ms=round(ts_after), source_artifact_id=source_ids,
                ))
            except (RuntimeError, TimeoutError) as exc:
                caveats.append({"type": "clip_generation_omitted", "severity": "info", "message": str(exc)})

        metadata = {
            "alignment_basis": basis, "alignment": alignment,
            "before_capture_id": before_capture_id, "after_capture_id": after_capture_id,
            "before_timestamp_ms": ts_before, "after_timestamp_ms": ts_after,
            "before_frame": before_frame.model_dump(), "after_frame": after_frame.model_dump(),
            "before_frame_artifact_id": before_art.id, "after_frame_artifact_id": after_art.id, "caveats": caveats,
        }
        return artifacts, metadata, _finish_operation(
            catalog, op_id, [*artifacts, before_art, after_art], metadata=metadata, artifacts=[a.id for a in artifacts],
        )
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        raise


# ---------------------------------------------------------------------------
# Runtime & Source Inspection Service
# ---------------------------------------------------------------------------

def inspect_service(
    root: Path,
    config: ProjectConfig,
    store: ArtifactStore,
    capture_id: Optional[str] = None,
    object_name: Optional[str] = None,
    scope: str = "recorded",
    caller: str = "cli",
    parent_op_id: Optional[str] = None,
) -> Tuple[Dict[str, Any], OperationRecord]:
    """Inspect recorded bundle runtime, live runtime, or static source declarations."""
    op_id = generate_operation_id("inspect")
    catalog_path = Path(config.artifact_dir)
    if not catalog_path.is_absolute():
        catalog_path = root / catalog_path
    catalog = Catalog(catalog_path / "catalog.db")

    catalog.record_operation_start(
        op_id=op_id,
        name="inspect",
        caller=caller,
        capture_id=capture_id,
        inputs={"object_name": object_name, "scope": scope, "capture_id": capture_id},
        parent_id=parent_op_id,
        status="running",
        stage="querying_scope",
        owner_pid=os.getpid(),
    )

    adapter = AdapterClient(config, project_dir=root)

    try:
        if scope == "source":
            if not adapter.has_adapter:
                err = "No adapter configured to inspect source declarations."
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise RuntimeError(err)
            adapter_res = adapter.inspect(object_name, parameters={"scope": "source"})
            if not adapter_res.supported:
                err = f"Object inspection is unsupported by adapter for object '{object_name}'"
                catalog.record_operation_end(op_id, status="failed", error=err)
                return {"supported": False, "state_scope": "source_declaration", "error": err}, catalog.get_operation(op_id)  # type: ignore
            if not adapter_res.ok:
                err = adapter_res.error or f"Failed inspecting object '{object_name}'"
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise RuntimeError(err)

            res = {
                "object": object_name,
                "state_scope": "source_declaration",
                "details": adapter_res.data,
            }
            catalog.record_operation_end(op_id, status="succeeded", outputs=res)
            return res, catalog.get_operation(op_id)  # type: ignore

        elif scope == "live":
            if not adapter.has_adapter:
                err = "No adapter configured to inspect live runtime."
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise RuntimeError(err)
            adapter_res = adapter.inspect(object_name, parameters={"scope": "live"})
            if not adapter_res.supported:
                err = f"Object inspection is unsupported for live runtime by adapter for object '{object_name}'"
                catalog.record_operation_end(op_id, status="failed", error=err)
                return {"supported": False, "state_scope": "actual_live_runtime", "error": err}, catalog.get_operation(op_id)  # type: ignore
            if not adapter_res.ok:
                err = adapter_res.error or f"Failed inspecting live runtime for '{object_name}'"
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise RuntimeError(err)

            res = {
                "object": object_name,
                "state_scope": "actual_live_runtime",
                "details": adapter_res.data,
            }
            catalog.record_operation_end(op_id, status="succeeded", outputs=res)
            return res, catalog.get_operation(op_id)  # type: ignore

        elif scope == "recorded":
            if not capture_id:
                err = "Capture ID is required for recorded runtime inspection."
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise ValueError(err)

            runtime_data = store.load_runtime(capture_id)
            if not runtime_data:
                err = f"No runtime data found for capture '{capture_id}'."
                catalog.record_operation_end(op_id, status="failed", error=err)
                raise FileNotFoundError(err)

            if object_name:
                objects = runtime_data.get("objects", {})
                if object_name not in objects:
                    err = f"Object '{object_name}' was not recorded in capture '{capture_id}'. Historical inspection does not silently query live or source state."
                    catalog.record_operation_end(op_id, status="failed", error=err)
                    return {"object": object_name, "state_scope": "recorded_runtime", "recorded": False, "error": err}, catalog.get_operation(op_id)  # type: ignore
                obj_info = objects[object_name]
            else:
                obj_info = runtime_data

            res = {
                "object": object_name,
                "state_scope": "recorded_runtime",
                "details": obj_info,
            }
            catalog.record_operation_end(op_id, status="succeeded", outputs=res)
            return res, catalog.get_operation(op_id)  # type: ignore
        else:
            err = f"Unknown inspection scope '{scope}'. Supported scopes: recorded, live, source."
            catalog.record_operation_end(op_id, status="failed", error=err)
            raise ValueError(err)
    except Exception as e:
        catalog.record_operation_end(op_id, status="failed", error=str(e))
        raise
