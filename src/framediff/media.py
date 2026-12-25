"""Media operations using FFmpeg, ffprobe, and Pillow.

All subprocess calls pass argument lists directly with shell=False and bounded timeouts.
"""

from __future__ import annotations

from array import array
from collections import OrderedDict
import hashlib
import json
import logging
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import NamedTemporaryFile, TemporaryDirectory, TemporaryFile
from threading import Event, Lock, Timer
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps
from pydantic import BaseModel, Field

from framediff.contracts import FrameIdentity, FrameSelection, SelectionError

logger = logging.getLogger(__name__)

DEFAULT_SUBPROCESS_TIMEOUT: float = 60.0

# In-memory cache for frame indices keyed by (video_sha256, decoder_version)
_FRAME_INDEX_CACHE: OrderedDict[Tuple[str, str], FrameIndex] = OrderedDict()
_FRAME_INDEX_LOCK = Lock()
_MAX_CACHED_INDICES = 32
_MAX_CACHED_FRAMES = 250_000
_MAX_DISK_INDEX_FRAMES = 20_000

_SHOWINFO_REGEX = re.compile(r"\[showinfo@sel_(\d+)[^\]]*\]\s+.*?\bpts:\s*(-?\d+)")


def compute_file_hash(path: Path | str) -> str:
    """Compute sha256 checksum of a file."""
    hasher = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


_DECODER_VERSION_CACHE: Dict[str, str] = {}
_DECODER_VERSION_LOCK = Lock()


