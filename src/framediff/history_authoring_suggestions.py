"""Suggest stable intervals and preserve the evidence behind an author's decisions."""

from difflib import SequenceMatcher
import math
from pathlib import Path
import subprocess
from typing import Literal

from PIL import Image, ImageOps
from pydantic import Field

from .history_authoring import Declaration, Subject
from .history_ci import build_context
from .history_media import digest, passthrough_flags
from .history_guard import publication_lease
from .history_models import Input, Mark, Submission
from .history_query import resolve
from .media import build_frame_index


def thumbnail(path):
    with Image.open(path) as image:
        return ImageOps.exif_transpose(image).convert("RGB").resize((16, 16), Image.Resampling.BOX).tobytes()


def difference(a, b):
    return sum(abs(x-y) for x, y in zip(a, b)) / (len(a) * 255)


def intervals(history, media):
    source = history.media.verified_path(media["sha256"])
    if media["mime"].startswith("image/"):
        return [(None, None, thumbnail(source), 1)]
    index = build_frame_index(source, history.media.cache)
    step = max(1, math.ceil(len(index.frames) / 1200))
    ordinals = range(0, len(index.frames), step)
    filters = f"select=not(mod(n\\,{step})),scale=16:16:flags=area,format=rgb24"
    proc = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", str(source), "-map", "0:v:0",
                           "-an", "-vf", filters, *passthrough_flags(), "-f", "rawvideo", "-"],
                          capture_output=True, check=True, timeout=180)
    stride = 16 * 16 * 3
    if len(proc.stdout) != len(ordinals) * stride:
        raise ValueError("Decoded thumbnails differ from indexed frame count")
    groups = []
    for i, ordinal in enumerate(ordinals):
        pixels = proc.stdout[i*stride:(i+1)*stride]
        t = index.relative_ms_for_ordinal(ordinal)
        if not groups or difference(groups[-1][2], pixels) > 0.035:
            if groups:
                groups[-1][1] = t
            groups.append([t, media["duration_ms"], pixels, 1])
        else:
            groups[-1][3] += 1
    return [g for g in groups if g[3] >= 2 and g[1] - g[0] >= 120]


def candidates(history, revision, clip, pixels, cache):
    if revision not in cache:
        cache[revision] = []
        for s in resolve(history, revision)["subjects"]:
            if s["retired"]:
                continue
            obs, signature = s["observation"], None
            if obs:
                ordinal = obs.get("frame", {}).get("identity", {}).get("ordinal", 0)
                path, _ = history.media.frame(obs, ordinal)
                signature = thumbnail(path)
            cache[revision].append((s, signature))
    matches = []
    hint = (clip.label or Path(clip.file).stem).casefold()
    for s, sig in cache[revision]:
        if clip.group == "overlay" and s["kind"] != "overlay":
            continue
        if clip.group == "loading" and s["kind"] != "state":
            continue
        if clip.group == "screen" and s["kind"] not in ("state", "screen"):
            continue
        signals = {"label": round(max(SequenceMatcher(None, hint, v.casefold()).ratio()
                                      for v in [s["label"], s["key"], *s["aliases"]]), 4)}
        if clip.subject in (s["id"], s["key"], *s["aliases"]):
            signals["declared_id"] = 1
        if sig is not None:
            signals["thumbnail"] = round(1 - difference(pixels, sig), 4)
        confidence = max(signals.get("declared_id", 0), 0.88 * signals["label"],
                         0.83 * signals.get("thumbnail", 0))
        matches.append(dict(subject=s["id"], key=s["key"], confidence=round(confidence, 4), signals=signals))
    return sorted(matches, key=lambda m: (-m["confidence"], m["key"]))[:3]


def suggest(history, session, declaration, base, checkout=None):
    with publication_lease(history.media.root):
        return _suggest(history, session, declaration, base, checkout)


