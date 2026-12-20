"""FFmpeg x11grab acquisition for an explicitly selected X display or window."""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
import os
import re
import selectors
import stat
import shutil
import subprocess
import sys
import time

from .capture_session import Marks, Target, ffmpeg_encoders
from .history_media import passthrough_flags


_MAX_RECORDING_SECONDS = 30 * 60
_MAX_RECORDING_BYTES = 8 * 1024**3
_DISK_RESERVE_BYTES = 512 * 1024**2


def query(*args, timeout=5):
    try:
        result = subprocess.run(args, capture_output=True, text=True, timeout=timeout,
                                env={**os.environ, "LC_ALL": "C"})
    except subprocess.TimeoutExpired as exc:
        raise ValueError(f"{args[0]} timed out querying the selected X display") from exc
    if result.returncode:
        raise ValueError(result.stderr.strip() or f"{args[0]} could not query the selected X display")
    return result.stdout


def monitors(display):
    output = query("xrandr", "--display", display, "--listactivemonitors")
    found = {}
    for line in output.splitlines():
        match = re.match(r"\s*\d+:\s+[+*]*(\S+)\s+(\d+)/\d+x(\d+)/\d+([+-]\d+)([+-]\d+)", line)
        if match:
            found[match[1]] = tuple(int(value) for value in match.groups()[1:])
    return found


def geometry(display, target):
    if target.kind == "monitor":
        found = monitors(display)
        name = target.monitor or (next(iter(found)) if len(found) == 1 else None)
        if name not in found:
            raise ValueError(f"Select --monitor NAME from active X11 monitors: {list(found)}")
        return found[name]
    selector = ["-id", str(target.window_id)] if target.kind == "window" else ["-root"]
    info = query("xwininfo", "-display", display, *selector)
    if not re.search(r"Map State:\s*IsViewable", info):
        raise ValueError("Selected X11 target is no longer viewable")
    size = [re.search(rf"^\s*{field}:\s*(\d+)", info, re.M) for field in ("Width", "Height")]
    if not all(size):
        raise ValueError("Could not measure the selected X11 target")
    return int(size[0][1]), int(size[1][1]), 0, 0


class X11Provider:
    name = "x11"
    clock = "x11grab_realtime"
    stream_file = "stream.mkv"

    def capabilities(self, target):
        display = target.display or os.environ.get("DISPLAY")
        missing = [name for name in ("ffmpeg", "ffprobe", "xwininfo") if not shutil.which(name)]
        caps = dict(available=False, still=False, clip=False, targets=[], display=display, missing_programs=missing)
        if not display or "xwininfo" in missing or "ffmpeg" in missing:
            caps["error"] = "Set DISPLAY or --display and install the listed programs"
            return caps
        try:
            options = query("ffmpeg", "-hide_banner", "-h", "demuxer=x11grab")
            if "Demuxer x11grab" not in options:
                raise ValueError("FFmpeg was built without x11grab")
            width, height, _, _ = geometry(display, Target("screen"))
            encoders = ffmpeg_encoders()
            still = "png" in encoders
            clip = {"ffv1", "libx264"} <= encoders and "ffprobe" not in missing
            caps.update(available=still or clip, still=still, clip=clip, targets=["screen"],
                        screen_dimensions=[width, height],
                        missing_encoders=sorted({"png", "ffv1", "libx264"} - encoders))
            if "-window_id" in options:
                caps["targets"].append("window")
            if shutil.which("xrandr"):
                try:
                    found = monitors(display)
                    caps["monitors"] = list(found)
                    if found:
                        caps["targets"].append("monitor")
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    caps["monitor_error"] = str(exc)
        except (OSError, ValueError, subprocess.SubprocessError) as exc:
            caps["error"] = str(exc)
        return caps

    def acquire(self, stage, target, still):
        caps = self.capabilities(target)
        if not caps["still" if still else "clip"] or target.kind not in caps["targets"]:
            raise ValueError(f"X11 target unavailable: {caps}")
        display = caps["display"]
        size = geometry(display, target)
        width, height, x, y = size
        args = ["ffmpeg", "-hide_banner", "-nostats", "-xerror", "-f", "x11grab", "-framerate", "30",
                "-probesize", "32", "-video_size", f"{width}x{height}"]
        if target.kind == "window":
            args.extend(("-window_id", str(target.window_id)))
        args.extend(("-grab_x", str(x), "-grab_y", str(y), "-i", display, "-an"))
        if still:
            result = subprocess.run([*args, "-nostdin", "-loglevel", "error", "-frames:v", "1",
                                     str(stage / "still.png")], capture_output=True, text=True, timeout=15)
            if result.returncode:
                raise ValueError(f"X11 still capture failed: {result.stderr.strip()}")
            if geometry(display, target) != size:
                raise ValueError("X11 target resized during capture. Restart capture.")
            return dict(cancelled=False, pts_ns=[], marks=[])

        # Keep the input's wall-clock timestamps in showinfo, then reset the
        # encoded stream origin. Its millisecond ticks are verified at publication.
        limit = min(_MAX_RECORDING_BYTES, shutil.disk_usage(stage).free - _DISK_RESERVE_BYTES)
        if limit <= 0:
            raise ValueError("Insufficient staging space for X11 recording")
        args.extend(("-copyts", "-vf", "settb=1/1000000,showinfo=checksum=0,setpts=PTS-STARTPTS",
                     *passthrough_flags(), "-enc_time_base", "1:1000", "-c:v", "ffv1", "-fs", str(limit), "-t", str(_MAX_RECORDING_SECONDS),
                     str(stage / self.stream_file)))
        with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, bufsize=0) as proc:
            try:
                return watch_session(proc, sys.stdin.fileno(), lambda: geometry(display, target) == size)
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.communicate(timeout=3)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.communicate()


