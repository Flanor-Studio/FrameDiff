"""Render bounded evidence while preserving its address and original timeline."""

import errno
import json
import logging
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlencode

from PIL import Image, ImageDraw, ImageOps

from .history import ancestors
from .history_media import _measured_digest, digest, packed, passthrough_flags, variant_key
from .history_pixels import compare_pixels
from .history_query import permalink
from .history_reader import (
    HistoryQueryError, compact_observation, effective_rows, find_subject, normalize_variant, revision_context,
)
from .history_review import BranchView, observation_review
from .media import build_frame_index, compute_file_hash, get_decoder_version, probe_media


FORMATS = ("metadata", "preview", "region", "pair", "sheet", "clip", "review")
MAX_BYTES = 4_000_000
MAX_SIZE = 1600
MAX_CLIP_MS = 4_000
MAX_SHEET = 12


def _bounds(max_bytes, max_size, items):
    for name, value, upper in (("max_bytes", max_bytes, MAX_BYTES), ("max_size", max_size, MAX_SIZE),
                               ("items", items, MAX_SHEET)):
        if type(value) is not int or not 1 <= value <= upper:
            raise HistoryQueryError("limit_exceeded", f"{name} must be an integer between 1 and {upper}")


def _observations(history, subject, rev, variant, branch, against, pinned, event, *, check=False):
    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        pid, revision, revisions, ref = revision_context(history, conn, rev)
        declaration = find_subject(conn, history.project, revision, subject)
        sid = declaration["id"]
        lineage = ancestors(revisions, [revision])
        hits = effective_rows(conn, history.project, revision, sid, lineage, variant, limit=1, event=event)
        row = next(hits, None)
        candidate = json.loads(row[0]) if row else None
        if pinned:
            row = conn.execute("""SELECT o.data FROM vh_observations o LEFT JOIN vh_assignments a
                ON a.project=o.project AND a.rev=? AND a.observation=o.id
                WHERE o.project=? AND o.id=? AND coalesce(a.subject,o.subject)=?""",
                (revision, history.project, pinned, sid)).fetchone()
            if not row:
                raise HistoryQueryError("observation_not_found", "Observation does not belong to this subject")
            candidate = json.loads(row[0])
            if candidate["revision"] not in lineage or (variant is not None and candidate["variant_key"] != variant_key(variant)):
                raise HistoryQueryError("observation_mismatch", "Observation is outside the selected history or variant")
            if event and candidate.get("event") != event:
                raise HistoryQueryError("observation_mismatch", "Observation has a different event")
        same_variant = candidate is not None
        selected = candidate is not None and candidate["revision"] == revision
        if candidate is None and variant is not None:
            other = next(effective_rows(conn, history.project, revision, sid, lineage, limit=1, event=event), None)
            candidate = json.loads(other[0]) if other else None
        result = dict(schema_version=1, project_id=pid, revision=revision, subject=sid, approved_reference=None,
                      requested_variant=variant, requested_build=revisions[revision].get("build"))
        result["candidate"] = None
        if candidate:
            result["candidate"] = compact_observation(pid, revision, sid, candidate)
            result["candidate"].update(build=revisions[candidate["revision"]].get("build"),
                                      match="exact" if selected else "ancestor" if same_variant else "alternate_variant")
        baseline = None
        if against:
            selected_branch = branch or ref
            if not selected_branch:
                raise HistoryQueryError("branch_required", "Specify the branch whose approval you want to read")
            try:
                view = BranchView(conn, history.project, selected_branch)
            except ValueError as exc:
                raise HistoryQueryError("branch_not_found", str(exc)) from exc
            key = variant_key(variant) if variant is not None else candidate["variant_key"] if candidate else None
            if key is None:
                keys = {k for candidate_id, k in view.by_subject if candidate_id == sid}
                if len(keys) > 1:
                    raise HistoryQueryError("variant_required", "Select an exact variant for the approved comparison")
                key = next(iter(keys), None)
            if key is not None:
                reference = view.reference(sid, key)
                result["approved_reference"] = reference
                if check and selected and candidate["revision"] in view.lineage:
                    state = observation_review(view, sid, candidate, reference)
                    decision = state["decision"]
                    result["review"] = dict(status=state["status"], branch=view.branch)
                    if decision:
                        result["review"].update(id=decision["id"], reason=decision["reason"])
                if reference["reference"]:
                    obs_id = reference["reference"]["observation"]
                    row = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                                       (history.project, obs_id)).fetchone()
                    if row:
                        baseline = json.loads(row[0])
                        result["baseline"] = compact_observation(pid, baseline["revision"], baseline["subject"], baseline)
                        result["baseline"]["build"] = revisions[baseline["revision"]].get("build")
        if not selected:
            result.update(status="missing_candidate", reason="No matching evidence was observed at the requested revision",
                          fill_gap=dict(revision=revision, subject=sid, variant=variant,
                                        event=event, branch=branch or ref))
        elif against and baseline is None:
            state = (result["approved_reference"] or {}).get("status")
            result.update(status="approval_conflict" if state == "conflict" else "missing_approved",
                          reason="There is no single available approved observation")
        elif baseline and _geometry(baseline) != _geometry(candidate):
            result.update(status="incompatible", reason="Viewport, variant, region or interval type differs")
        elif baseline:
            result["status"] = "unchanged" if history.media.same_visual(baseline, candidate) else "changed"
        else:
            result["status"] = "exact"
        result["address"] = (result["candidate"] or {}).get("address") or permalink(pid, revision, sid)
        if check:
            if not selected:
                gap = result["fill_gap"]
                gap["subject_key"] = declaration["key"]
                for source in (candidate if same_variant else None, baseline):
                    if source:
                        if gap["variant"] is None:
                            gap["variant"] = source["variant"]
                        scenario = source.get("producer_manifest", {}).get("scenario")
                        if scenario:
                            gap["scenario"] = scenario
                            break
            result = _review_summary(history, conn, result, declaration["key"], candidate, baseline)
        return result, candidate if selected or pinned else None, baseline