def _suggest(history, session, declaration, base, checkout=None):
    if session.recording_error or not session.clips:
        raise ValueError(session.recording_error or "No recordings supplied")
    context, ancestors = build_context(history, session, checkout)
    history.apply(Submission(**context, subjects=declaration.changes(),
                             submission="declare-" + digest([context, declaration.model_dump()])),
                  base, git_ancestors=ancestors)
    cache, suggestions = {}, []
    for i, clip in enumerate(session.clips):
        declaration.check_variant(clip.variant)
        media = history.media.import_file(base / clip.file)
        for start, end, pixels, count in intervals(history, media):
            matches = candidates(history, context["revision"], clip, pixels, cache)
            provenance = dict(method="stable-thumbnail-v1", source=Path(clip.file).name, group=clip.group,
                              label=clip.label, sample_count=count, size=[16, 16], threshold=0.035)
            item = dict(reason="pending_suggestion", run=clip.run, media=media, variant=clip.variant,
                        at_ms=start, end_ms=end, provenance=provenance, candidates=matches,
                        confidence=matches[0]["confidence"] if matches else 0)
            item["suggestion"] = "suggestion-" + digest([context["revision"], i, item])
            suggestions.append(item)
        if not any(s["media"] == media and s["run"] == clip.run for s in suggestions):
            suggestions.append(dict(reason="no_stable_interval", media=media, run=clip.run))
    receipt = history.apply(Submission(revision=context["revision"], inbox=suggestions,
                                       submission="suggest-" + digest([context, suggestions])), base)
    return dict(schema_version=1, project=receipt["project"], revision=receipt["revision"], record=receipt["record"],
                suggestions=suggestions)


class Segment(Input):
    subject: str = Field(min_length=1)
    end_ms: float = Field(gt=0)


class Decision(Input):
    suggestion: str
    action: Literal["accept", "split", "reject"]
    subject: str | None = None
    segments: list[Segment] = Field(default_factory=list)
    reason: str = Field(min_length=1)


class AuthorDecisions(Input):
    reviewer: str = Field(min_length=1)
    decisions: list[Decision]
    subjects: list[Subject] = Field(default_factory=list)


def author(history, report, decisions):
    with history.catalog._get_connection() as conn:
        row = conn.execute("SELECT sequence FROM vh_records WHERE project=? AND id=?",
                           (history.project, report["record"])).fetchone()
        if not row:
            raise ValueError("Unknown proposal record in this project")
        rec = history._read_record(row[0])
    if rec["project_id"] != report["project"] or rec["revision"] != report["revision"]:
        raise ValueError("Proposal report does not match the published project and revision")
    proposals = {s["suggestion"]: s for s in rec.get("inbox", []) if s.get("reason") == "pending_suggestion"}
    if not proposals:
        raise ValueError("The record contains no pending suggestions")
    ids = [d.suggestion for d in decisions.decisions]
    if len(ids) != len(set(ids)) or set(ids) != proposals.keys():
        raise ValueError("Supply exactly one decision per suggestion")
    marks, rejected = [], []
    for d in decisions.decisions:
        s = proposals[d.suggestion]
        audit = dict(suggestion=d.suggestion, record=rec["id"], action=d.action, reviewer=decisions.reviewer,
                     reason=d.reason, proposal=s["provenance"], candidates=s["candidates"], confidence=s["confidence"])
        if d.action == "reject":
            if d.subject or d.segments:
                raise ValueError("Reject takes no subject or segments")
            rejected.append(dict(reason="rejected_suggestion", run=s["run"], media=s["media"], provenance=audit))
            continue
        if d.action == "split":
            if d.subject or len(d.segments) < 2 or s["end_ms"] is None or d.segments[-1].end_ms != s["end_ms"]:
                raise ValueError("Split must partition a video interval through its recorded end")
            spans = [(seg.subject, seg.end_ms) for seg in d.segments]
        elif d.subject and not d.segments:
            spans = [(d.subject, s["end_ms"])]
        else:
            raise ValueError("Accept requires an explicit subject")
        start = s["at_ms"]
        for subject, end in spans:
            if end is not None and end <= start:
                raise ValueError("Split boundaries must increase")
            marks.append(Mark(file=s["media"]["sha256"], subject=subject, run=s["run"], variant=s["variant"],
                              method="assisted", at_ms=start, end_ms=end, provenance=audit))
            start = end
    subjects = Declaration(schema_version=1, subjects=decisions.subjects).changes()
    return history.apply(Submission(revision=rec["revision"], subjects=subjects, observations=marks, inbox=rejected,
                                    submission="author-" + rec["id"]), history.media.blobs)


def inbox(history, revision=None, limit=50, offset=0):
    if not 1 <= limit <= 200 or offset < 0:
        raise ValueError("Limit must be 1–200 and offset nonnegative")
    entries, count = [], 0
    with history.catalog._get_connection() as conn:
        for row in conn.execute("SELECT sequence FROM vh_records WHERE project=? ORDER BY sequence DESC", (history.project,)):
            rec = history._read_record(row[0])
            if revision and rec["revision"] != revision:
                continue
            for item in rec.get("inbox", []):
                if count >= offset:
                    entries.append(dict(**item, record=rec["id"], revision=rec["revision"]))
                count += 1
                if len(entries) > limit:
                    return dict(entries=entries[:limit], next_offset=offset+limit)
    return dict(entries=entries, next_offset=None)
