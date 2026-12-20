"""Publish a user-selected desktop stream through the normal capture and marking paths."""

import json
import os
from pathlib import Path
import subprocess
import shutil
import tempfile

from .capture_session import CaptureProvider, Target
from .contracts import CaptureManifest, FrameSelection, TimeSync
from .history import VisualHistory
from .history_media import passthrough_flags
from .history_models import Mark, Submission
from .media import build_frame_index, decode_frames, probe_media
from .process import run_managed
from .publication import publish_ingest
from .x11_provider import X11Provider


def helper(*args):
    python = os.environ.get("GOBS_DESKTOP_PYTHON", "/usr/bin/python3")
    result = run_managed([python, str(Path(__file__).with_name("wayland_helper.py")), *args],
                         stderr=None, timeout=None if args else 10)
    if not result.stdout.strip():
        raise ValueError(f"Wayland helper exited without a response (status {result.returncode})")
    data = json.loads(result.stdout)
    if result.returncode:
        raise ValueError(data.get("error", "Wayland helper failed"))
    return data


class WaylandProvider:
    name = "wayland"
    clock = "pipewire_presentation"
    stream_file = "stream.webm"

    def capabilities(self, target):
        try:
            return helper()
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            return dict(available=False, still=False, clip=False, targets=[], error=str(exc))

    def acquire(self, stage, target, still):
        return helper(str(stage), target.kind, *(["still"] if still else []))


def select_provider(args) -> CaptureProvider:
    name = getattr(args, "provider", "wayland")
    if name == "auto":
        session = os.environ.get("XDG_SESSION_TYPE")
        explicit_x11 = any(getattr(args, key, None) for key in ("window_id", "display", "monitor"))
        x11 = explicit_x11 or args.target == "screen" or session == "x11"
        if not session and os.environ.get("DISPLAY") and not os.environ.get("WAYLAND_DISPLAY"):
            x11 = True
        name = "x11" if x11 else "wayland"
    return X11Provider() if name == "x11" else WaylandProvider()


def capture_target(args, provider):
    raw_id = getattr(args, "window_id", None)
    monitor = getattr(args, "monitor", None)
    display = getattr(args, "display", None)
    if provider.name == "wayland" and (raw_id or display or monitor or args.target == "screen"):
        raise ValueError("Wayland selects a window or monitor through the portal picker")
    window_id = None
    if raw_id is not None:
        try:
            window_id = int(raw_id, 16 if raw_id.lower().startswith("0x") else 10)
        except ValueError as exc:
            raise ValueError("--window-id requires a decimal or 0x-prefixed X11 window ID") from exc
        if args.target != "window" or not 0 < window_id <= 0xffffffff:
            raise ValueError("--window-id requires --target window and a positive 32-bit X11 window ID")
    if monitor and args.target != "monitor":
        raise ValueError("--monitor requires --target monitor")
    if provider.name == "x11" and args.target == "window" and window_id is None and not args.capabilities:
        if getattr(args, "rev", None) or not os.isatty(0):
            raise ValueError("Choose an X11 window with --window-id ID")
        from .x11_provider import query
        import re
        import sys
        print("Click the game window to record", file=sys.stderr, flush=True)
        selection = query("xwininfo", "-display", display or os.environ.get("DISPLAY", ""), timeout=60)
        match = re.search(r"Window id: (0x[0-9a-fA-F]+)", selection)
        if not match or not int(match[1], 16):
            raise ValueError("Could not select window. Use --window-id ID")
        window_id = int(match[1], 16)
    return Target(args.target, display, window_id, monitor)


def prepare_video(stream, video, source_times):
    if any(b <= a for a, b in zip(source_times, source_times[1:])):
        raise ValueError("Capture source timestamps must increase between frames")
    size = probe_media(stream)
    # A 4:4:4 H.264 frame can represent odd window dimensions without padding.
    if not size["width"] or not size["height"]:
        raise ValueError("Capture stream has no measurable video dimensions")
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found on system PATH")
    pixel_format = "yuv444p" if size["width"] % 2 or size["height"] % 2 else "yuv420p"
    subprocess.run([ffmpeg, "-nostdin", "-loglevel", "error", "-i", str(Path(stream).resolve()), "-c:v", "libx264",
                    "-pix_fmt", pixel_format, *passthrough_flags(), "-enc_time_base", "1:1000", str(Path(video).resolve())],
                   check=True, timeout=300, capture_output=True, text=True)
    index = build_frame_index(video)
    if index.frame_count != len(source_times):
        raise ValueError("Encoded frames differ from measured source frames")
    encoded_times = [index.relative_ms_for_ordinal(f.ordinal) for f in index.frames]
    if any(b <= a for a, b in zip(encoded_times, encoded_times[1:])):
        raise ValueError("Encoded timestamps cannot distinguish consecutive frames")
    # WebM stores millisecond ticks. Rounding both the origin and a sample
    # can change the relative time by at most one tick.
    if any(abs((pts - source_times[0]) / 1_000_000 - at) > 1 for pts, at in zip(source_times, encoded_times)):
        raise ValueError("Encoded timeline differs from measured source timestamps")
    return index


