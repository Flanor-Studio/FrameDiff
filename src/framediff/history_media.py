"""Stage and measure originals, then publish and address them by their bytes."""

from functools import lru_cache
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from threading import Lock
import time

from PIL import Image, ImageOps, UnidentifiedImageError

from .contracts import FrameSelection
from .history_models import Mark
from .media import build_frame_index, compute_file_hash, decode_frames, get_decoder_version, probe_media, select_frame


@lru_cache(maxsize=1)
def passthrough_flags():
    """Preserve the selected frame count on FFmpeg 4.4 and current builds."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found on system PATH")
    try:
        options = subprocess.run([ffmpeg, "-hide_banner", "-h", "full"], capture_output=True,
                                 text=True, check=True, timeout=10).stdout
    except subprocess.SubprocessError as exc:
        raise RuntimeError(f"Could not query FFmpeg output options: {exc}") from exc
    return ["-fps_mode", "passthrough"] if "-fps_mode" in options else ["-vsync", "0"]


def frame_hashes(source, first, last, region=None):
    """Decode each native frame of an inclusive interval to an RGBA pixel hash."""
    filters = [f"trim=start_frame={first}:end_frame={last + 1}"]
    if region:
        x, y, w, h = region
        filters.extend(("format=rgba", f"crop={w}:{h}:{x}:{y}:exact=1"))
    flags = passthrough_flags()
    cmd = [shutil.which("ffmpeg") or "ffmpeg", "-nostdin", "-v", "error", "-i", str(Path(source).resolve()), "-map", "0:v:0", "-an", "-vf", ",".join(filters),
           *flags, "-frames:v", str(last - first + 1), "-pix_fmt", "rgba", "-f", "framehash", "-"]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise ValueError(f"Could not decode the marked frames: {exc}") from exc
    if result.returncode:
        raise ValueError("Could not decode the marked frames: " + result.stderr.strip())
    hashes = result.stdout
    pixels = [line.rsplit(",", 1)[-1].strip() for line in hashes.splitlines() if line and line[0] != "#"]
    if len(pixels) != last - first + 1:
        raise ValueError("Decoded frame count differs from the indexed interval")
    return pixels


def packed(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False, ensure_ascii=False)


def digest(value):
    return hashlib.sha256(packed(value).encode()).hexdigest()


def sync_dir(path):
    if os.name == "posix":
        fd = os.open(path, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def publish_file(staged, destination, *, immutable=False):
    with staged.open("r+b") as stream:
        os.fsync(stream.fileno())
    if os.name == "posix" and immutable:
        staged.chmod(0o444)
    os.link(staged, destination)
    sync_dir(destination.parent)


def variant_key(raw):
    values = dict(raw)
    for key in ("platform", "renderer", "locale", "input_mode"):
        if isinstance(values.get(key), str):
            values[key] = values[key].strip().casefold()
    if isinstance(values.get("locale"), str):
        values["locale"] = values["locale"].replace("_", "-")
    # Missing and explicit unknown are equivalent. Preserve the raw descriptor separately.
    return packed({key: value for key, value in values.items() if value is not None})


@lru_cache(maxsize=256)
def _measured_digest(path, file_identity):
    return compute_file_hash(path)


@lru_cache(maxsize=256)
def _still_digest(source, sha, region):
    with Image.open(source) as original:
        image = ImageOps.exif_transpose(original)
        if region:
            x, y, w, h = region
            image = image.crop((x, y, x + w, y + h))
        rgba = image.convert("RGBA")
        alpha = rgba.getchannel("A")
        if alpha.getextrema()[0] != 255:
            rgba = Image.alpha_composite(Image.new("RGBA", rgba.size, (0, 0, 0, 255)), rgba)
            rgba.putalpha(alpha)
        return digest([rgba.size, hashlib.sha256(rgba.tobytes()).hexdigest()])



_cache_lock = Lock()
_last_cache_check = {}
_MAX_CACHE_BYTES = 512 * 1024 * 1024


def _trim_preview_cache(cache):
    now = time.time()
    with _cache_lock:
        if now - _last_cache_check.get(cache, 0) < 60:
            return
        _last_cache_check[cache] = now
        if len(_last_cache_check) > 32:
            del _last_cache_check[next(iter(_last_cache_check))]
    from .history_maintenance import _cached_previews, _remove_cached_preview
    try:
        entries = _cached_previews(cache)
        remaining = sum(entries.values())
        if remaining <= _MAX_CACHE_BYTES:
            return
        timestamps = {path: path.stat().st_mtime for path in entries}
        for path in sorted(entries, key=timestamps.__getitem__):
            if remaining <= _MAX_CACHE_BYTES or timestamps[path] >= now - 60:
                break
            _remove_cached_preview(path)
            remaining -= entries[path]
    except OSError as exc:
        logging.getLogger(__name__).debug("Could not trim the preview cache at %s: %s", cache, exc)


class OriginalMedia:
    def __init__(self, store):
        self.store = store
        self.root = store.base_dir / "history"
        self.blobs = self.root / "objects"
        self.cache = self.root / "cache"
        for path in (self.blobs, self.cache):
            if not path.resolve().is_relative_to(store.base_dir):
                raise ValueError("History media directory is outside the artifact store")
            path.mkdir(parents=True, exist_ok=True)
        _trim_preview_cache(self.cache)

    def path(self, sha):
        if not re.fullmatch("[a-f0-9]{64}", sha):
            raise ValueError("Invalid object digest")
        path = self.blobs / sha
        if path.is_symlink() or not path.resolve().is_relative_to(self.store.base_dir):
            raise ValueError("Original media path is outside the object store")
        return path

    def verified_path(self, sha):
        path = self.path(sha)
        try:
            stat = path.stat()
            identity = (stat.st_dev, stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns)
            if _measured_digest(path, identity) != sha:
                raise ValueError("Original media no longer matches its published hash")
        except OSError as exc:
            raise ValueError("Original media is unavailable") from exc
        return path

    def import_file(self, source, expected=None):
        if not source.is_file():
            raise ValueError(f"Missing media: {source}")
        with tempfile.TemporaryDirectory(dir=self.store.staging_dir) as temp:
            staged = Path(temp) / "original"
            shutil.copyfile(source, staged)
            sha = compute_file_hash(staged)
            if expected and sha != expected:
                raise ValueError("Capture no longer matches its published hash")
            try:
                with Image.open(staged) as im:
                    if im.format not in ("PNG", "JPEG", "WEBP") or getattr(im, "is_animated", False):
                        raise ValueError("Use a single-frame PNG, JPEG or WebP for a still")
                    oriented = ImageOps.exif_transpose(im)
                    info = dict(mime=Image.MIME[im.format], width=oriented.width, height=oriented.height)
            except UnidentifiedImageError:
                probe = probe_media(staged)
                formats = (probe["format_name"] or "").split(",")
                with staged.open("rb") as stream:
                    header = stream.read(4096)
                if "mp4" in formats and header[4:8] == b"ftyp" and header[8:12] != b"qt  ":
                    mime = "video/mp4"
                elif "webm" in formats and b"\x42\x82\x84webm" in header:
                    mime = "video/webm"
                else:
                    mime = None
                if not mime or not probe["has_video"] or not all(probe[name] for name in ("width", "height", "duration_ms")):
                    raise ValueError("Expected a supported still or MP4/WebM video")
                info = dict(mime=mime, width=probe["width"], height=probe["height"],
                            duration_ms=probe["duration_ms"])
            destination = self.path(sha)
            try:
                publish_file(staged, destination, immutable=True)
            except FileExistsError:
                if compute_file_hash(destination) != sha:
                    raise ValueError(f"Corrupt existing media object {sha}")
        return dict(sha256=sha, **info)

    def mark(self, mark: Mark, media):
        data = mark.model_dump(exclude={"file"}, exclude_none=True)
        width, height = media["width"], media["height"]
        raw = dict(mark.variant)
        if "viewport" in raw and raw["viewport"] != [width, height]:
            data["declared_viewport"] = raw["viewport"]
        raw["viewport"] = [width, height]
        data.update(media=media, variant=raw, variant_key=variant_key(raw), coordinate_space="native_pixels")
        if mark.region:
            x, y, w, h = mark.region
            if min(x, y) < 0 or min(w, h) < 1 or x + w > width or y + h > height:
                raise ValueError("Region extends outside native media bounds")
        source = self.path(media["sha256"])
        if media["mime"].startswith("image/"):
            if mark.at_ms is not None or mark.end_ms is not None:
                raise ValueError("A native still has no presentation time")
            data["visual_digest"] = _still_digest(source, media["sha256"], tuple(mark.region or ()))
            data["visual_digest_version"] = 2
            return data

        index = build_frame_index(source, self.cache)
        frame = select_frame(index, mark.at_ms or 0)
        data.update(clock="video_relative", frame=frame.model_dump(), at_ms=frame.requested_ms,
                    media=dict(media, time_base=list(index.time_base)))
        last = frame.identity.ordinal
        if mark.end_ms is not None:
            if not frame.actual_ms < mark.end_ms <= media["duration_ms"]:
                raise ValueError("Interval must contain a frame and end within the recording")
            last = max(f.ordinal for f in index.frames if index.pts_to_relative_ms(f.pts) < mark.end_ms)
        data["last_frame"] = last
        # Include only pixels and relative frame times from the selected evidence.
        pixels = frame_hashes(source, frame.identity.ordinal, last, mark.region)
        times = [round(index.relative_ms_for_ordinal(n) - frame.actual_ms, 6)
                 for n in range(frame.identity.ordinal, last + 1)]
        size = [w, h] if mark.region else [width, height]
        if mark.end_ms is None:
            data["visual_digest"] = digest([size, pixels[0]])
        else:
            data["visual_digest"] = digest([size, times, pixels, mark.end_ms - frame.actual_ms])
        return data

    def same_visual(self, before, after):
        if before["visual_digest"] == after["visual_digest"]:
            return True
        observations = before, after
        if not all(obs["media"]["mime"].startswith("image/") for obs in observations):
            return False
        # Older stills hashed hidden RGB. Recompute only legacy formats that can carry transparency.
        try:
            values = []
            for obs in observations:
                media = obs["media"]
                value = obs["visual_digest"]
                if not obs.get("visual_digest_version") and media["mime"] in ("image/png", "image/webp"):
                    path = self.verified_path(media["sha256"])
                    value = _still_digest(path, media["sha256"], tuple(obs.get("region") or ()))
                values.append(value)
            return values[0] == values[1]
        except (OSError, ValueError):
            return False

    def frame(self, obs, ordinal, crop=False):
        media = obs["media"]
        source = self.verified_path(media["sha256"])
        is_image = media["mime"].startswith("image/")
        if is_image and ordinal != 0:
            raise ValueError("A still has one frame")
        if not is_image and not obs["frame"]["identity"]["ordinal"] <= ordinal <= obs["last_frame"]:
            raise ValueError("Frame outside observation")
        region = obs.get("region") if crop else None
        if is_image and not region:
            return source, media["mime"]
        generator = get_decoder_version() if not is_image else Image.__version__
        cached = self.cache / (digest(["frame-v3", generator, media["sha256"], ordinal, region]) + ".png")
        if cached.is_symlink() or not cached.resolve().is_relative_to(self.store.base_dir):
            raise ValueError("Derived media path is outside the artifact store")
        if not cached.exists():
            with tempfile.TemporaryDirectory(dir=self.cache) as temp:
                dest = Path(temp) / "frame.png"
                if not is_image:
                    index = build_frame_index(source, self.cache)
                    recorded = obs["frame"]["identity"]
                    if not (0 <= recorded["ordinal"] <= ordinal < index.frame_count):
                        raise ValueError("Current decoder does not match the recorded frame timeline")
                    actual = index.relative_ms_for_ordinal(ordinal)
                    identity = index.frames[ordinal]
                    original_frame = index.frames[recorded["ordinal"]]
                    if original_frame.pts != recorded["pts"] or list(index.time_base) != recorded["time_base"]:
                        raise ValueError("Current decoder does not match the recorded frame timeline")
                    selection = FrameSelection(identity=identity, actual_ms=actual, requested_ms=actual)
                    decode_frames(source, [(selection, dest)])
                if region:
                    x, y, w, h = region
                    with Image.open(source if is_image else dest) as image:
                        if is_image:
                            image = ImageOps.exif_transpose(image)
                        cropped = image.crop((x, y, x + w, y + h))
                    cropped.save(dest)
                os.replace(dest, cached)
        return cached, "image/png"
