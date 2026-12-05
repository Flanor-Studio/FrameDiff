"""Media operations using FFmpeg, ffprobe, and Pillow.

All subprocess calls pass argument lists directly with shell=False and bounded timeouts.
"""

from __future__ import annotations

import hashlib
import json
import logging
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import NamedTemporaryFile
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

from PIL import Image, ImageChops, ImageDraw, ImageFont
from pydantic import BaseModel, Field

from framediff.contracts import FrameIdentity, FrameSelection, SelectionError

logger = logging.getLogger(__name__)

DEFAULT_SUBPROCESS_TIMEOUT: float = 60.0

# In-memory cache for frame indices keyed by (video_sha256, decoder_version)
_FRAME_INDEX_CACHE: Dict[Tuple[str, str], FrameIndex] = {}

_SHOWINFO_REGEX = re.compile(r"\[showinfo@sel_(\d+)[^\]]*\]\s+.*?\bpts:\s*(-?\d+)")


def compute_file_hash(path: Path | str) -> str:
    """Compute sha256 checksum of a file."""
    hasher = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


def get_decoder_version(timeout: float = 10.0) -> str:
    """Return the FFmpeg decoder version string."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        return "ffmpeg-unknown"
    try:
        res = subprocess.run(
            [ffmpeg_path, "-version"],
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
        if res.returncode == 0 and res.stdout:
            return res.stdout.splitlines()[0].strip()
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
    file_path = Path(file_path)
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

    duration_s = float(fmt.get("duration", 0.0) or 0.0)
    duration_ms = int(duration_s * 1000)

    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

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

    return {
        "path": str(file_path.resolve()),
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

    # Check cache directory if specified
    cache_file = None
    if cache_dir is not None:
        cache_dir_p = Path(cache_dir).resolve()
        cache_dir_p.mkdir(parents=True, exist_ok=True)
        dec_slug = hashlib.sha256(decoder_version.encode("utf-8")).hexdigest()[:16]
        cache_file = cache_dir_p / f"{video_sha256}_{dec_slug}.json"
        if cache_file.is_file():
            try:
                data = json.loads(cache_file.read_text(encoding="utf-8"))
                if (
                    data.get("video_sha256") == video_sha256
                    and data.get("decoder_version") == decoder_version
                ):
                    index = FrameIndex.model_validate(data)
                    index.video_path = str(video_path)
                    _FRAME_INDEX_CACHE[cache_key] = index
                    return index
            except Exception as e:
                logger.warning("Corrupted or invalid frame index cache file %s: %s", cache_file, e)

    # Check in-memory cache
    if cache_key in _FRAME_INDEX_CACHE:
        index = _FRAME_INDEX_CACHE[cache_key].model_copy(update={"video_path": str(video_path)})
        if cache_file is not None:
            _write_index(cache_file, index)
        return index

    # Run ffprobe
    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path:
        raise RuntimeError("ffprobe not found on system PATH")

    cmd = [
        ffprobe_path,
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=time_base,r_frame_rate,avg_frame_rate",
        "-show_entries",
        "frame=pts,pkt_pts,best_effort_timestamp",
        "-show_frames",
        "-print_format",
        "json",
        str(video_path),
    ]

    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"ffprobe timed out after {timeout}s: {' '.join(cmd)}") from e

    if res.returncode != 0:
        raise RuntimeError(f"ffprobe frame indexing failed ({res.returncode}): {res.stderr.strip()}")

    probe_data = json.loads(res.stdout)
    streams = probe_data.get("streams", [])
    raw_frames = probe_data.get("frames", [])

    if not raw_frames:
        raise RuntimeError(f"No video frames found in {video_path}")

    try:
        numerator, denominator = map(int, streams[0]["time_base"].split("/", 1))
        if numerator <= 0 or denominator <= 0:
            raise ValueError("non-positive time base")
    except (IndexError, KeyError, TypeError, ValueError) as exc:
        raise RuntimeError(f"Video has no valid stream time base: {video_path}") from exc
    tb = numerator, denominator

    frames: List[FrameIdentity] = []
    for idx, f in enumerate(raw_frames):
        pts_val = f.get("pts")
        if pts_val is None:
            pts_val = f.get("best_effort_timestamp")
        if pts_val is None:
            pts_val = f.get("pkt_pts")
        if pts_val is None:
            raise RuntimeError(f"Frame at ordinal {idx} has no valid PTS in {video_path}")

        frames.append(
            FrameIdentity(
                video_sha256=video_sha256,
                decoder_version=decoder_version,
                ordinal=idx,
                pts=int(pts_val),
                time_base=tb,
            )
        )

    index = FrameIndex(
        video_sha256=video_sha256,
        decoder_version=decoder_version,
        time_base=tb,
        frames=frames,
        video_path=str(video_path),
    )

    if cache_file is not None:
        _write_index(cache_file, index)
    _FRAME_INDEX_CACHE[cache_key] = index
    return index


def _write_index(path: Path, index: FrameIndex) -> None:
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

    n_sel = len(selections_and_paths)
    if n_sel == 1:
        sel, out_p = selections_and_paths[0]
        fc = f"[0:v:0]select=\x27eq(n,{sel.identity.ordinal})\x27,showinfo@sel_0[v0]"
        cmd = [
            ffmpeg_path,
            "-nostdin",
            "-y",
            "-copyts",
            "-i",
            str(video_path),
            "-filter_complex",
            fc,
            "-map",
            "[v0]",
            "-vframes",
            "1",
            "-q:v",
            "2",
            str(out_p),
        ]
    else:
        split_labels = "".join(f"[s{i}]" for i in range(n_sel))
        branches = ";".join(
            f"[s{i}]select=\x27eq(n,{sel.identity.ordinal})\x27,showinfo@sel_{i}[v{i}]"
            for i, (sel, _) in enumerate(selections_and_paths)
        )
        fc = f"[0:v:0]split={n_sel}{split_labels};{branches}"
        cmd = [ffmpeg_path, "-nostdin", "-y", "-copyts", "-i", str(video_path), "-filter_complex", fc]
        for i, (_, out_p) in enumerate(selections_and_paths):
            cmd.extend(["-map", f"[v{i}]", "-vframes", "1", "-q:v", "2", str(out_p)])

    try:
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"FFmpeg frame decode timed out after {timeout}s: {' '.join(cmd)}") from e

    if res.returncode != 0:
        raise RuntimeError(f"FFmpeg frame decode failed ({res.returncode}): {res.stderr.strip()}")

    # Parse showinfo from stderr
    logged_pts: Dict[int, int] = {}
    for line in res.stderr.splitlines():
        m = _SHOWINFO_REGEX.search(line)
        if m:
            b_idx = int(m.group(1))
            pts_val = int(m.group(2))
            logged_pts[b_idx] = pts_val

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
    ffprobe_path = shutil.which("ffprobe")
    if not ffprobe_path:
        return target_ms

    target_s = max(0.0, target_ms / 1000.0)
    start_s = max(0.0, target_s - 0.5)
    read_interval = f"{start_s:.3f}%+1.0"

    cmd = [
        ffprobe_path,
        "-v",
        "error",
        "-read_intervals",
        read_interval,
        "-select_streams",
        "v:0",
        "-show_frames",
        "-show_entries",
        "frame=pkt_pts_time,best_effort_timestamp_time",
        "-print_format",
        "json",
        str(video_path),
    ]

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
        if res.returncode == 0:
            data = json.loads(res.stdout)
            frames = data.get("frames", [])
            closest_diff = float("inf")
            best_pts_ms = target_ms
            for f in frames:
                t_str = f.get("best_effort_timestamp_time") or f.get("pkt_pts_time")
                if t_str is not None:
                    pts_s = float(t_str)
                    pts_ms = int(pts_s * 1000)
                    diff = abs(pts_ms - target_ms)
                    if diff < closest_diff:
                        closest_diff = diff
                        best_pts_ms = pts_ms
            return best_pts_ms
    except Exception as e:
        logger.debug("Failed finding exact PTS via ffprobe: %s", e)

    return target_ms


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

    with Image.open(input_path) as img:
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
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("ffmpeg not found on system PATH")

    if to_ms <= from_ms:
        raise ValueError(f"Invalid clip bounds: from_ms={from_ms} must be less than to_ms={to_ms}")

    video_path = Path(video_path).resolve()
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    from_s = max(0.0, from_ms / 1000.0)
    duration_s = (to_ms - from_ms) / 1000.0

    cmd = [
        ffmpeg_path,
        "-y",
        "-ss",
        f"{from_s:.3f}",
        "-i",
        str(video_path),
        "-t",
        f"{duration_s:.3f}",
        "-c:v",
        "libx264",
        "-c:a",
        "aac",
        "-avoid_negative_ts",
        "make_zero",
        str(output_path),
    ]

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"ffmpeg clip extraction timed out after {timeout}s: {' '.join(cmd)}") from e

    if res.returncode != 0 or not output_path.exists():
        raise RuntimeError(f"ffmpeg clip extraction failed: {res.stderr.strip()}")

    content_hash = compute_file_hash(output_path)
    probe_info = probe_media(output_path, timeout=timeout)

    return {
        "path": str(output_path),
        "duration_ms": to_ms - from_ms,
        "width": probe_info.get("width"),
        "height": probe_info.get("height"),
        "content_hash": content_hash,
    }


def extract_audio(
    video_path: Path | str,
    output_path: Path | str,
    from_ms: int,
    to_ms: int,
    timeout: float = DEFAULT_SUBPROCESS_TIMEOUT,
) -> Dict[str, Any]:
    """Extract audio interval from recording."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError("ffmpeg not found on system PATH")

    if to_ms <= from_ms:
        raise ValueError(f"Invalid audio bounds: from_ms={from_ms} must be less than to_ms={to_ms}")

    video_path = Path(video_path).resolve()
    output_path = Path(output_path).resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)
    from_s = max(0.0, from_ms / 1000.0)
    duration_s = (to_ms - from_ms) / 1000.0

    cmd = [
        ffmpeg_path,
        "-y",
        "-ss",
        f"{from_s:.3f}",
        "-i",
        str(video_path),
        "-t",
        f"{duration_s:.3f}",
        "-vn",
        str(output_path),
    ]

    try:
        res = subprocess.run(cmd, capture_output=True, text=True, check=False, timeout=timeout)
    except subprocess.TimeoutExpired as e:
        raise TimeoutError(f"ffmpeg audio extraction timed out after {timeout}s: {' '.join(cmd)}") from e

    if res.returncode != 0 or not output_path.exists():
        raise RuntimeError(f"ffmpeg audio extraction failed: {res.stderr.strip()}")

    content_hash = compute_file_hash(output_path)
    return {
        "path": str(output_path),
        "duration_ms": to_ms - from_ms,
        "content_hash": content_hash,
    }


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
        img = Image.open(f_path).convert("RGB")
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
    img_b = Image.open(before_path).convert("RGB")
    img_a = Image.open(after_path).convert("RGB")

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
    img_b = Image.open(before_path).convert("RGB")
    img_a = Image.open(after_path).convert("RGB")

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

    filter_complex = "[0:v]scale=-1:720[v0];[1:v]scale=-1:720[v1];[v0][v1]hstack=inputs=2[outv]"

    cmd = [
        ffmpeg_path,
        "-y",
        "-ss",
        f"{b_start_s:.3f}",
        "-t",
        f"{dur_s:.3f}",
        "-i",
        str(before_video),
        "-ss",
        f"{a_start_s:.3f}",
        "-t",
        f"{dur_s:.3f}",
        "-i",
        str(after_video),
        "-filter_complex",
        filter_complex,
        "-map",
        "[outv]",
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
