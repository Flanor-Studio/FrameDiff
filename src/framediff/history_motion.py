"""Measure the first visible departure from a run's reference frame and its return."""

from bisect import bisect_left
import math
from statistics import median
from urllib.parse import urlencode

from .alignment import resolve_selection
from .history_media import frame_hashes
from .history_query import permalink
from .media import build_frame_index


def _region(obs, override):
    region = override if override is not None else obs.get("region")
    if region is None:
        return None
    if (not isinstance(region, (tuple, list)) or len(region) != 4 or
            any(type(n) is not int for n in region)):
        raise ValueError("A native region requires four integers (x, y, width, height)")
    x, y, w, h = region
    if min(x, y) < 0 or min(w, h) < 1 or x + w > obs["media"]["width"] or y + h > obs["media"]["height"]:
        raise ValueError("Motion region extends outside the original viewport")
    return list(region)


def _anchor(history, obs, index, manifest, event, occurrence, manual, label):
    if manual is not None:
        if not math.isfinite(manual) or not 0 <= manual <= index.duration_ms:
            raise ValueError("Manual anchor falls outside the measured timeline")
        return dict(basis="manual", label=label, requested_ms=manual)
    if manifest:
        events = history.catalog.get_events(obs["capture"], event)
        alignment, _ = resolve_selection(index, manifest, events, event_name=event, occurrence=occurrence)
        result = alignment.model_dump(exclude_none=True)
        result["event_sim_time_ms"] = events[occurrence].sim_time_ms
        return result
    raise ValueError("This file observation has no recorded event clock. Supply two labeled manual anchors.")


def _frame_samples(manifest, times):
    """Match simulation telemetry only to measured presentation positions."""
    samples = {}
    for sample in manifest.frames if manifest else ():
        i = sample.get("frame_index")
        pts = sample.get("encoded_pts_ms")
        if type(i) is not int and type(pts) in (int, float) and math.isfinite(pts):
            i = bisect_left(times, pts - 0.5)
        if type(i) is not int or not 0 <= i < len(times):
            continue
        if pts is not None and (type(pts) not in (int, float) or not math.isclose(pts, times[i], rel_tol=0, abs_tol=0.5)):
            continue
        samples[i] = sample
    return samples


def _measure(history, project_id, obs, region, event, occurrence, manual, label, max_gap_ms):
    media = obs["media"]
    original = history.media.path(media["sha256"])
    index = build_frame_index(original, history.media.cache)
    record = obs["frame"]["identity"]
    if (index.video_sha256 != media["sha256"] or index.time_base != tuple(record["time_base"]) or
            index.frames[record["ordinal"]].pts != record["pts"]):
        raise ValueError("Original media no longer matches the recorded frame timeline")
    manifest = history.catalog.get_capture(obs["capture"]) if obs.get("capture") else None
    if obs.get("capture") and manifest is None and event:
        raise ValueError("The published capture's event timeline is unavailable")
    anchor = _anchor(history, obs, index, manifest, event, occurrence, manual, label)
    times = [index.relative_ms_for_ordinal(i) for i in range(index.frame_count)]
    at = anchor["requested_ms"]
    anchor_frame = bisect_left(times, at)
    start = min(record["ordinal"], max(0, anchor_frame - 1))
    last = obs["last_frame"]
    samples = _frame_samples(manifest, times)
    simulation_anchor = anchor.get("event_sim_time_ms")
    simulation_times = [samples.get(i, {}).get("sim_time_ms") for i in range(start, last + 1)]
    mapped = anchor["basis"] == "simulation_frame_map"
    sim_clock = (mapped and simulation_anchor is not None and
                 all(type(t) in (int, float) and math.isfinite(t) for t in simulation_times) and
                 all(a <= b for a, b in zip(simulation_times, simulation_times[1:])))
    domain = "recorded_video"
    if mapped:
        domain = "simulation" if sim_clock else "encoded_frame_map"
    timeline = []
    hashes = frame_hashes(original, start, last, region)
    for i, pixel_hash in enumerate(hashes, start=start):
        sample = samples.get(i, {})
        elapsed = sample["sim_time_ms"] - simulation_anchor if sim_clock else times[i] - at
        timeline.append(dict(ordinal=i, video_ms=times[i], aligned_ms=round(elapsed, 6),
                             sim_time_ms=sample.get("sim_time_ms"), sim_tick=sample.get("sim_tick"),
                             pixel_hash=pixel_hash))
    intervals = [b - a for a, b in zip(times, times[1:]) if b > a]
    limit = max_gap_ms if max_gap_ms is not None else (1.5 * median(intervals) if intervals else None)
    gaps = []
    for a, b in zip(timeline, timeline[1:]):
        elapsed = b["video_ms"] - a["video_ms"]
        missing_ticks = None
        if type(a["sim_tick"]) is int and type(b["sim_tick"]) is int:
            missing_ticks = max(0, b["sim_tick"] - a["sim_tick"] - 1)
        if (limit is not None and elapsed > limit + 1e-6) or missing_ticks:
            gaps.append(dict(from_ms=a["video_ms"], to_ms=b["video_ms"], duration_ms=elapsed,
                             missing_sim_ticks=missing_ticks))
    tail = obs["end_ms"] - timeline[-1]["video_ms"]
    if limit is not None and tail > limit + 1e-6:
        gaps.append(dict(from_ms=timeline[-1]["video_ms"], to_ms=obs["end_ms"], duration_ms=tail,
                         missing_sim_ticks=None))
    before = [f for f in timeline if f["aligned_ms"] < 0]
    baseline = before[-1] if before else None
    onset = recovery = None
    onset_range = recovery_range = None
    previous = baseline
    for frame in timeline:
        if baseline is None or frame["ordinal"] <= baseline["ordinal"] or frame["aligned_ms"] < 0:
            continue
        same = frame["pixel_hash"] == baseline["pixel_hash"]
        if frame["ordinal"] < record["ordinal"]:
            previous = frame
            continue
        if onset is None and not same and previous["pixel_hash"] == baseline["pixel_hash"]:
            onset = frame["aligned_ms"]
            onset_range = [previous["aligned_ms"], onset]
        elif onset is not None and same:
            recovery = frame["aligned_ms"]
            recovery_range = [previous["aligned_ms"], recovery]
            break
        previous = frame
    params = urlencode(dict(project=project_id))
    return dict(observation=obs["id"], revision=obs["revision"], run=obs["run"], capture=obs.get("capture"),
                address=permalink(project_id, obs["revision"], obs["subject"], obs["id"]),
                media_url=f"/api/v1/history/observations/{obs['id']}/media?{params}",
                region=region, anchor=anchor, anchor_ms=at, timing_domain=domain, frames=timeline,
                source_time_model=manifest.time_model if manifest else None,
                marked_interval_ms=[obs["at_ms"], obs.get("end_ms")], baseline_ordinal=baseline["ordinal"] if baseline else None,
                sampling_gaps=gaps, max_gap_ms=limit, onset_ms=onset, recovery_ms=recovery,
                onset_range_ms=onset_range, recovery_range_ms=recovery_range,
                duration_ms=round(recovery - onset, 6) if recovery is not None else None)


