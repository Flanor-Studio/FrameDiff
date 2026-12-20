"""Map gameplay selectors to the measured video timeline."""

from __future__ import annotations

import math
from typing import Any

from framediff.contracts import Alignment, CaptureManifest, FrameSelection, GameplayEvent, SelectionError
from framediff.media import FrameIndex, select_frame


def resolve_selection(
    index: FrameIndex,
    manifest: CaptureManifest,
    events: list[GameplayEvent],
    *,
    at_ms: float | None = None,
    event_name: str | None = None,
    occurrence: int = 0,
    sim_tick: int | None = None,
) -> tuple[Alignment, FrameSelection]:
    """Resolve a selector for one capture. Event occurrence follows source order."""
    capture_id = manifest.capture_id
    if sum(value is not None for value in (at_ms, event_name, sim_tick)) > 1:
        raise SelectionError("conflicting_selectors", "Choose one alignment selector", capture_id=capture_id)
    if event_name is None and sim_tick is None:
        timestamp = at_ms if at_ms is not None else 0
        return Alignment(basis="manual_timestamp", requested_ms=timestamp), select_frame(index, timestamp)

    event = None
    sync = manifest.time_sync
    details = {"capture_id": capture_id}
    if event_name is not None:
        matches = [record for record in events if record.event == event_name]
        details.update(event=event_name, occurrence=occurrence)
        if type(occurrence) is not int or not 0 <= occurrence < len(matches):
            raise SelectionError(
                "event_occurrence_missing",
                f"Event {event_name!r} occurrence {occurrence} is unavailable in {capture_id!r}",
                available_occurrences=len(matches),
                **details,
            )
        event = matches[occurrence]
        if sync.event_clock == "video_relative":
            timestamp = event.timestamp_ms + sync.event_offset_ms
            return Alignment(
                basis="video_relative_event",
                requested_ms=timestamp,
                event=event_name,
                occurrence=occurrence,
                sim_tick=event.sim_tick,
                uncertainty_ms=sync.precision_ms,
            ), select_frame(index, timestamp)

    if sim_tick is not None:
        details["sim_tick"] = sim_tick
        sample = next((row for row in manifest.frames if type(row.get("sim_tick")) is int and row["sim_tick"] == sim_tick), None)
        if sample is None:
            raise SelectionError("sim_tick_missing", f"Simulation tick {sim_tick} is unavailable in {capture_id!r}", **details)
    else:
        assert event is not None
        sample = _event_sample(manifest.frames, event, frame_count=index.frame_count)
        if sample is None:
            raise SelectionError(
                "event_clock_unmapped",
                f"Event {event_name!r} has no usable video clock mapping in {capture_id!r}. Use a manual timestamp.",
                **details,
            )

    ordinal = sample.get("frame_index")
    timestamp = sample.get("encoded_pts_ms")
    if isinstance(ordinal, int) and not isinstance(ordinal, bool) and 0 <= ordinal < index.frame_count:
        actual_ms = index.relative_ms_for_ordinal(ordinal)
        if not _number(timestamp):
            timestamp = actual_ms
        if math.isclose(timestamp, actual_ms, rel_tol=0, abs_tol=0.5):
            frame = FrameSelection(identity=index.frames[ordinal], requested_ms=timestamp, actual_ms=actual_ms)
        else:
            frame = select_frame(index, timestamp)
    elif _number(timestamp):
        frame = select_frame(index, timestamp)
    else:
        raise SelectionError("invalid_frame_map", f"Mapped sample has no video time in {capture_id!r}", **details)

    sample_sim_ms = sample.get("sim_time_ms")
    delta = None
    if event is not None and event.sim_time_ms is not None and _number(sample_sim_ms):
        delta = sample_sim_ms - event.sim_time_ms
    return Alignment(
        basis="simulation_frame_map",
        requested_ms=frame.requested_ms,
        event=event_name,
        occurrence=occurrence if event is not None else None,
        sim_tick=sim_tick if event is None else event.sim_tick,
        sampling_delta_ms=delta,
        uncertainty_ms=sync.precision_ms,
    ), frame


def _number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _event_sample(samples: list[dict[str, Any]], event: GameplayEvent, *, frame_count=None) -> dict[str, Any] | None:
    for field, requested in (("sim_tick", event.sim_tick), ("sim_time_ms", event.sim_time_ms)):
        if requested is None:
            continue
        candidates = [
            row for row in samples
            if _number(row.get(field)) and row[field] >= requested
            and (_number(row.get("encoded_pts_ms")) or (
                type(row.get("frame_index")) is int and row["frame_index"] >= 0
                and (frame_count is None or row["frame_index"] < frame_count)
            ))
        ]
        if candidates:
            return min(candidates, key=lambda row: row[field])
    return None



def event_seek_time(manifest: CaptureManifest, event: GameplayEvent) -> float | None:
    """Return the video position suitable for approximate playback seeking."""
    sync = manifest.time_sync
    if sync.event_clock == "video_relative":
        return event.timestamp_ms + sync.event_offset_ms
    sample = _event_sample(manifest.frames, event)
    timestamp = sample.get("encoded_pts_ms") if sample else None
    return timestamp if _number(timestamp) else None
