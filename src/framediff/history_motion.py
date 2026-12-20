"""Measure the first visible departure from a run's reference frame and its return."""

from bisect import bisect_left
import math
import json
import subprocess
from statistics import median
from urllib.parse import urlencode

from .alignment import resolve_selection
from .history_media import frame_hashes, passthrough_flags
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
        alignment, frame = resolve_selection(index, manifest, events, event_name=event, occurrence=occurrence)
        result = alignment.model_dump(exclude_none=True)
        result["frame"] = frame.model_dump()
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


def change_path(source, timeline, baseline, region):
    """Sample the centroid of visible RGB changes relative to the pre-event frame."""
    x, y, width, height = region
    frames = [f for f in timeline if f["ordinal"] >= baseline["ordinal"]]
    step = max(1, math.ceil(len(frames) / 120))
    sample = frames[::step]
    filters = (f"trim=start_frame={baseline['ordinal']}:end_frame={frames[-1]['ordinal']+1},"
               f"select=not(mod(n\\,{step})),format=rgb24,crop={width}:{height}:{x}:{y}:exact=1,"
               "scale=32:32:flags=area,format=rgb24")
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(source), "-map", "0:v:0", "-an",
                          "-vf", filters, *passthrough_flags(), "-f", "rawvideo", "-"],
                         capture_output=True, check=True, timeout=120).stdout
    stride = 32 * 32 * 3
    if len(raw) != len(sample) * stride:
        raise ValueError("Motion samples differ from the indexed timeline")
    points = []
    for index, frame in enumerate(sample[1:], 1):
        start = index * stride
        total = sx = sy = 0
        for pixel in range(32 * 32):
            offset = pixel * 3
            weight = max(abs(raw[start+i] - raw[i]) for i in range(offset, offset+3))
            if weight > 8:
                total += weight
                sx += weight * (pixel % 32 + 0.5)
                sy += weight * (pixel // 32 + 0.5)
        if total:
            points.append(dict(aligned_ms=frame["aligned_ms"], ordinal=frame["ordinal"],
                               x=round(x + width * sx / (32 * total), 2),
                               y=round(y + height * sy / (32 * total), 2)))
    return points


def _measure(history, project_id, obs, region, event, occurrence, manual, label, max_gap_ms):
    media = obs["media"]
    original = history.media.path(media["sha256"])
    index = build_frame_index(original, history.media.cache)
    record = obs["frame"]["identity"]
    if (index.video_sha256 != media["sha256"] or index.time_base != tuple(record["time_base"]) or
            not 0 <= record["ordinal"] <= obs["last_frame"] < index.frame_count or
            index.frames[record["ordinal"]].pts != record["pts"]):
        raise ValueError("Original media no longer matches the recorded frame timeline")
    manifest = history.catalog.get_capture(obs["capture"]) if obs.get("capture") else None
    if obs.get("capture") and manifest is None and event:
        raise ValueError("The published capture's event timeline is unavailable")
    anchor = _anchor(history, obs, index, manifest, event, occurrence, manual, label)
    times = [index.relative_ms_for_ordinal(i) for i in range(index.frame_count)]
    at = anchor["requested_ms"]
    anchor_frame = bisect_left(times, at)
    if anchor["basis"] == "simulation_frame_map":
        anchor_frame = anchor["frame"]["identity"]["ordinal"]
        at = times[anchor_frame]
    start = max(0, anchor_frame - 1)
    last = obs["last_frame"]
    samples = _frame_samples(manifest, times)
    simulation_anchor = anchor.get("event_sim_time_ms")
    if simulation_anchor is not None and anchor["basis"] == "simulation_frame_map":
        while start > 0:
            sample_time = samples.get(start, {}).get("sim_time_ms")
            if not isinstance(sample_time, (float, int)) or sample_time < simulation_anchor:
                break
            start -= 1
    start = min(record["ordinal"], start)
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
    if last < index.frame_count - 1 and limit is not None and tail > limit + 1e-6:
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
    pacing = sorted(b["video_ms"] - a["video_ms"] for a, b in zip(timeline, timeline[1:]))
    recorded_pacing = None
    if pacing and pacing[0] > 0:
        recorded_pacing = dict(samples=len(pacing), mean_ms=sum(pacing) / len(pacing),
                               p95_ms=pacing[math.ceil(0.95 * len(pacing)) - 1])
    params = urlencode(dict(project=project_id))
    return dict(observation=obs["id"], revision=obs["revision"], run=obs["run"], capture=obs.get("capture"),
                address=permalink(project_id, obs["revision"], obs["subject"], obs["id"]),
                media_url=f"/api/v1/history/observations/{obs['id']}/media?{params}",
                region=region, anchor=anchor, anchor_ms=at, timing_domain=domain, frames=timeline, recorded_pacing=recorded_pacing,
                source_time_model=manifest.time_model if manifest else None,
                marked_interval_ms=[obs["at_ms"], obs.get("end_ms")], baseline_ordinal=baseline["ordinal"] if baseline else None,
                sampling_gaps=gaps, max_gap_ms=limit, onset_ms=onset, recovery_ms=recovery,
                onset_range_ms=onset_range, recovery_range_ms=recovery_range,
                duration_ms=round(recovery - onset, 6) if recovery is not None else None)


def compare_motion(history, before_id, after_id, *, event=None, occurrence=0, before_occurrence=None, before_anchor_ms=None,
                   after_anchor_ms=None, manual_label=None, max_gap_ms=None, region=None, trajectory=False):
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
        if not event or occurrence < 0 or (before_occurrence is not None and before_occurrence < 0):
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
        result[key] = _measure(history, project_id, obs, native_region, event,
                               before_occurrence if key == "before" and before_occurrence is not None else occurrence,
                               stamp, manual_label, max_gap_ms)
        if trajectory and result[key]["baseline_ordinal"] is not None:
            side = result[key]
            baseline = next(f for f in side["frames"] if f["ordinal"] == side["baseline_ordinal"])
            bounds = native_region or (0, 0, obs["media"]["width"], obs["media"]["height"])
            side["change_centroids"] = change_path(history.media.verified_path(obs["media"]["sha256"]),
                                                    side["frames"], baseline, bounds)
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


def first_slowdown(history, subject, base, head, event, threshold_ms, variant=None, occurrence=0):
    """Follow the selected map ancestry, comparing each sampled interval to a fixed baseline."""
    from .history_compare import compare_revisions
    from .history_reader import HistoryClient, revision_context

    if not math.isfinite(threshold_ms) or threshold_ms <= 0 or occurrence < 0:
        raise ValueError("Supply a positive finite delay and a nonnegative event occurrence")
    with HistoryClient.from_history(history)._read(head) as (conn, (_, tip, revisions, _)):
        origin = revision_context(history, conn, base)[1]
        path = []
        rev = tip
        while rev != origin:
            if rev not in revisions:
                raise ValueError("Baseline must be on the selected map ancestry")
            path.append(rev)
            rev = revisions[rev]["map_parent"]
        pair = compare_revisions(history, subject, tip, base=origin, variant=variant,
                                 _conn=conn, _revisions=revisions)
        baseline = pair["base"]["exact"]
        if not baseline or not baseline.get("end_ms"):
            raise ValueError("Baseline requires an exact marked interval")
        sid = pair["subject"]
        samples = []
        for rev in reversed(path):
            row = conn.execute("""SELECT o.id FROM vh_observations o LEFT JOIN vh_assignments a
                ON a.project=o.project AND a.rev=o.rev AND a.observation=o.id
                WHERE o.project=? AND o.rev=? AND coalesce(a.subject,o.subject)=? AND o.variant=?
                AND json_extract(o.data,'$.end_ms') IS NOT NULL
                AND json_extract(o.data,'$.region') IS json_extract(?, '$')
                AND (json_extract(o.data,'$.event') IS NULL OR json_extract(o.data,'$.event')=?)
                AND (json_extract(o.data,'$.occurrence') IS NULL OR json_extract(o.data,'$.occurrence')=?)
                ORDER BY json_extract(o.data,'$.event') IS NULL,
                         json_extract(o.data,'$.occurrence') IS NULL, o.rowid DESC LIMIT 1""",
                (history.project, rev, sid, baseline["variant_key"], json.dumps(baseline.get("region")),
                 event, occurrence)).fetchone()
            samples.append((rev, row and row[0]))
    result = dict(subject=sid, status="no_slowdown_observed", threshold_ms=threshold_ms,
                  variant=baseline["variant"], baseline=origin, checked=0, gaps=[])
    last = origin
    for rev, obs in samples:
        if not obs:
            result["gaps"].append(dict(revision=rev, reason="missing_interval"))
            continue
        try:
            motion = compare_motion(history, baseline["id"], obs, event=event, occurrence=occurrence)
        except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
            result["gaps"].append(dict(revision=rev, reason=str(exc)))
            continue
        if motion["status"] != "observed":
            result["gaps"].append(dict(revision=rev, reason=motion["reason"]))
            continue
        result["checked"] += 1
        if motion["onset_delta_ms"] >= threshold_ms:
            return dict(result, status="slower", last_known_good=last, first_observed=rev,
                        onset_delta_ms=motion["onset_delta_ms"], timing_domain=motion["after"]["timing_domain"],
                        address=motion["after"]["address"], media=motion["after"]["media_url"])
        last = rev
    if result["gaps"] or not result["checked"]:
        result["status"] = "incomplete"
    return result
