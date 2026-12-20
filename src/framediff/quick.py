"""Small command responses over the shared indexed history."""
from base64 import b64encode
from collections import Counter
from html import escape
import json
import os
from tempfile import NamedTemporaryFile

from .history_annotations import annotations
from .history_media import sync_dir
from .history_pixels import compare_pixels, compare_with_pixels, pixel_policy


def inspect_subject(reader, name, rev=None, variant=None):
    page = reader.history(name, rev=rev, variant=variant, limit=1)
    subject = page["subject"]
    result = dict(subject=subject["id"], key=subject["key"], revision=page["revision"], status="missing")
    if page["items"]:
        obs = page["items"][0]
        result.update(observation=obs["id"], status=obs["match"], observed_at=obs["revision"],
                      media=obs["original"]["url"], address=obs["address"], variant=obs["variant"],
                      start_ms=obs["start_ms"], end_ms=obs["end_ms"])
    return result


def compare_subject(reader, subject, base, head=None, variant=None, event=None, occurrence=0):
    history = reader._history
    with reader._read(head) as (_, context):
        head = context[1]
    comparison = compare_with_pixels(history, subject, head, base=base, variant=variant, regions=True)
    result = {k: comparison[k] for k in ("subject", "status", "reason", "first_observed_change") if k in comparison}
    for side in ("base", "head"):
        endpoint = comparison[side]
        obs = endpoint["exact"]
        result[side] = dict(revision=endpoint["revision"], observation=obs and obs["id"], address=obs and obs["address"])
    pixels = comparison.get("pixels")
    if pixels:
        result.update({k: pixels[k] for k in ("changed_pixels", "changed_ratio", "global_luminance_ssim", "within_tolerance") if k in pixels})
        result["pixel_status"] = pixels["status"]
        result["evidence"] = pixels.get("visuals", {}).get("diff")
        result["regions"] = pixels.get("regions", {}).get("items", [])[:5]
    if event and all(result[k]["observation"] for k in ("base", "head")):
        from .history_motion import compare_motion
        motion = compare_motion(history, result["base"]["observation"], result["head"]["observation"],
                                event=event, occurrence=occurrence)
        result["motion"] = {k: motion[k] for k in ("status", "reason", "onset_delta_ms") if k in motion}
    return result


def verify(reader, against=None, head=None, variant=None, fail_on=("changed", "new", "missing"), html=None):
    with reader._read(head) as (_, context):
        _, head, revisions, _ = context
    base = against or revisions[head]["map_parent"]
    if not base or (base not in revisions and not against):
        raise ValueError("No indexed parent. Select an indexed baseline with --against REV")
    history = reader._history
    counts = Counter()
    issues = []
    cursor = None
    while True:
        page = reader.changes(head=head, base=base, variant=variant, cursor=cursor)
        base = page["base_revision"]
        for row in page["items"]:
            status = row["status"]
            if status == "missing" and row["head"]["exact"] and not row["base"]["exact"]:
                status = "new"
            if status == "changed" and row["head"]["exact"]["end_ms"] is None:
                sid = row["subject"]
                obs = row["head"]["exact"]
                with history.catalog._get_connection() as conn:
                    conn.execute("BEGIN")
                    policy = pixel_policy(conn, history.project, head, sid, obs["variant_key"])
                    if html or policy:
                        before = history.observation(row["base"]["exact"]["id"])
                        after = history.observation(obs["id"])
                        pixels = compare_pixels(history, conn, head, sid, before, after, diagnostics=False)
                        row["pixels"] = pixels
                        if policy and pixels.get("within_tolerance"):
                            status = "within_tolerance"
                        elif policy and pixels["status"] != "compared":
                            status = pixels["status"]
            counts[status] += 1
            if status not in ("unchanged", "within_tolerance"):
                issues.append(dict(row, status=status))
        cursor = page["next_cursor"]
        if not cursor:
            break
    if not counts:
        raise ValueError("No subjects to verify")
    if "none" in fail_on and len(fail_on) > 1:
        raise ValueError("Use --fail-on none alone")
    failed = any(s in fail_on or s not in {"changed", "new", "missing", "unchanged", "within_tolerance"} for s in counts)
    if html:
        report(reader, html, head, base, revisions, counts, issues)
    return dict(revision=head, base=base, checked=sum(counts.values()), counts=dict(counts),
                issues=[{k: row[k] for k in ("key", "status", "address")} for row in issues[:10]],
                omitted=max(0, len(issues)-10), exit_code=2 if failed else 0)


def report(reader, path, head, base, revisions, counts, issues):
    if path.exists() or path.is_symlink():
        raise FileExistsError(f"Report already exists: {path}")
    staged = None
    remaining = 32 * 1024 * 1024
    try:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, suffix=".tmp", delete=False) as out:
            staged = out.name
            out.write('<!doctype html><meta charset="utf-8"><title>FrameDiff review</title>'
                      '<style>body{font:16px system-ui;margin:4%;background:#152030;color:white}'
                      'img,video{max-width:100%}figure{display:inline-block;width:44%;margin:2%;vertical-align:top}'
                      'pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><h1>FrameDiff review</h1>')
            for rev in (base, head):
                out.write(f'<pre>{escape(rev)} {escape(json.dumps(revisions[rev].get("build")))}</pre>')
            out.write(f'<p>{escape(json.dumps(counts))}</p>')
            for row in issues:
                out.write(f'<h2>{escape(row["key"])} · {escape(row["status"])}</h2>')
                if row.get("pixels"):
                    out.write(f'<pre>{escape(json.dumps(row["pixels"]))}</pre>')
                if row.get("reason"):
                    out.write(f'<p>{escape(row["reason"])}</p>')
                for side in ("base", "head"):
                    obs = (row.get(side) or {}).get("exact")
                    out.write(f'<figure><strong>{side}</strong>')
                    if obs:
                        form = "clip" if obs["end_ms"] is not None else "preview"
                        out.write('<pre>' + escape(json.dumps({k: obs[k] for k in (
                            "id", "event", "start_ms", "end_ms", "variant")})) + '</pre>')
                        for note in annotations(reader._history, obs["id"]):
                            out.write(f'<p>{escape(note["author"])} · {escape(note["action"])} · {escape(note["text"])}</p>')
                        if remaining <= 0:
                            out.write("<p>Media omitted after the report preview limit.</p></figure>")
                            continue
                        evidence = reader.evidence(row["subject"], rev=obs["revision"], observation=obs["id"],
                                                   variant=obs["variant"], format=form)
                        for media in evidence["artifacts"]:
                            if media["bytes"] > remaining:
                                out.write("<p>Preview exceeds the remaining report media budget.</p>")
                                continue
                            remaining -= media["bytes"]
                            if media.get("continuation"):
                                out.write("<p>Clip preview limited to the first four seconds.</p>")
                            data = b64encode(reader.artifact_bytes(media["id"])).decode()
                            src = f'data:{escape(media["mime"], quote=True)};base64,{data}'
                            out.write(f'<video controls preload="none" src="{src}"></video>' if form == "clip"
                                      else f'<img alt="{side} preview" src="{src}">')
                        if not evidence["artifacts"]:
                            out.write("Media unavailable")
                    else:
                        out.write(" · No exact observation")
                    out.write("</figure>")
            out.flush()
            os.fsync(out.fileno())
        os.link(staged, path)
        sync_dir(path.parent)
    finally:
        if staged is not None:
            os.unlink(staged)