def _geometry(obs):
    media = obs["media"]
    return (media["width"], media["height"], obs["variant_key"], obs.get("region"), "end_ms" in obs)


def _review_summary(history, conn, evidence, subject_key, candidate, baseline):
    result = {key: evidence[key] for key in ("schema_version", "project_id", "revision", "subject", "status")}
    for key in ("reason", "fill_gap", "review"):
        if key in evidence:
            result[key] = evidence[key]
    result["subject_key"] = subject_key
    result["variant"] = evidence["requested_variant"]
    for role in ("candidate", "baseline"):
        observation = evidence.get(role)
        if observation:
            result[role] = {key: observation[key] for key in
                            ("id", "revision", "address", "event", "occurrence", "start_ms", "end_ms", "match")
                            if key in observation}
            if role == "candidate" and result["variant"] is None:
                result["variant"] = observation["variant"]
    approval = evidence.get("approved_reference") or {}
    result["reference_status"] = approval.get("status")
    reference = approval.get("reference")
    if reference:
        result["decision"] = reference["id"]
    verdict = result["status"]
    if verdict in ("changed", "unchanged"):
        event_scope = ("event", "occurrence")
        if any(baseline.get(key) != candidate.get(key) for key in event_scope):
            result.update(status="incompatible", verdict="incompatible", reason="Event or occurrence differs")
            return result
        try:
            for sha in {obs["media"]["sha256"] for obs in (baseline, candidate)}:
                history.media.verified_path(sha)
            if verdict == "changed" and "end_ms" not in candidate:
                pixels = compare_pixels(history, conn, result["revision"], result["subject"], baseline,
                                        candidate, crop=bool(candidate.get("region")), diagnostics=False)
                result["pixels"] = pixels
                if pixels["status"] != "compared":
                    verdict = "inconclusive"
                else:
                    verdict = "within_policy" if pixels["within_tolerance"] else "needs_review"
            elif verdict == "changed":
                verdict = "needs_review"
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            result["reason"] = str(exc)
            verdict = "unavailable"
    requested_changes = result.get("review", {}).get("status") == "request_changes"
    if requested_changes and verdict in ("unchanged", "within_policy", "needs_review"):
        verdict = "request_changes"
    result["verdict"] = verdict
    return result


def artifact(history, artifact_id):
    if not re.fullmatch(r"[a-f0-9]{64}", artifact_id):
        raise HistoryQueryError("artifact_not_found", "Unknown derived artifact")
    directory = history.media.cache / "query" / artifact_id
    if directory.is_symlink() or not directory.resolve().is_relative_to(history.media.cache):
        raise HistoryQueryError("artifact_not_found", "Unknown derived artifact")
    try:
        metadata = directory / "meta.json"
        if metadata.is_symlink() or metadata.stat().st_size > 64 * 1024:
            raise ValueError("Invalid artifact metadata")
        with metadata.open(encoding="utf-8") as stream:
            meta = json.load(stream)
        filename = {"video/mp4": "media.mp4", "image/png": "media.png"}[meta["mime"]]
        media = directory / filename
        if media.is_symlink():
            raise ValueError("Artifact cannot be a symbolic link")
        st = media.stat()
        identity = (st.st_dev, st.st_ino, st.st_size, st.st_mtime_ns, st.st_ctime_ns)
        if not media.is_file() or st.st_size != meta["bytes"] or _measured_digest(media, identity) != meta["sha256"]:
            raise ValueError("Artifact checksum")
    except (OSError, ValueError, TypeError, KeyError) as exc:
        raise HistoryQueryError("artifact_not_found", "Derived artifact is unavailable. Run the evidence query again.") from exc
    return media, meta


