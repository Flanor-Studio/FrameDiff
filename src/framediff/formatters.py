"""Git-inspired terminal formatters for FrameDiff core CLI commands."""

from __future__ import annotations

import os
import sys
from typing import Any, Dict, List, Optional


class Palette:
    def __init__(self, enabled: bool):
        self.enabled = enabled

    def wrap(self, code: str, text: str) -> str:
        if not self.enabled:
            return text
        return f"\033[{code}m{text}\033[0m"

    def bold(self, text: str) -> str:
        return self.wrap("1", text)

    def dim(self, text: str) -> str:
        return self.wrap("2", text)

    def green(self, text: str) -> str:
        return self.wrap("32", text)

    def yellow(self, text: str) -> str:
        return self.wrap("33", text)

    def red(self, text: str) -> str:
        return self.wrap("31", text)

    def cyan(self, text: str) -> str:
        return self.wrap("36", text)

    def magenta(self, text: str) -> str:
        return self.wrap("35", text)


def use_color(color: Optional[bool] = None, *, stream=None) -> bool:
    if color is not None:
        return color
    if os.environ.get("NO_COLOR") is not None:
        return False
    if os.environ.get("FORCE_COLOR") not in (None, "", "0"):
        return True
    stream = sys.stdout if stream is None else stream
    return os.environ.get("TERM") != "dumb" and stream.isatty()


def _short_rev(rev: Optional[str]) -> str:
    if not rev:
        return "none"
    if "-dirty-" in rev:
        base, dirty = rev.split("-dirty-", 1)
        return f"{base[:8]}-dirty-{dirty[:6]}"
    if len(rev) == 40 and all(c in "0123456789abcdef" for c in rev.lower()):
        return rev[:8]
    if len(rev) > 28:
        return rev[:25] + "..."
    return rev


def _format_item_detail(item: Dict[str, Any]) -> str:
    metrics = item.get("metrics") or {}
    parts: List[str] = []

    if metrics.get("changed_ratio") is not None:
        pct = float(metrics["changed_ratio"]) * 100.0
        parts.append(f"{pct:.1f}% changed")
    if metrics.get("global_luminance_ssim") is not None:
        parts.append(f"SSIM {float(metrics['global_luminance_ssim']):.3f}")
    if metrics.get("duration_ms") is not None:
        start_ms = int(round(float(metrics.get("start_ms") or 0)))
        end_ms = int(round(float(metrics.get("end_ms") or metrics["duration_ms"])))
        clip_desc = f"clip {start_ms}–{end_ms} ms"
        if metrics.get("duration_delta_ms") is not None and metrics["duration_delta_ms"] != 0:
            sign = "+" if metrics["duration_delta_ms"] > 0 else ""
            clip_desc += f" ({sign}{metrics['duration_delta_ms']} ms)"
        parts.append(clip_desc)
    if metrics.get("onset_delta_ms") is not None:
        sign = "+" if metrics["onset_delta_ms"] > 0 else ""
        parts.append(f"onset {sign}{metrics['onset_delta_ms']} ms")

    if not parts and item.get("head") and item["head"].get("is_clip"):
        h = item["head"]
        start_ms = int(round(float(h.get("start_ms") or 0)))
        end_ms = int(round(float(h.get("end_ms") or 0)))
        parts.append(f"clip {start_ms}–{end_ms} ms")

    if not parts and item.get("reason"):
        parts.append(str(item["reason"]))

    return " · ".join(parts)