def watch_session(proc, command_fd, unchanged):
    commands, errors = bytearray(), bytearray()
    tail = deque(maxlen=8)
    times, marks = [], Marks()
    first_frame_deadline = time.monotonic() + 15
    check_at = time.monotonic() + 0.25
    stopping_at = None
    error_fd = proc.stderr.fileno()
    selector_type = selectors.PollSelector if stat.S_ISREG(os.fstat(command_fd).st_mode) else selectors.DefaultSelector
    with selector_type() as selector, ThreadPoolExecutor(max_workers=1) as executor:
        selector.register(error_fd, selectors.EVENT_READ)
        selector.register(command_fd, selectors.EVENT_READ)
        geometry_check = None
        while True:
            now = time.monotonic()
            if not times and now >= first_frame_deadline:
                raise ValueError("X11 target produced no frames in 15 seconds")
            if geometry_check is not None and geometry_check.done():
                if not geometry_check.result():
                    raise ValueError("X11 target resized during capture. Restart capture.")
                geometry_check = None
            if not stopping_at and geometry_check is None and now >= check_at:
                geometry_check = executor.submit(unchanged)
                check_at = now + 0.25
            if stopping_at and now - stopping_at > 10:
                raise ValueError("Timed out finalizing X11 capture")
            ready = {key.fd for key, _ in selector.select(0.25)}
            if error_fd in ready:
                chunk = os.read(error_fd, 65536)
                if not chunk:
                    break
                errors.extend(chunk)
                lines = errors.split(b"\n")
                errors[:] = lines.pop()
                for line in lines:
                    match = re.search(rb"showinfo.*?\bn:\s*(\d+)\s+pts:\s*(-?\d+)", line)
                    if match:
                        if int(match[1]) != len(times):
                            raise ValueError("X11 capture reported a discontinuous frame index")
                        if not times:
                            print("Recording selected X11 target. Enter mark/begin/end/still SUBJECT, stop or cancel.",
                                  file=sys.stderr, flush=True)
                        times.append(int(match[2]) * 1000)
                    elif line.strip():
                        tail.append(line.decode(errors="replace"))
            if command_fd in ready:
                chunk = os.read(command_fd, 65536)
                commands.extend(chunk)
                lines = commands.split(b"\n")
                commands[:] = lines.pop()
                if not chunk:
                    lines.extend((bytes(commands), b"cancel"))
                for line in lines:
                    try:
                        command = line.decode().strip()
                    except UnicodeDecodeError as exc:
                        raise ValueError("Recorder commands must be UTF-8") from exc
                    action = marks.command(command, len(times))
                    if action == "cancel":
                        return dict(cancelled=True, marks=[], pts_ns=[])
                    if action == "stop":
                        try:
                            proc.stdin.write(b"q\n")
                        except BrokenPipeError as exc:
                            raise ValueError("X11 stream closed before finalization") from exc
                        selector.unregister(command_fd)
                        stopping_at = time.monotonic()
                        break
        try:
            returncode = proc.wait(timeout=3)
        except subprocess.TimeoutExpired as exc:
            raise ValueError("Timed out finalizing X11 capture") from exc
        if returncode != 0 or not stopping_at:
            raise ValueError("X11 stream closed before finalization or reached its size or duration limit: " + "\n".join(tail))
        if (geometry_check is not None and not geometry_check.result()) or not unchanged():
            raise ValueError("X11 target resized during capture. Restart capture.")
    return dict(cancelled=False, marks=marks.marks, pts_ns=times)