def get_decoder_version(timeout: float = 10.0) -> str:
    """Return the FFmpeg decoder version string."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        return "ffmpeg-unknown"
    with _DECODER_VERSION_LOCK:
        cached = _DECODER_VERSION_CACHE.get(ffmpeg_path)
    if cached is not None:
        return cached
    try:
        res = subprocess.run(
            [ffmpeg_path, "-version"],
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
        if res.returncode == 0 and res.stdout:
            version = res.stdout.splitlines()[0].strip()
            with _DECODER_VERSION_LOCK:
                _DECODER_VERSION_CACHE[ffmpeg_path] = version
            return version
    except Exception as e:
        logger.warning("Failed to get ffmpeg version: %s", e)
    return "ffmpeg-unknown"


def check_ffmpeg(timeout: float = 10.0) -> Dict[str, Any]:
    """Check FFmpeg and ffprobe availability and version."""
    ffmpeg_path = shutil.which("ffmpeg")
    ffprobe_path = shutil.which("ffprobe")
    details: Dict[str, Any] = {
        "ffmpeg_available": bool(ffmpeg_path),
        "ffmpeg_path": ffmpeg_path,
        "ffprobe_available": bool(ffprobe_path),
        "ffprobe_path": ffprobe_path,
        "ffmpeg_version": None,
        "ffprobe_version": None,
    }

    if ffmpeg_path:
        try:
            res = subprocess.run(
                [ffmpeg_path, "-version"],
                capture_output=True,
                text=True,
                check=False,
                timeout=timeout,
            )
            if res.returncode == 0:
                first_line = res.stdout.splitlines()[0] if res.stdout else ""
                details["ffmpeg_version"] = first_line
        except Exception as e:
            logger.warning("Failed to get ffmpeg version: %s", e)

    if ffprobe_path:
        try:
            res = subprocess.run(
                [ffprobe_path, "-version"],
                capture_output=True,
                text=True,
                check=False,
                timeout=timeout,
            )
            if res.returncode == 0:
                first_line = res.stdout.splitlines()[0] if res.stdout else ""
                details["ffprobe_version"] = first_line
        except Exception as e:
            logger.warning("Failed to get ffprobe version: %s", e)

    return details


def probe_media(file_path: Path | str, timeout: float = DEFAULT_SUBPROCESS_TIMEOUT) -> Dict[str, Any]:
    """Probe media file with ffprobe and return parsed streams and format info."""
    file_path = Path(file_path).resolve()
    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path:
        raise RuntimeError("ffprobe not found on system PATH")

    cmd = [
        ffprobe_path,
        "-v",
        "error",
        "-show_format",
        "-show_streams",
        "-print_format",
        "json",
        str(file_path),
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"ffprobe timed out after {timeout}s: {' '.join(cmd)}") from e

    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed ({result.returncode}): {result.stderr.strip()}")

    data = json.loads(result.stdout)
    fmt = data.get("format", {})
    streams = data.get("streams", [])
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    duration_s = 0.0
    for entry in (fmt, video_stream or audio_stream or {}):
        try:
            seconds = float(entry.get("duration", 0))
        except (ValueError, TypeError):
            continue
        if math.isfinite(seconds) and seconds > 0:
            duration_s = seconds
            break

    width = int(video_stream.get("width")) if video_stream and video_stream.get("width") else None
    height = int(video_stream.get("height")) if video_stream and video_stream.get("height") else None

    fps = 0.0
    if video_stream:
        rotation = next((side["rotation"] for side in video_stream.get("side_data_list", [])
                         if "rotation" in side), video_stream.get("tags", {}).get("rotate", 0))
        try:
            if math.isclose(float(rotation) % 180, 90, abs_tol=0.5):
                width, height = height, width
        except (TypeError, ValueError):
            pass
        r_frame_rate = video_stream.get("r_frame_rate", "")
        if "/" in r_frame_rate:
            num, den = r_frame_rate.split("/", 1)
            try:
                den_f = float(den)
                if den_f > 0:
                    fps = float(num) / den_f
            except (ValueError, ZeroDivisionError):
                pass

    duration_ms = math.ceil(duration_s * 1000)
    if not duration_ms and video_stream:
        try:
            index = build_frame_index(file_path, timeout=timeout)
        except (OSError, ValueError, RuntimeError):
            pass
        else:
            # shortcut: estimate final-frame duration from nominal FPS, use packet durations for exact final-frame timing.
            duration_ms = math.ceil(index.duration_ms + (1000 / fps if fps > 0 else 1))
    return {
        "path": str(file_path),
        "duration_ms": duration_ms,
        "width": width,
        "height": height,
        "fps": fps,
        "has_video": video_stream is not None,
        "has_audio": audio_stream is not None,
        "format_name": fmt.get("format_name"),
        "video_codec": video_stream.get("codec_name") if video_stream else None,
        "audio_codec": audio_stream.get("codec_name") if audio_stream else None,
    }


# ---------------------------------------------------------------------------
# Timeline and Frame Indexing
# ---------------------------------------------------------------------------

class FrameIndex(BaseModel):
    """Index of video frames in presentation order with integer PTS and rational time base."""

    video_sha256: str
    decoder_version: str
    time_base: Tuple[int, int]
    frames: List[FrameIdentity] = Field(default_factory=list)
    video_path: Optional[str] = None

    @property
    def frame_count(self) -> int:
        return len(self.frames)

    @property
    def first_pts(self) -> int:
        if not self.frames:
            raise ValueError("Empty frame index")
        return self.frames[0].pts

    @property
    def last_pts(self) -> int:
        if not self.frames:
            raise ValueError("Empty frame index")
        return self.frames[-1].pts

    @property
    def duration_ms(self) -> float:
        if len(self.frames) <= 1:
            return 0.0
        num, den = self.time_base
        return (self.last_pts - self.first_pts) * 1000.0 * num / den

    def pts_to_relative_ms(self, pts: int) -> float:
        """Convert presentation timestamp to milliseconds relative to the first presented frame."""
        num, den = self.time_base
        return (pts - self.first_pts) * 1000.0 * num / den

    def relative_ms_for_ordinal(self, ordinal: int) -> float:
        """Return relative timestamp in milliseconds for a frame ordinal."""
        if ordinal < 0 or ordinal >= len(self.frames):
            raise IndexError(f"Ordinal {ordinal} out of range [0, {len(self.frames)})")
        return self.pts_to_relative_ms(self.frames[ordinal].pts)


def build_frame_index(
    video_path: Path | str,
    cache_dir: Optional[Path | str] = None,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> FrameIndex:
    """Build a per-video frame index keyed by video SHA-256 and decoder version.

    Records frames in presentation order with integer PTS and rational time base.
    """
    video_path = Path(video_path).resolve()
    if not video_path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")

    video_sha256 = compute_file_hash(video_path)
    decoder_version = get_decoder_version()
    cache_key = (video_sha256, decoder_version)

    cache_file = None
    if cache_dir is not None:
        cache_dir_p = Path(cache_dir).resolve()
        cache_dir_p.mkdir(parents=True, exist_ok=True)
        dec_slug = hashlib.sha256(decoder_version.encode("utf-8")).hexdigest()[:16]
        cache_file = cache_dir_p / f"{video_sha256}_{dec_slug}.json"

    with _FRAME_INDEX_LOCK:
        cached = _FRAME_INDEX_CACHE.get(cache_key)
        if cached is not None:
            _FRAME_INDEX_CACHE.move_to_end(cache_key)
    if cached is not None:
        index = cached.model_copy(update={"video_path": str(video_path)})
        if cache_file is not None and not cache_file.is_file():
            _write_index(cache_file, index)
        return index

    if cache_file is not None and not cache_file.is_symlink():
        try:
            if cache_file.stat().st_size <= 16 * 1024 * 1024:
                index = FrameIndex.model_validate_json(cache_file.read_bytes())
                if (index.video_sha256, index.decoder_version) == cache_key:
                    _remember_index(cache_key, index)
                    return index.model_copy(update={"video_path": str(video_path)})
        except FileNotFoundError:
            pass
        except (OSError, ValueError) as exc:
            logger.warning("Invalid frame index cache %s: %s", cache_file, exc)

    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path:
        raise RuntimeError("ffprobe not found on system PATH")

    def _probe_timestamps(*, packet_only: bool) -> tuple[str | None, array | None]:
        entries = (
            "stream=time_base:packet=pts,flags"
            if packet_only
            else "stream=time_base:frame=pts,pkt_pts,best_effort_timestamp"
        )
        cmd = [
            ffprobe_path, "-v", "error", "-select_streams", "v:0",
            "-show_entries", entries, "-of", "compact", str(video_path),
        ]
        found = array("q")
        tb_str = None
        fallback = False
        with TemporaryFile(mode="w+t", encoding="utf-8", errors="replace") as errors:
            with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=errors, text=True, encoding="utf-8",
                                  errors="replace") as proc:
                timed_out = Event()

                def kill_on_timeout():
                    if proc.poll() is None:
                        timed_out.set()
                        proc.kill()

                timer = Timer(timeout, kill_on_timeout)
                timer.start()
                try:
                    for line in proc.stdout:
                        section, _, fields = line.strip().partition("|")
                        if section == "stream":
                            for field in fields.split("|"):
                                if field.startswith("time_base="):
                                    tb_str = field.split("=", 1)[1]
                        elif packet_only and section == "packet":
                            pts = None
                            flags = ""
                            for field in fields.split("|"):
                                if field.startswith("pts="):
                                    pts = field.split("=", 1)[1]
                                elif field.startswith("flags="):
                                    flags = field.split("=", 1)[1]
                            if pts in (None, "", "N/A") or "D" in flags or "C" in flags:
                                fallback = True
                                continue
                            found.append(int(pts))
                        elif not packet_only and section == "frame":
                            values = dict(field.split("=", 1) for field in fields.split("|") if "=" in field)
                            pts = next((values[key] for key in ("pts", "best_effort_timestamp", "pkt_pts")
                                        if values.get(key) not in (None, "N/A")), None)
                            if pts is None:
                                raise RuntimeError(f"Frame {len(found)} has no valid PTS in {video_path}")
                            found.append(int(pts))
                    result = proc.wait()
                except BaseException:
                    proc.kill()
                    raise
                finally:
                    timer.cancel()
                    timer.join()
            if timed_out.is_set():
                raise TimeoutError(f"ffprobe frame indexing timed out after {timeout}s: {video_path}")
            if result:
                errors.seek(0, os.SEEK_END)
                errors.seek(max(0, errors.tell() - 4096))
                raise RuntimeError(f"ffprobe frame indexing failed ({result}): {errors.read().strip()}")
        if packet_only:
            if fallback or not found or not tb_str:
                return tb_str, None
            ordered = sorted(found)
            if any(ordered[i] == ordered[i - 1] for i in range(1, len(ordered))):
                return tb_str, None
            return tb_str, array("q", ordered)
        return tb_str, found

    time_base, timestamps = _probe_timestamps(packet_only=True)
    if timestamps is None:
        time_base, timestamps = _probe_timestamps(packet_only=False)

    if not timestamps:
        raise RuntimeError(f"No video frames found in {video_path}")
    try:
        numerator, denominator = map(int, (time_base or "").split("/", 1))
        if numerator <= 0 or denominator <= 0:
            raise ValueError("non-positive time base")
    except ValueError as exc:
        raise RuntimeError(f"Video has no valid stream time base: {video_path}") from exc
    tb = numerator, denominator
    frames = [FrameIdentity(video_sha256=video_sha256, decoder_version=decoder_version, ordinal=ordinal,
                            pts=pts, time_base=tb) for ordinal, pts in enumerate(timestamps)]

    index = FrameIndex(
        video_sha256=video_sha256,
        decoder_version=decoder_version,
        time_base=tb,
        frames=frames,
        video_path=str(video_path),
    )

    if cache_file is not None:
        _write_index(cache_file, index)
    _remember_index(cache_key, index)
    return index


def _remember_index(key: tuple[str, str], index: FrameIndex) -> None:
    if index.frame_count > _MAX_CACHED_FRAMES:
        return
    with _FRAME_INDEX_LOCK:
        _FRAME_INDEX_CACHE[key] = index
        _FRAME_INDEX_CACHE.move_to_end(key)
        while (len(_FRAME_INDEX_CACHE) > _MAX_CACHED_INDICES
               or sum(item.frame_count for item in _FRAME_INDEX_CACHE.values()) > _MAX_CACHED_FRAMES):
            _FRAME_INDEX_CACHE.popitem(last=False)


def _write_index(path: Path, index: FrameIndex) -> None:
    if index.frame_count > _MAX_DISK_INDEX_FRAMES:
        return
    temp_path = None
    try:
        with NamedTemporaryFile(dir=path.parent, prefix=".frame-index-", delete=False) as stream:
            temp_path = Path(stream.name)
            stream.write(index.model_dump_json().encode("utf-8"))
        temp_path.replace(path)
    except OSError as exc:
        logger.warning("Failed to save frame index cache to %s: %s", path, exc)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)


def select_frame(index: FrameIndex, at_ms: float | int) -> FrameSelection:
    """Select the first presented frame at or after at_ms, measured relative to the first presented frame.

    Raises SelectionError("frame_out_of_range", ...) if at_ms is outside the available frame range.
    """
    if not index.frames:
        raise SelectionError(
            "frame_out_of_range",
            "Frame index contains no video frames",
            requested_ms=float(at_ms),
            available_range_ms=(0.0, 0.0),
        )

    req_ms = float(at_ms)
    first_pts = index.frames[0].pts
    last_pts = index.frames[-1].pts
    num, den = index.time_base
    max_ms = (last_pts - first_pts) * 1000.0 * num / den

    # Range is [0.0, max_ms]
    if not math.isfinite(req_ms) or not 0 <= req_ms <= max_ms:
        raise SelectionError(
            "frame_out_of_range",
            f"Requested timestamp {req_ms:.2f} ms is outside available range [0.0, {max_ms:.2f}] ms",
            requested_ms=req_ms if math.isfinite(req_ms) else str(req_ms),
            available_range_ms=(0.0, max_ms),
        )

    for frame in index.frames:
        actual_ms = (frame.pts - first_pts) * 1000.0 * num / den
        if actual_ms >= req_ms:
            return FrameSelection(
                identity=frame,
                requested_ms=req_ms,
                actual_ms=actual_ms,
            )

    # Boundary fallback
    last_frame = index.frames[-1]
    last_actual_ms = (last_frame.pts - first_pts) * 1000.0 * num / den
    return FrameSelection(
        identity=last_frame,
        requested_ms=req_ms,
        actual_ms=last_actual_ms,
    )


def decode_frames(
    video_path: Path | str,
    selections_and_paths: Sequence[Tuple[FrameSelection, Path | str]],
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> List[Dict[str, Any]]:
    """Accept (FrameSelection, Path) pairs in caller order and decode their ordinals in one FFmpeg invocation.

    Checks the source and decoder identity, then verifies PTS from the same decode
    that writes the PNG. Preserves existing extract_frame keys and includes 'frame'
    with the serialized selection.
    """
    if not selections_and_paths:
        return []

    video_path = Path(video_path).resolve()
    if not video_path.is_file():
        raise FileNotFoundError(f"Video file not found: {video_path}")

    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("ffmpeg not found on system PATH")

    sha, decoder = compute_file_hash(video_path), get_decoder_version()
    for selection, _ in selections_and_paths:
        if selection.identity.video_sha256 != sha or selection.identity.decoder_version != decoder:
            raise SelectionError("frame_identity_mismatch", "Frame selection belongs to a different video or decoder")

    for _, out_p in selections_and_paths:
        Path(out_p).parent.mkdir(parents=True, exist_ok=True)

    from .history_media import passthrough_flags

    n_sel = len(selections_and_paths)

    def decode(seek_seconds=None):
        filters = []
        if n_sel > 1:
            labels = "".join(f"[s{i}]" for i in range(n_sel))
            filters.append(f"[0:v:0]split={n_sel}{labels}")
        seek_args = [] if seek_seconds is None else ["-seek_timestamp", "1", "-ss", f"{seek_seconds:.6f}"]
        for i, (selection, _) in enumerate(selections_and_paths):
            source = f"s{i}" if n_sel > 1 else "0:v:0"
            identity = selection.identity
            match = f"n,{identity.ordinal}" if seek_seconds is None else f"pts,{identity.pts}"
            filters.append(f"[{source}]select='eq({match})',showinfo@sel_{i}[v{i}]")
        cmd = [ffmpeg_path, "-nostdin", "-y", "-copyts", *seek_args, "-i", str(video_path),
               "-filter_complex", ";".join(filters)]
        for i, (_, output) in enumerate(selections_and_paths):
            output = Path(output).resolve()
            cmd.extend(["-map", f"[v{i}]", "-vframes", "1", "-q:v", "2", *passthrough_flags(), "-update", "1",
                        *(["-pix_fmt", "rgba"] if output.suffix.lower() == ".png" else []), str(output)])
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            raise TimeoutError(f"FFmpeg frame decode timed out after {timeout}s: {video_path}") from exc
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg frame decode failed ({res.returncode}): {res.stderr.strip()}")
        return {int(match[1]): int(match[2]) for match in _SHOWINFO_REGEX.finditer(res.stderr)}

    with _FRAME_INDEX_LOCK:
        index = _FRAME_INDEX_CACHE.get((sha, decoder))
    target_pts = {sel.identity.pts for sel, _ in selections_and_paths}
    logged_pts = {}
    if index is not None and min(sel.actual_ms for sel, _ in selections_and_paths) > 2_000:
        # Ordinal fallback preserves identity for duplicate timestamps and inaccurate container seeks.
        if sum(frame.pts in target_pts for frame in index.frames) == len(target_pts) and all(
            0 <= sel.identity.ordinal < index.frame_count and index.frames[sel.identity.ordinal] == sel.identity
            for sel, _ in selections_and_paths
        ):
            num, den = index.time_base
            seek_seconds = min(target_pts) * num / den - 0.25
            if seek_seconds > 0:
                try:
                    logged_pts = decode(seek_seconds)
                except RuntimeError:
                    logger.debug("Timestamp seek failed for %s; decoding by ordinal", video_path, exc_info=True)
    if any(logged_pts.get(i) != sel.identity.pts or not Path(path).is_file()
           for i, (sel, path) in enumerate(selections_and_paths)):
        logged_pts = decode()

    results: List[Dict[str, Any]] = []
    for i, (sel, out_p) in enumerate(selections_and_paths):
        out_path = Path(out_p).resolve()
        if not out_path.is_file():
            raise RuntimeError(
                f"Failed to decode frame for selection {i} (ordinal {sel.identity.ordinal}): output file {out_path} not created"
            )

        if i not in logged_pts:
            raise RuntimeError(
                f"No showinfo PTS logged for selection {i} (target ordinal {sel.identity.ordinal})"
            )

        actual_pts = logged_pts[i]
        if actual_pts != sel.identity.pts:
            raise RuntimeError(
                f"Decoded frame PTS mismatch for selection {i}: expected PTS {sel.identity.pts}, got {actual_pts} from showinfo"
            )

        with Image.open(out_path) as img:
            width, height = img.size

        content_hash = compute_file_hash(out_path)
        req_ts = (
            int(round(sel.requested_ms))
            if isinstance(sel.requested_ms, int) or sel.requested_ms.is_integer()
            else sel.requested_ms
        )

        results.append(
            {
                "path": str(out_path),
                "timestamp_ms": int(round(sel.actual_ms)),
                "requested_timestamp_ms": req_ts,
                "width": width,
                "height": height,
                "content_hash": content_hash,
                "frame": sel.model_dump(),
            }
        )

    return results


def find_nearest_frame_pts(
    video_path: Path | str,
    target_ms: int,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> int:
    """Find the exact presentation timestamp (ms) nearest to target_ms using ffprobe."""
    index = build_frame_index(video_path, timeout=timeout)
    numerator, denominator = index.time_base
    pts = min(index.frames, key=lambda frame: abs(frame.pts * 1000 * numerator / denominator - target_ms)).pts
    return int(pts * 1000 * numerator / denominator)


def extract_frame(
    video_path: Path | str,
    output_path: Path | str,
    at_ms: int | float,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
    cache_dir: Optional[Path | str] = None,
) -> Dict[str, Any]:
    """Extract a single frame from video at the specified timestamp in milliseconds.

    Builds/uses frame index, selects the exact presentation ordinal at or after at_ms,
    and decodes with showinfo verification from the same decode.
    """
    video_path = Path(video_path).resolve()
    output_path = Path(output_path).resolve()
    index = build_frame_index(video_path, cache_dir=cache_dir, timeout=timeout)
    selection = select_frame(index, at_ms)
    results = decode_frames(video_path, [(selection, output_path)], timeout=timeout)
    if not results:
        raise RuntimeError(f"Failed to extract frame at {at_ms} ms from {video_path}")
    return results[0]


# ---------------------------------------------------------------------------
# Image Cropping and Nested Coordinate Calculations
# ---------------------------------------------------------------------------

def calculate_effective_crop(
    image_size: Tuple[int, int],
    rect: Tuple[int, int, int, int],
) -> Tuple[int, int, int, int]:
    """Calculate effective clamped crop rectangle for an image of given (width, height).

    Raises ValueError if requested width/height are non-positive or if the rect
    lies entirely outside the image bounds.
    """
    orig_w, orig_h = image_size
    x, y, w, h = rect

    if w <= 0 or h <= 0:
        raise ValueError(f"Crop width and height must be positive, got {w}x{h}")

    left = max(0, min(x, orig_w))
    top = max(0, min(y, orig_h))
    right = max(left, min(x + w, orig_w))
    bottom = max(top, min(y + h, orig_h))

    crop_w = right - left
    crop_h = bottom - top

    if crop_w <= 0 or crop_h <= 0:
        raise ValueError(f"Crop rect {rect} is outside image dimensions ({orig_w}x{orig_h})")

    return (left, top, crop_w, crop_h)


def calculate_nested_crop(
    parent_effective_crop: Tuple[int, int, int, int],
    child_rect: Tuple[int, int, int, int],
) -> Tuple[Tuple[int, int, int, int], Tuple[int, int, int, int]]:
    """Calculate local effective crop on the parent crop image and accumulated
    effective crop relative to the original root image.

    Returns (local_effective_rect, root_effective_rect).
    """
    px, py, pw, ph = parent_effective_crop
    local_effective = calculate_effective_crop((pw, ph), child_rect)
    lx, ly, lw, lh = local_effective
    root_effective = (px + lx, py + ly, lw, lh)
    return (local_effective, root_effective)


def crop_image(
    input_path: Path | str,
    output_path: Path | str,
    rect: Tuple[int, int, int, int],
) -> Dict[str, Any]:
    """Crop an image to [x, y, width, height] in original image coordinates.

    Returns dict with effective crop_rect and requested_rect.
    """
    input_path = Path(input_path).resolve()
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with Image.open(input_path) as source:
        img = ImageOps.exif_transpose(source)
        orig_w, orig_h = img.size
        effective_rect = calculate_effective_crop((orig_w, orig_h), rect)
        left, top, crop_w, crop_h = effective_rect

        cropped = img.crop((left, top, left + crop_w, top + crop_h))
        cropped.save(output_path)

    content_hash = compute_file_hash(output_path)
    return {
        "path": str(output_path),
        "width": crop_w,
        "height": crop_h,
        "crop_rect": effective_rect,
        "requested_rect": rect,
        "content_hash": content_hash,
    }


# ---------------------------------------------------------------------------
# Media Extraction and Diagnostics
# ---------------------------------------------------------------------------

def extract_clip(
    video_path: Path | str,
    output_path: Path | str,
    from_ms: int,
    to_ms: int,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> Dict[str, Any]:
    """Extract a short video interval."""
    return _extract_interval(video_path, output_path, from_ms, to_ms, timeout, audio=False)


def extract_audio(
    video_path: Path | str,
    output_path: Path | str,
    from_ms: int,
    to_ms: int,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> Dict[str, Any]:
    """Extract audio interval from recording."""
    return _extract_interval(video_path, output_path, from_ms, to_ms, timeout, audio=True)


def _extract_interval(video_path, output_path, from_ms, to_ms, timeout, *, audio):
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("ffmpeg not found on system PATH")

    start = max(0, from_ms)
    duration = to_ms - start
    if duration <= 0:
        raise ValueError(f"Invalid interval: from_ms={from_ms}, to_ms={to_ms}")
    video_path = Path(video_path).resolve()
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    if audio:
        if not probe_media(video_path, timeout=timeout)["has_audio"]:
            raise ValueError("The recording has no audio stream")
        options = ["-map", "0:a:0", "-vn"]
    else:
        from .history_media import passthrough_flags
        options = ["-map", "0:v:0", "-map", "0:a:0?", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2",
                   "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", *passthrough_flags()]

    with TemporaryDirectory(dir=output_path.parent, prefix=".media-") as temp:
        staged = Path(temp) / ("output" + output_path.suffix)
        cmd = [ffmpeg_path, "-nostdin", "-v", "error", "-ss", f"{start / 1000:.6f}", "-i", str(video_path),
               "-t", f"{duration / 1000:.6f}", *options, str(staged)]
        try:
            res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            raise TimeoutError(f"FFmpeg extraction timed out after {timeout}s: {video_path}") from exc
        if res.returncode != 0 or not staged.is_file():
            raise RuntimeError(f"FFmpeg extraction failed: {res.stderr.strip()}")
        probe_info = probe_media(staged, timeout=timeout)
        if not probe_info["duration_ms"]:
            raise ValueError("No media found in the requested interval")
        result = {"path": str(output_path), "duration_ms": min(duration, probe_info["duration_ms"]),
                  "content_hash": compute_file_hash(staged)}
        if not audio:
            result.update(width=probe_info["width"], height=probe_info["height"])
        staged.replace(output_path)
        return result


def create_contact_sheet(
    frame_items: List[Tuple[Path | str, int | float]],
    output_path: Path | str,
    cols: int = 4,
    thumb_width: int = 320,
) -> Dict[str, Any]:
    """Create an annotated contact sheet from extracted frame images and their timestamps."""
    if not frame_items:
        raise ValueError("Cannot create contact sheet with zero frames")

    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    images: List[Tuple[Image.Image, int | float]] = []
    for f_path, ts in frame_items:
        with Image.open(f_path) as source:
            img = ImageOps.exif_transpose(source).convert("RGB")
        aspect = img.height / img.width
        thumb_height = int(thumb_width * aspect)
        thumb = img.resize((thumb_width, thumb_height), Image.Resampling.LANCZOS)
        images.append((thumb, ts))

    n = len(images)
    cols = min(cols, n)
    rows = (n + cols - 1) // cols

    thumb_h = images[0][0].height
    label_h = 24
    cell_w = thumb_width + 8
    cell_h = thumb_h + label_h + 8

    sheet_w = cols * cell_w + 8
    sheet_h = rows * cell_h + 8

    sheet = Image.new("RGB", (sheet_w, sheet_h), color=(30, 30, 30))
    draw = ImageDraw.Draw(sheet)

    for idx, (thumb, ts) in enumerate(images):
        c = idx % cols
        r = idx // cols
        x = 8 + c * cell_w
        y = 8 + r * cell_h

        sheet.paste(thumb, (x, y))
        ts_val = int(round(ts))
        label_text = f"{ts_val} ms ({ts_val / 1000.0:.2f}s)"
        draw.rectangle([x, y + thumb_h, x + thumb_width, y + thumb_h + label_h], fill=(45, 45, 45))
        draw.text((x + 6, y + thumb_h + 4), label_text, fill=(240, 240, 240))

    sheet.save(output_path)
    content_hash = compute_file_hash(output_path)

    return {
        "path": str(output_path),
        "width": sheet_w,
        "height": sheet_h,
        "content_hash": content_hash,
        "frame_count": n,
    }


def create_side_by_side_image(
    before_path: Path | str,
    after_path: Path | str,
    output_path: Path | str,
    label_before: str = "BEFORE",
    label_after: str = "AFTER",
) -> Dict[str, Any]:
    """Combine before and after images side by side with headers."""
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(before_path) as before, Image.open(after_path) as after:
        img_b = ImageOps.exif_transpose(before).convert("RGB")
        img_a = ImageOps.exif_transpose(after).convert("RGB")

    target_h = max(img_b.height, img_a.height)
    if img_b.height != target_h:
        w = int(img_b.width * (target_h / img_b.height))
        img_b = img_b.resize((w, target_h), Image.Resampling.LANCZOS)
    if img_a.height != target_h:
        w = int(img_a.width * (target_h / img_a.height))
        img_a = img_a.resize((w, target_h), Image.Resampling.LANCZOS)

    header_h = 32
    total_w = img_b.width + img_a.width + 4
    total_h = target_h + header_h

    combined = Image.new("RGB", (total_w, total_h), color=(20, 20, 20))
    draw = ImageDraw.Draw(combined)

    draw.rectangle([0, 0, img_b.width, header_h], fill=(40, 40, 60))
    draw.text((10, 8), label_before, fill=(255, 255, 255))

    after_x = img_b.width + 4
    draw.rectangle([after_x, 0, total_w, header_h], fill=(60, 40, 40))
    draw.text((after_x + 10, 8), label_after, fill=(255, 255, 255))

    combined.paste(img_b, (0, header_h))
    combined.paste(img_a, (after_x, header_h))

    combined.save(output_path)
    content_hash = compute_file_hash(output_path)

    return {
        "path": str(output_path),
        "width": total_w,
        "height": total_h,
        "content_hash": content_hash,
    }


def create_diff_image(
    before_path: Path | str,
    after_path: Path | str,
    output_path: Path | str,
) -> Dict[str, Any]:
    """Generate a pixel difference diagnostic image."""
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(before_path) as before, Image.open(after_path) as after:
        img_b = ImageOps.exif_transpose(before).convert("RGB")
        img_a = ImageOps.exif_transpose(after).convert("RGB")

    w = min(img_b.width, img_a.width)
    h = min(img_b.height, img_a.height)
    img_b = img_b.crop((0, 0, w, h))
    img_a = img_a.crop((0, 0, w, h))

    diff = ImageChops.difference(img_b, img_a)
    diff.save(output_path)

    content_hash = compute_file_hash(output_path)
    return {
        "path": str(output_path),
        "width": w,
        "height": h,
        "content_hash": content_hash,
    }


def create_side_by_side_video(
    before_video: Path | str,
    after_video: Path | str,
    output_path: Path | str,
    start_before_ms: int = 0,
    start_after_ms: int = 0,
    duration_ms: int = 3000,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> Dict[str, Any]:
    """Create a synchronized side-by-side clip from two recordings using FFmpeg hstack."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("ffmpeg not found on system PATH")

    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    b_start_s = max(0.0, start_before_ms / 1000.0)
    a_start_s = max(0.0, start_after_ms / 1000.0)
    dur_s = max(0.1, duration_ms / 1000.0)

    from .history_media import passthrough_flags
    scale = "setpts=PTS-STARTPTS,scale='max(2,trunc(720*dar/2)*2)':720,setsar=1"
    filter_complex = f"[0:v]{scale}[v0];[1:v]{scale}[v1];[v0][v1]hstack=inputs=2[outv]"

    cmd = [
        ffmpeg_path,
        "-nostdin",
        "-y",
        "-ss",
        f"{b_start_s:.3f}",
        "-t",
        f"{dur_s:.3f}",
        "-i",
        str(Path(before_video).resolve()),
        "-ss",
        f"{a_start_s:.3f}",
        "-t",
        f"{dur_s:.3f}",
        "-i",
        str(Path(after_video).resolve()),
        "-filter_complex",
        filter_complex,
        "-map",
        "[outv]",
        *passthrough_flags(),
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(output_path),
    ]

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"ffmpeg hstack timed out after {timeout}s: {' '.join(cmd)}") from e

    if res.returncode != 0 or not output_path.exists():
        raise RuntimeError(f"ffmpeg hstack failed: {res.stderr.strip()}")

    content_hash = compute_file_hash(output_path)
    probe_info = probe_media(output_path, timeout=timeout)

    return {
        "path": str(output_path),
        "duration_ms": duration_ms,
        "width": probe_info.get("width"),
        "height": probe_info.get("height"),
        "content_hash": content_hash,
    }


__all__ = [
    "DEFAULT_SUBPROCESS_TIMEOUT",
    "FrameIndex",
    "build_frame_index",
    "select_frame",
    "decode_frames",
    "get_decoder_version",
    "calculate_effective_crop",
    "calculate_nested_crop",
    "compute_file_hash",
    "check_ffmpeg",
    "probe_media",
    "find_nearest_frame_pts",
    "extract_frame",
    "crop_image",
    "extract_clip",
    "extract_audio",
    "create_contact_sheet",
    "create_side_by_side_image",
    "create_diff_image",
    "create_side_by_side_video",
]