def format_status(data: Dict[str, Any], *, show_unchanged: bool = False, color: Optional[bool] = None) -> str:
    """Format `framediff status` output in a clean Git-like layout."""
    p = Palette(use_color(color))
    lines: List[str] = []

    rev = data.get("revision")
    branch = data.get("branch") or "detached"
    baseline = data.get("baseline") or "initial"
    counts = data.get("counts") or {}

    if not rev:
        lines.append(p.bold(f"Project {data.get('project', 'default')} · no snapshots yet"))
        lines.append("")
        lines.append("Capture your first visuals:")
        lines.append(f"  {p.cyan('framediff snapshot [PATH]')}   Snapshot a folder or image/video file")
        lines.append(f"  {p.cyan('framediff snapshot --web')}    Capture pages, states & effects with Playwright")
        lines.append(f"  {p.cyan('framediff record')}            Record a desktop window")
        return "\n".join(lines)

    header = f"On branch {p.bold(branch)} (rev {_short_rev(rev)}) · compared against {p.cyan(_short_rev(baseline))}"
    lines.append(header)

    sections = [
        ("modified", "Modified", "M", p.yellow),
        ("added", "Added", "A", p.green),
        ("removed", "Removed", "D", p.red),
        ("missing", "Missing", "?", p.magenta),
        ("attention", "Needs attention", "!", p.red),
        ("within_tolerance", "Within tolerance", "~", p.cyan),
    ]
    if show_unchanged:
        sections.append(("unchanged", "Unchanged", "=", p.dim))

    groups = data.get("groups") or {}
    any_shown = False

    for bucket, title, symbol, paint in sections:
        bucket_items = groups.get(bucket) or []
        if not bucket_items:
            continue
        any_shown = True
        lines.append("")
        lines.append(paint(f"{title} ({len(bucket_items)}):"))
        for item in bucket_items:
            kind_badge = p.dim(f"[{item.get('kind', 'screen')}]")
            detail = _format_item_detail(item)
            suffix = f"  {p.dim(detail)}" if detail else ""
            lines.append(f"  {paint(symbol)} {item['key']} {kind_badge}{suffix}")

    lines.append("")
    summary_parts = []
    for bucket, label in (
        ("modified", "modified"),
        ("added", "added"),
        ("removed", "removed"),
        ("missing", "missing"),
        ("attention", "attention"),
        ("within_tolerance", "within tolerance"),
        ("unchanged", "unchanged"),
    ):
        n = counts.get(bucket, 0)
        if n:
            summary_parts.append(f"{n} {label}")

    if data.get("clean"):
        unchanged = counts.get("unchanged", 0)
        tol = counts.get("within_tolerance", 0)
        clean_note = f"Visual workspace clean ({unchanged} unchanged"
        if tol:
            clean_note += f", {tol} within tolerance"
        clean_note += ")."
        lines.append(p.green(clean_note))
    else:
        lines.append(p.bold("Summary: ") + ", ".join(summary_parts))
        hints: List[str] = []
        if counts.get("modified", 0) or counts.get("added", 0) or counts.get("within_tolerance", 0):
            hints.append(f"{p.cyan('framediff ui')} to inspect visually")
            hints.append(f"{p.cyan('framediff approve --all')} to accept as baseline")
        elif counts.get("removed", 0) or counts.get("missing", 0) or counts.get("attention", 0):
            hints.append(f"{p.cyan('framediff ui')} to review")
        if hints:
            lines.append(p.dim("Next: ") + " · ".join(hints))

    return "\n".join(lines)


def format_init(data: Dict[str, Any], *, color: Optional[bool] = None) -> str:
    """Format `framediff init` output for interactive terminals."""
    p = Palette(use_color(color))
    lines: List[str] = []
    detected = data.get("detected") or {}

    if data.get("migrated_from"):
        lines.append(p.green(f"Migrated {data['migrated_from']} → framediff.json"))
    elif data.get("created"):
        lines.append(p.green("Initialized FrameDiff project"))
    else:
        lines.append(p.green("FrameDiff project is ready"))

    lines.append(f"  Project:  {p.bold(str(data.get('project', 'default')))}")
    lines.append(f"  Detected: {detected.get('label', 'Generic project')} (mode: {data.get('mode', 'folder')})")
    lines.append(f"  Config:   {data.get('config_path')}")
    lines.append(f"  Storage:  {data.get('storage')}")

    next_steps = data.get("next_steps") or []
    if next_steps:
        lines.append("")
        lines.append(p.bold("Next steps:"))
        for i, step in enumerate(next_steps, start=1):
            lines.append(f"  {i}. {step}")

    return "\n".join(lines)


def format_snapshot(data: Dict[str, Any], *, color: Optional[bool] = None) -> str:
    """Format `framediff snapshot` output including embedded status summary."""
    p = Palette(use_color(color))
    captured = data.get("captured") or []
    retired = data.get("retired") or []
    parts = [f"Captured {len(captured)} visual{'s' if len(captured) != 1 else ''}"]
    if retired:
        parts.append(f"retired {len(retired)}")
    if data.get("replay_path"):
        parts.append("updated replay routes")
    header = p.green(" · ".join(parts))

    status = data.get("status")
    if status:
        return header + "\n" + format_status(status, color=color)
    return header