def _frames(obs):
    if "frame" not in obs:
        return 0, 0
    return obs["frame"]["identity"]["ordinal"], obs["last_frame"]


def _recorded_index(history, obs):
    source = history.media.verified_path(obs["media"]["sha256"])
    index = build_frame_index(source, history.media.cache)
    identity = obs["frame"]["identity"]
    if (not 0 <= identity["ordinal"] <= obs["last_frame"] < index.frame_count
        or index.frames[identity["ordinal"]].pts != identity["pts"]
        or list(index.time_base) != identity["time_base"]):
        raise HistoryQueryError("timeline_mismatch", "Decoder does not match the recorded frame timeline")
    return index


def _image(history, obs, ordinal, *, region=False, native=False, bound):
    source, _ = history.media.frame(obs, ordinal, crop=region)
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original).convert("RGBA")
    if native:
        if max(image.size) > bound:
            raise HistoryQueryError("limit_exceeded", "The native region exceeds max_size; use the full-resolution reference")
    else:
        image.thumbnail((bound, bound), Image.Resampling.LANCZOS)
    return image


def _render_image(history, obs, dest, form, ordinals, size):
    if form == "sheet":
        columns = math.ceil(math.sqrt(len(ordinals)))
        rows = math.ceil(len(ordinals) / columns)
        tile = max(1, size // max(columns, rows))
        if size < max(columns, rows):
            raise HistoryQueryError("limit_exceeded", "The image dimensions bound is too small for the contact sheet")
        frames = [_image(history, obs, ordinal, bound=tile) for ordinal in ordinals]
        width, height = frames[0].size
        image = Image.new("RGBA", (width * columns, height * rows), (20, 23, 28, 255))
        for index, frame in enumerate(frames):
            image.paste(frame, ((index % columns) * width, (index // columns) * height))
    else:
        image = _image(history, obs, ordinals[0], region=form == "region", native=form == "region", bound=size)
    image.save(dest, optimize=True)
    return dict(mime="image/png", width=image.width, height=image.height)


def _render_clip(history, obs, dest, first, last, duration, size, max_bytes):
    source = history.media.verified_path(obs["media"]["sha256"])
    source_width, source_height = obs["media"]["width"], obs["media"]["height"]
    ratio = min(1, size / max(source_width, source_height))
    width, height = int(source_width * ratio) & ~1, int(source_height * ratio) & ~1
    if min(width, height) < 2:
        raise HistoryQueryError("limit_exceeded", "The image dimensions bound is too small for a clip")
    vf = f"trim=start_frame={first}:end_frame={last + 1},setpts=PTS-STARTPTS,scale={width}:{height}"
    command = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(source), "-map", "0:v:0", "-an", "-vf", vf,
               "-t", f"{duration / 1000:.6f}", *passthrough_flags(), "-c:v", "libx264", "-preset", "fast",
               "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-fs", str(max_bytes + 1), str(dest)]
    try:
        subprocess.run(command, check=True, capture_output=True, timeout=60)
        media = probe_media(dest, timeout=15)
        rendered = build_frame_index(dest)
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        stderr = getattr(exc, "stderr", b"")
        details = stderr.decode(errors="replace").strip() if isinstance(stderr, bytes) else stderr
        logging.getLogger(__name__).warning("Could not render video interval: %s", details or exc)
        raise HistoryQueryError("media_unavailable", "Could not render the selected video interval") from exc
    if not media["has_video"] or not media["duration_ms"]:
        raise HistoryQueryError("media_unavailable", "The preview did not contain decodable video")
    if len(rendered.frames) != last - first + 1:
        raise HistoryQueryError("limit_exceeded", "The clip exceeded the byte limit or could not preserve the selected frames")
    return dict(mime="video/mp4", width=media["width"], height=media["height"], duration_ms=media["duration_ms"],
                audio=False)


def _make_artifact(history, pid, obs, form, frame, offset, size, items, max_bytes):
    first, last = _frames(obs)
    start_ms, end_ms, continuation = None, None, None
    if form == "clip":
        if "end_ms" not in obs:
            raise HistoryQueryError("interval_required", "The selected evidence has no video interval")
    if frame is not None and not first <= frame <= last:
        raise HistoryQueryError("frame_not_found", "Frame is outside the requested observation")
    video = "frame" in obs
    index = _recorded_index(history, obs) if video else None
    if form == "clip":
        start = index.relative_ms_for_ordinal(first) + offset
        end = min(start + MAX_CLIP_MS, obs["end_ms"])
        ordinals = [n for n in range(first, last + 1) if start <= index.relative_ms_for_ordinal(n) < end]
        if not ordinals:
            raise HistoryQueryError("interval_unavailable", "No original frame falls inside this preview interval")
        if end < obs["end_ms"]:
            continuation = {"offset_ms": end - index.relative_ms_for_ordinal(first)}
        start_ms = index.relative_ms_for_ordinal(ordinals[0])
        end_ms = end
        timing = dict(source_first_frame=ordinals[0], source_last_frame=ordinals[-1],
                      source_start_ms=start_ms, source_end_ms=end_ms, continuation=continuation)
    else:
        if form == "sheet" and last > first and items > 1:
            count = min(items, last - first + 1)
            ordinals = [first + round(i * (last - first) / (count - 1)) for i in range(count)]
        else:
            ordinals = [first if frame is None else frame]
        timing = dict(frames=[dict(ordinal=n, source_ms=index.relative_ms_for_ordinal(n) if index else None)
                              for n in ordinals])
    if form == "region" and not obs.get("region"):
        raise HistoryQueryError("region_required", "The selected observation has no native region")
    generator = [Image.__version__]
    if video:
        generator.append(get_decoder_version())
    parameters = [form, [ordinals[0], ordinals[-1]] if form == "clip" else ordinals,
                  obs.get("region") if form == "region" else None, size, end_ms, max_bytes if form == "clip" else None]
    sha = obs["media"]["sha256"]
    aid = digest(["history-preview-v2", sha, generator, parameters])

    def render(dest):
        if form == "clip":
            meta = _render_clip(history, obs, dest, ordinals[0], ordinals[-1], end_ms - start_ms, size, max_bytes)
        else:
            meta = _render_image(history, obs, dest, form, ordinals, size)
        return dict(meta, source_sha256=sha)

    filename = "media.mp4" if form == "clip" else "media.png"
    meta = _cached_artifact(history, aid, max_bytes, filename, render)
    return dict(meta, **timing, observation=obs["id"], url=_artifact_url(pid, aid))


def _artifact_url(pid, aid):
    return "/api/v1/history/artifacts/" + aid + "?" + urlencode({"project": pid})


def _cached_artifact(history, aid, max_bytes, filename, render):
    root = history.media.cache / "query"
    if root.is_symlink() or not root.resolve().is_relative_to(history.media.cache):
        raise HistoryQueryError("media_unavailable", "Derived cache is outside the artifact store")
    root.mkdir(exist_ok=True)
    try:
        _, meta = artifact(history, aid)
    except HistoryQueryError:
        with tempfile.TemporaryDirectory(dir=root, prefix=".render-") as temp:
            staged = Path(temp) / "artifact"
            staged.mkdir()
            dest = staged / filename
            meta = render(dest)
            octets = dest.stat().st_size
            if octets > max_bytes:
                raise HistoryQueryError("limit_exceeded", "Preview exceeds max_bytes; decrease max_size or sheet items")
            meta.update(id=aid, bytes=octets, sha256=compute_file_hash(dest))
            (staged / "meta.json").write_text(packed(meta), encoding="utf-8")
            try:
                staged.rename(root / aid)
            except OSError as exc:
                if exc.errno not in (errno.EEXIST, errno.ENOTEMPTY) and not (root / aid).is_dir():
                    raise
                _, meta = artifact(history, aid)
    if meta["bytes"] > max_bytes:
        raise HistoryQueryError("limit_exceeded", "Preview exceeds max_bytes; decrease max_size or sheet items")
    return meta


def _review_artifact(history, pid, baseline, candidate, size, items, max_bytes):
    observations = (baseline, candidate)
    ranges = [_frames(obs) for obs in observations]
    count = min(3, items, *(last - first + 1 for first, last in ranges))
    ordinals = [[first + round(i * (last - first) / max(1, count - 1)) for i in range(count)]
                for first, last in ranges]
    indices = [_recorded_index(history, obs) if "frame" in obs else None for obs in observations]
    roles = ("approved", "candidate")
    times = [[index.relative_ms_for_ordinal(i) if index else None for i in selected]
             for index, selected in zip(indices, ordinals)]
    sources = [obs["media"]["sha256"] for obs in observations]
    region = candidate.get("region")
    decoder = get_decoder_version() if any(index is not None for index in indices) else None
    aid = digest(["history-review-v1", Image.__version__, decoder, sources, ordinals, region, size])

    def render(dest):
        cell = min((size - 4) // 2, (size - 20) // count - 16)
        if cell < 64:
            raise HistoryQueryError("limit_exceeded", "max_size is too small for the labeled comparison")
        frames = [[_image(history, obs, n, region=bool(region), bound=cell) for n in selected]
                  for obs, selected in zip(observations, ordinals)]
        width = max(frame.width for column in frames for frame in column)
        height = max(frame.height for column in frames for frame in column)
        sheet = Image.new("RGB", (2 * max(width, 64) + 4, 20 + count * (height + 16)), (20, 23, 28))
        draw = ImageDraw.Draw(sheet)
        for column, (role, images, timestamps) in enumerate(zip(roles, frames, times)):
            x = column * (max(width, 64) + 4)
            draw.text((x + 2, 2), role.capitalize(), fill="white")
            for row, (frame, timestamp) in enumerate(zip(images, timestamps)):
                y = 20 + row * (height + 16)
                sheet.paste(frame, (x, y), frame)
                if timestamp is not None:
                    draw.text((x + 2, y + height), f"{timestamp:.0f} ms", fill="white")
        sheet.save(dest, optimize=True)
        return dict(mime="image/png", width=sheet.width, height=sheet.height, source_sha256s=sources)

    meta = _cached_artifact(history, aid, max_bytes, "media.png", render)
    frames = {role: [dict(ordinal=n, source_ms=t) for n, t in zip(selected, timestamps)]
              for role, selected, timestamps in zip(roles, ordinals, times)}
    return dict(meta, role="comparison", frames=frames, url=_artifact_url(pid, aid))


def evidence(history, subject, *, rev=None, variant=None, branch=None, against=None, format="metadata",
             observation=None, event=None, frame=None, offset_ms=0, max_bytes=MAX_BYTES, max_size=720, items=6):
    _bounds(max_bytes, max_size, items)
    if format not in FORMATS or against not in (None, "approved"):
        raise HistoryQueryError("invalid_format", "Unknown evidence format or comparison target")
    if type(offset_ms) not in (float, int) or not math.isfinite(offset_ms) or offset_ms < 0:
        raise HistoryQueryError("invalid_interval", "Offset must be a nonnegative number of milliseconds")
    if frame is not None and (type(frame) is not int or format not in ("preview", "region")):
        raise HistoryQueryError("invalid_format", "Frame selection is available for previews and native regions")
    if offset_ms and format != "clip":
        raise HistoryQueryError("invalid_format", "An interval offset requires a clip")
    if format == "pair" and not against:
        raise HistoryQueryError("reference_required", "A pair requires an approved reference")
    variant = normalize_variant(variant)
    check = format == "review"
    result, candidate, baseline = _observations(history, subject, rev, variant, branch,
                                                "approved" if check else against, observation, event, check=check)
    if check:
        result.update(format=format, artifacts=[])
        if result["verdict"] in ("needs_review", "request_changes"):
            try:
                result["artifacts"].append(_review_artifact(history, result["project_id"], baseline, candidate,
                                                            max_size, items, max_bytes))
            except (HistoryQueryError, OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                result["artifact_errors"] = [dict(role="comparison", code=getattr(exc, "code", "media_unavailable"),
                                                  message=str(exc))]
        return result
    result.update(format=format, limits=dict(max_bytes=max_bytes, max_size=max_size, items=items), artifacts=[])

    form = "preview" if format == "pair" else format
    targets = []
    if format == "pair" or (against and format == "clip"):
        targets.append(("approved", baseline))
    if format != "metadata":
        targets.append(("candidate", candidate))
    remaining = max_bytes
    for role, selected in targets:
        if not selected:
            continue
        try:
            rendered = _make_artifact(history, result["project_id"], selected, form,
                                      frame if role == "candidate" else None, offset_ms, max_size, items, remaining)
        except (HistoryQueryError, OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            result.setdefault("artifact_errors", []).append(dict(
                role=role, code=getattr(exc, "code", "media_unavailable"), message=str(exc)))
            continue
        remaining -= rendered["bytes"]
        result["artifacts"].append(dict(role=role, **rendered))
    return result