def record(args, config, store, catalog):
    provider = select_provider(args)
    target = capture_target(args, provider)
    quick_still = getattr(args, "still", None)
    if quick_still is not None and not quick_still.strip():
        raise ValueError("--still requires a subject key")
    if args.capabilities:
        return dict(provider=provider.name, clock=provider.clock, audio=False,
                    formats=dict(still="image/png", clip="video/mp4"), **provider.capabilities(target))
    options = dict(revision=args.rev)
    if not args.rev:
        from .history_cli import git_build, git
        try:
            git(args.root, "rev-parse", "--verify", "HEAD")
        except (FileNotFoundError, subprocess.CalledProcessError):
            options = dict(revision=store.generate_capture_id(), branch="local")
            with catalog._get_connection() as conn:
                parent = conn.execute("SELECT rev FROM vh_refs WHERE project=? AND kind='branch' AND name='local'",
                                      (config.project_id,)).fetchone()
                if parent:
                    options["parents"] = [parent[0]]
        else:
            build, branch = git_build(args.root, store.base_dir)
            commit, dirty = build["commit"], build["dirty_digest"]
            parents = [commit] if dirty else build["parents"]
            options = dict(revision=f"{commit}-dirty-{dirty}" if dirty else commit,
                           parents=parents, build=build, branch=branch)
            if len(parents) > 1:
                options["map_parent"] = parents[0]

    def publish_marks(marks):
        history = VisualHistory(store, catalog, config.project_id)
        declarations = []
        ancestors = None
        if not args.rev:
            from .history_cli import git_ancestors
            declarations = [dict(op="ensure_screen", key=name, kind="screen")
                            for name in dict.fromkeys(mark.subject for mark in marks)]
            if options.get("build"):
                def ancestors(indexed):
                    return git_ancestors(args.root, options["build"], submission, indexed)
        submission = Submission(**options, subjects=declarations, observations=marks)
        return history.apply(submission, stage, git_ancestors=ancestors)

    with tempfile.TemporaryDirectory(dir=store.staging_dir) as temp:
        stage = Path(temp)
        report = provider.acquire(stage, target, bool(quick_still))
        if report["cancelled"] or (not quick_still and not report["pts_ns"]):
            return dict(cancelled=True, observations=[])
        provider_id = "wayland-screencast" if provider.name == "wayland" else "x11grab"
        provenance = dict(provider=provider_id, target=target.kind, clock=provider.clock)
        if target.window_id is not None:
            provenance["window_id"] = target.window_id
        if target.monitor:
            provenance["monitor"] = target.monitor
        if quick_still:
            mark = Mark(subject=quick_still, file=str(stage / "still.png"),
                        method=f"{provider.name}_still", provenance=provenance)
            return publish_marks([mark])
        stream, video = stage / provider.stream_file, stage / "video.mp4"
        index = prepare_video(stream, video, report["pts_ns"])
        capture = store.generate_capture_id()
        manifest = CaptureManifest(capture_id=capture, project_id=config.project_id,
                                   time_sync=TimeSync(event_clock="video_relative"),
                                   metadata=dict(provenance, revision=options["revision"], branch=options.get("branch")),
                                   build=options.get("build", {}).get("commit"),
                                   frames=[dict(frame_index=f.ordinal, source_pts_ns=pts,
                                                encoded_pts_ms=index.relative_ms_for_ordinal(f.ordinal))
                                           for f, pts in zip(index.frames, report["pts_ns"])])
        marks, events = [], []
        still_index = build_frame_index(stream) if any(m.get("still") for m in report["marks"]) else None
        for m in report["marks"]:
            ordinal = m["frame"]
            at = index.relative_ms_for_ordinal(ordinal)
            events.append(dict(event=m["subject"], timestamp_ms=round(at), source_pts_ns=report["pts_ns"][ordinal],
                               frame_index=ordinal))
            if m.get("still"):
                still = stage / f"still-{ordinal}.png"
                source_ms = still_index.relative_ms_for_ordinal(ordinal)
                selection = FrameSelection(identity=still_index.frames[ordinal], requested_ms=source_ms,
                                           actual_ms=source_ms)
                decode_frames(stream, [(selection, still)])
                marks.append(Mark(subject=m["subject"], file=str(still), method=f"{provider.name}_still", run=capture,
                                  setup=f"Frame {ordinal} of {capture}"))
            else:
                end = None
                if "end" in m:
                    next_frame = m["end"] + 1
                    end = (index.relative_ms_for_ordinal(next_frame) if next_frame < index.frame_count
                           else probe_media(video)["duration_ms"])
                marks.append(Mark(subject=m["subject"], capture=capture, at_ms=at, end_ms=end,
                                  method=f"{provider.name}_mark"))
        events_path = stage / "events.jsonl"
        events_path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
        publish_ingest(store, catalog, video, manifest, events_path=events_path)
        if not marks and not args.rev:
            marks.append(Mark(subject="recording", capture=capture, at_ms=0, method=f"{provider.name}_mark"))
        try:
            receipt = publish_marks(marks)
        except ValueError as exc:
            raise ValueError(f"Recording saved as {capture}. Could not apply marks: {exc}") from exc
        return dict(capture=capture, **receipt)