def format_approve(data: Dict[str, Any], *, color: Optional[bool] = None) -> str:
    """Format `framediff approve` output."""
    p = Palette(use_color(color))
    lines: List[str] = []

    if data.get("retired"):
        ret = data["retired"]
        lines.append(p.yellow(f"Retired {ret['key']} on branch {data.get('branch') or 'local'}"))
    else:
        approved = data.get("approved") or []
        skipped = data.get("skipped") or []
        branch = data.get("branch") or "local"
        if approved:
            lines.append(p.green(f"Approved {len(approved)} visual{'s' if len(approved) != 1 else ''} on branch {branch}:"))
            for item in approved:
                lines.append(f"  {p.green('✓')} {item['key']} {p.dim('(' + item['action'] + ')')}")
        else:
            lines.append(p.dim("No visuals needed approval."))
        if skipped:
            lines.append(p.dim(f"Already approved: {', '.join(skipped)}"))

    status = data.get("status")
    if status:
        lines.append("")
        lines.append(format_status(status, color=color))
    return "\n".join(lines)


def format_diff(data: Dict[str, Any], *, color: Optional[bool] = None) -> str:
    """Format `framediff diff --human` output for single-subject or summary diff."""
    p = Palette(use_color(color))
    lines: List[str] = []

    if "items" in data and isinstance(data["items"], list):
        rev = _short_rev(data.get("revision"))
        checked = data.get("checked", len(data["items"]))
        lines.append(p.bold(f"Diff at rev {rev} ({checked} checked)"))
        if not data["items"]:
            lines.append(p.green("No visual changes detected."))
            return "\n".join(lines)
        for item in data["items"]:
            st = item.get("status", "unknown")
            paint = p.yellow if st == "changed" else (p.green if st in ("new", "added") else p.dim)
            label = item.get("label") or item.get("key") or item.get("subject")
            padded = st.upper().ljust(12)
            lines.append(f"  {paint(padded)} {label}")
        return "\n".join(lines)

    subject = data.get("subject") or "subject"
    status = data.get("status") or "unknown"
    lines.append(p.bold(f"Subject {subject} · {status}"))
    if data.get("reason"):
        lines.append(f"  Reason: {data['reason']}")
    pixels = data.get("pixels") or {}
    if pixels:
        ratio = pixels.get("changed_ratio")
        ssim = pixels.get("global_luminance_ssim")
        changed_px = pixels.get("changed_pixels")
        parts = []
        if ratio is not None:
            parts.append(f"{float(ratio) * 100:.2f}% changed")
        if changed_px is not None:
            parts.append(f"{changed_px} px")
        if ssim is not None:
            parts.append(f"SSIM {float(ssim):.4f}")
        if parts:
            lines.append("  Pixels: " + " · ".join(parts))
        if pixels.get("within_tolerance"):
            lines.append(p.cyan("  Policy: within tolerance"))
    return "\n".join(lines)


def format_refresh(data: dict, elapsed: float, error: str | None) -> str:
    p = Palette(use_color())
    summary = [f"{len(data['captures'])} captured"]
    if data["failed_scenarios"]:
        summary.append(f"{len(data['failed_scenarios'])} failed")
    if "indexed_assets" in data:
        summary.append(f"{data['indexed_assets']} assets")
    if "journeys" in data:
        summary.append(f"{data['journeys']} journeys, {data['replay_views']} views")
    title = p.red(error) if error else p.green("Refresh complete")
    lines = [f"{title} {p.dim(f'({elapsed:.1f}s)')}", "  " + " · ".join(summary)]
    if data.get("revision"):
        lines.append(f"  Revision {_short_rev(data['revision'])}")
    return "\n".join(lines)


def format_skill_sync(data: dict) -> str:
    p = Palette(use_color())
    lines = []
    if data.get("updated"):
        lines.append(p.green(f"Updated FrameDiff {data['previous_version']} → {data['version']}"))
    elif "version" in data:
        lines.append(f"FrameDiff {data['version']} is up to date")
    if not data["skills"]:
        lines.append("No supported agents detected. Run framediff --install AGENT to select one.")
    for agent, result in data["skills"].items():
        status = result["status"]
        label = p.red(status) if status == "error" else p.green(status)
        detail = " · ".join(result[key] for key in ("path", "error") if key in result)
        lines.append(f"  {agent:<11} {label}  {detail}")
    return "\n".join(lines)