def compare_motion(history, before_id, after_id, *, event=None, occurrence=0, before_anchor_ms=None,
                   after_anchor_ms=None, manual_label=None, max_gap_ms=None, region=None):
    """Compare observed motion in native pixels. Frame times and bounds use each run's own anchor."""
    before, after = history.observation(before_id), history.observation(after_id)
    manual = before_anchor_ms is not None or after_anchor_ms is not None
    if manual:
        if event or before_anchor_ms is None or after_anchor_ms is None or not (manual_label or "").strip():
            raise ValueError("Manual alignment requires two timestamps and an explicit label")
    else:
        if manual_label:
            raise ValueError("A manual label requires two anchor timestamps")
        if event is None and before.get("event") == after.get("event"):
            event = before.get("event")
        if not event or occurrence < 0:
            raise ValueError("Choose the same named event and a nonnegative occurrence for both runs")
    if max_gap_ms is not None and (not math.isfinite(max_gap_ms) or max_gap_ms <= 0):
        raise ValueError("Maximum sampling gap must be positive and finite")
    if any(not o["media"]["mime"].startswith("video/") or o.get("end_ms") is None for o in (before, after)):
        raise ValueError("Motion comparison requires two marked video intervals")
    regions = [_region(o, region) for o in (before, after)]
    result = dict(schema_version=1, alignment_method="manual" if manual else "event", event=event,
                  occurrence=None if manual else occurrence, manual_label=manual_label,
                  before=None, after=None, onset_delta_ms=None, display_latency_ms=None)
    if (before["variant_key"] != after["variant_key"] or regions[0] != regions[1] or
            (before["media"]["width"], before["media"]["height"]) != (after["media"]["width"], after["media"]["height"])):
        return dict(result, status="incompatible", reason="The native viewports, variants or regions differ.")
    with history.catalog._get_connection() as conn:
        project_id = conn.execute("SELECT id FROM vh_projects WHERE project=?", (history.project,)).fetchone()[0]
    for key, obs, native_region, stamp in zip(("before", "after"), (before, after), regions,
                                               (before_anchor_ms, after_anchor_ms)):
        result[key] = _measure(history, project_id, obs, native_region, event, occurrence, stamp, manual_label, max_gap_ms)
    sides = (result["before"], result["after"])
    if any(s["timing_domain"] == "encoded_frame_map" for s in sides):
        return dict(result, status="insufficient_evidence",
                    reason="The sampled export lacks the simulation times needed to measure input-to-effect timing.")
    if any(s["sampling_gaps"] for s in sides):
        return dict(result, status="insufficient_evidence", reason="Sampling gaps can conceal motion between the recorded frames.")
    if any(s["baseline_ordinal"] is None for s in sides):
        return dict(result, status="insufficient_evidence", reason="A pre-anchor reference frame is missing from one or both runs.")
    if any(s["onset_ms"] is None for s in sides):
        return dict(result, status="insufficient_evidence", reason="A visible onset was not observed on both timelines.")
    if sides[0]["timing_domain"] != sides[1]["timing_domain"]:
        return dict(result, status="incompatible", reason="The measured onset intervals use different clocks.")
    result.update(status="observed", onset_delta_ms=round(sides[1]["onset_ms"] - sides[0]["onset_ms"], 6))
    return result
