"""Tests for media probing, extraction, crops, timeline indexing, and pixel-exact decoding."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
from typing import Tuple
import pytest
from PIL import Image

# Ensure local workspace src is imported first
src_path = str(Path(__file__).resolve().parent.parent / "src")
if src_path not in sys.path:
    sys.path.insert(0, src_path)

from framediff.contracts import FrameIdentity, FrameSelection, SelectionError
from framediff.history_media import frame_hashes
from framediff.media import (
    DEFAULT_SUBPROCESS_TIMEOUT,
    FrameIndex,
    build_frame_index,
    calculate_effective_crop,
    calculate_nested_crop,
    check_ffmpeg,
    compute_file_hash,
    create_contact_sheet,
    create_diff_image,
    create_side_by_side_image,
    create_side_by_side_video,
    crop_image,
    decode_frames,
    extract_audio,
    extract_clip,
    extract_frame,
    find_nearest_frame_pts,
    get_decoder_version,
    probe_media,
    select_frame,
)


# ---------------------------------------------------------------------------
# Generated Fixtures: CFR, VFR, Long-GOP, Nonzero-Start
# ---------------------------------------------------------------------------

@pytest.fixture(scope="session")
def cfr_fixture(tmp_path_factory) -> Tuple[Path, Path]:
    """Generate a 1-second CFR 160x120 10fps video and its reference decoded PNGs."""
    tmp = tmp_path_factory.mktemp("cfr")
    video_path = tmp / "cfr.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=1:size=160x120:rate=10",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()

    ref_dir = tmp / "ref"
    ref_dir.mkdir()
    ref_cmd = [
        "ffmpeg",
        "-y",
        "-copyts",
        "-i",
        str(video_path),
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "rgba",
        str(ref_dir / "frame_%04d.png"),
    ]
    res = subprocess.run(ref_cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()
    return video_path, ref_dir


@pytest.fixture(scope="session")
def vfr_fixture(tmp_path_factory) -> Tuple[Path, Path]:
    """Generate a VFR video with variable presentation intervals and its reference decoded PNGs."""
    tmp = tmp_path_factory.mktemp("vfr")
    video_path = tmp / "vfr.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=1.5:size=160x120:rate=10",
        "-vf",
        "setpts=N*0.05*if(lt(N\\,5)\\,1\\,2)/TB",
        "-fps_mode",
        "vfr",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()

    ref_dir = tmp / "ref"
    ref_dir.mkdir()
    ref_cmd = [
        "ffmpeg",
        "-y",
        "-copyts",
        "-i",
        str(video_path),
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "rgba",
        str(ref_dir / "frame_%04d.png"),
    ]
    res = subprocess.run(ref_cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()
    return video_path, ref_dir


@pytest.fixture(scope="session")
def long_gop_fixture(tmp_path_factory) -> Tuple[Path, Path]:
    """Generate a long-GOP video with B-frames (keyframe interval 50) and its reference decoded PNGs."""
    tmp = tmp_path_factory.mktemp("long_gop")
    video_path = tmp / "long_gop.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=1.5:size=160x120:rate=10",
        "-c:v",
        "libx264",
        "-g",
        "50",
        "-bf",
        "2",
        "-pix_fmt",
        "yuv420p",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()

    ref_dir = tmp / "ref"
    ref_dir.mkdir()
    ref_cmd = [
        "ffmpeg",
        "-y",
        "-copyts",
        "-i",
        str(video_path),
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "rgba",
        str(ref_dir / "frame_%04d.png"),
    ]
    res = subprocess.run(ref_cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()
    return video_path, ref_dir


@pytest.fixture(scope="session")
def nonzero_start_fixture(tmp_path_factory) -> Tuple[Path, Path]:
    """Generate a video with nonzero starting presentation timestamp (starts at 50s) and reference PNGs."""
    tmp = tmp_path_factory.mktemp("nonzero")
    video_path = tmp / "nonzero.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc=duration=1:size=160x120:rate=10",
        "-vf",
        "setpts=PTS+50/TB",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        str(video_path),
    ]
    res = subprocess.run(cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()

    ref_dir = tmp / "ref"
    ref_dir.mkdir()
    ref_cmd = [
        "ffmpeg",
        "-y",
        "-copyts",
        "-i",
        str(video_path),
        "-fps_mode",
        "passthrough",
        "-pix_fmt",
        "rgba",
        str(ref_dir / "frame_%04d.png"),
    ]
    res = subprocess.run(ref_cmd, capture_output=True, check=False)
    assert res.returncode == 0, res.stderr.decode()
    return video_path, ref_dir


# ---------------------------------------------------------------------------
# Legacy Wrapper Preservation Tests
# ---------------------------------------------------------------------------

def test_ffmpeg_availability():
    info = check_ffmpeg()
    assert info["ffmpeg_available"] is True
    assert info["ffprobe_available"] is True
    assert info["ffmpeg_version"] is not None


def test_probe_media(sample_video: Path):
    probe = probe_media(sample_video)
    assert probe["has_video"] is True
    assert probe["has_audio"] is True
    assert probe["width"] == 640
    assert probe["height"] == 360
    assert probe["duration_ms"] >= 2900
    assert probe["fps"] == 30.0


def test_extract_frame(sample_video: Path, tmp_path: Path):
    frame_path = tmp_path / "frame_1000ms.png"
    result = extract_frame(sample_video, frame_path, at_ms=1000)

    assert Path(result["path"]).is_file()
    assert result["width"] == 640
    assert result["height"] == 360
    assert abs(result["timestamp_ms"] - 1000) < 100
    assert len(result["content_hash"]) == 64
    assert "frame" in result
    assert result["frame"]["identity"]["ordinal"] >= 0


def test_crop_image(sample_video: Path, tmp_path: Path):
    frame_path = tmp_path / "orig_frame.png"
    extract_frame(sample_video, frame_path, at_ms=500)

    crop_path = tmp_path / "crop_test.png"
    crop_rect = (50, 50, 200, 150)
    result = crop_image(frame_path, crop_path, crop_rect)

    assert Path(result["path"]).is_file()
    assert result["width"] == 200
    assert result["height"] == 150
    assert result["crop_rect"] == (50, 50, 200, 150)
    assert result["requested_rect"] == (50, 50, 200, 150)

    with Image.open(crop_path) as img:
        assert img.size == (200, 150)


def test_crop_invalid_bounds(sample_video: Path, tmp_path: Path):
    frame_path = tmp_path / "orig_frame.png"
    extract_frame(sample_video, frame_path, at_ms=500)
    crop_path = tmp_path / "crop_invalid.png"

    with pytest.raises(ValueError):
        crop_image(frame_path, crop_path, (0, 0, -10, 50))


def test_extract_clip(sample_video: Path, tmp_path: Path):
    clip_path = tmp_path / "clip.mp4"
    result = extract_clip(sample_video, clip_path, from_ms=500, to_ms=1500)

    assert Path(result["path"]).is_file()
    probe = probe_media(clip_path)
    assert probe["duration_ms"] > 800


def test_extract_audio(sample_video: Path, tmp_path: Path):
    audio_path = tmp_path / "audio.wav"
    result = extract_audio(sample_video, audio_path, from_ms=200, to_ms=1200)

    assert Path(result["path"]).is_file()
    assert result["duration_ms"] == 1000


def test_create_contact_sheet(sample_video: Path, tmp_path: Path):
    frames = []
    for ts in [500, 1000, 1500, 2000]:
        fp = tmp_path / f"frame_{ts}.png"
        extract_frame(sample_video, fp, ts)
        frames.append((fp, ts))

    sheet_path = tmp_path / "contact_sheet.png"
    result = create_contact_sheet(frames, sheet_path, cols=2)

    assert Path(result["path"]).is_file()
    assert result["frame_count"] == 4
    with Image.open(sheet_path) as img:
        assert img.width > 320
        assert img.height > 200


def test_side_by_side_and_diff(sample_video: Path, tmp_path: Path):
    f1 = tmp_path / "f1.png"
    f2 = tmp_path / "f2.png"
    extract_frame(sample_video, f1, 500)
    extract_frame(sample_video, f2, 1500)

    sbs_path = tmp_path / "sbs.png"
    sbs_res = create_side_by_side_image(f1, f2, sbs_path)
    assert Path(sbs_res["path"]).is_file()
    assert sbs_res["width"] >= 640 * 2

    diff_path = tmp_path / "diff.png"
    diff_res = create_diff_image(f1, f2, diff_path)
    assert Path(diff_res["path"]).is_file()
    assert diff_res["width"] == 640


def test_side_by_side_video(sample_video: Path, tmp_path: Path):
    out_video = tmp_path / "sbs_video.mp4"
    res = create_side_by_side_video(
        sample_video, sample_video, out_video, start_before_ms=0, start_after_ms=500, duration_ms=1000
    )
    assert Path(res["path"]).is_file()
    probe = probe_media(out_video)
    assert probe["width"] > 640


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: Frame Indexing & Caching
# ---------------------------------------------------------------------------

def test_build_frame_index_properties_and_caching(cfr_fixture, tmp_path: Path):
    video_path, _ = cfr_fixture
    cache_dir = tmp_path / "index_cache"

    # Build index with disk cache
    index1 = build_frame_index(video_path, cache_dir=cache_dir)
    assert index1.frame_count == 10
    assert index1.time_base[0] > 0 and index1.time_base[1] > 0
    assert len(index1.video_sha256) == 64
    assert index1.decoder_version.startswith("ffmpeg")

    # Verify presentation order: PTS must be monotonically non-decreasing
    for i in range(len(index1.frames) - 1):
        assert index1.frames[i].ordinal == i
        assert index1.frames[i].pts <= index1.frames[i + 1].pts

    # Verify cache file created on disk
    cache_files = list(cache_dir.glob("*.json"))
    assert len(cache_files) == 1

    # Read back from cache
    index2 = build_frame_index(video_path, cache_dir=cache_dir)
    assert index2.frame_count == index1.frame_count
    assert index2.video_sha256 == index1.video_sha256
    assert index2.frames[0].pts == index1.frames[0].pts

    # Test cache invalidation/recovery on corrupted cache file
    cache_files[0].write_text("{ corrupt json ", encoding="utf-8")
    index3 = build_frame_index(video_path, cache_dir=cache_dir)
    assert index3.frame_count == 10


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: Frame Selection & Error Handling
# ---------------------------------------------------------------------------

def test_select_frame_exact_and_relative(cfr_fixture):
    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)

    # First frame selection at 0 ms
    sel0 = select_frame(index, at_ms=0)
    assert sel0.identity.ordinal == 0
    assert sel0.requested_ms == 0.0
    assert sel0.actual_ms == 0.0

    # Middle frame selection
    sel_mid = select_frame(index, at_ms=250)
    assert sel_mid.identity.ordinal >= 1
    assert sel_mid.actual_ms >= 250.0

    # Last frame selection
    last_ms = index.relative_ms_for_ordinal(index.frame_count - 1)
    sel_last = select_frame(index, at_ms=last_ms)
    assert sel_last.identity.ordinal == index.frame_count - 1


def test_select_frame_out_of_range(cfr_fixture):
    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)
    last_ms = index.relative_ms_for_ordinal(index.frame_count - 1)

    # Request before first frame
    with pytest.raises(SelectionError) as exc_info:
        select_frame(index, at_ms=-50)
    assert exc_info.value.code == "frame_out_of_range"
    assert exc_info.value.details["requested_ms"] == -50.0

    # Request beyond last frame
    with pytest.raises(SelectionError) as exc_info2:
        select_frame(index, at_ms=last_ms + 500)
    assert exc_info2.value.code == "frame_out_of_range"
    assert exc_info2.value.details["requested_ms"] == last_ms + 500.0


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: decode_frames, Batching & Showinfo Verification
# ---------------------------------------------------------------------------

def test_decode_frames_batching_and_order_preservation(cfr_fixture, tmp_path: Path):
    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)

    # Request frames in non-chronological order: ordinals 7, 1, 4
    ordinals = [7, 1, 4]
    selections_and_paths = []
    for ord_val in ordinals:
        rel_ms = index.relative_ms_for_ordinal(ord_val)
        sel = select_frame(index, rel_ms)
        out_p = tmp_path / f"batch_ord_{ord_val}.png"
        selections_and_paths.append((sel, out_p))

    # Single FFmpeg invocation batch decode
    results = decode_frames(video_path, selections_and_paths)

    # Caller order must be strictly preserved
    assert len(results) == len(ordinals)
    for i, ord_val in enumerate(ordinals):
        assert results[i]["frame"]["identity"]["ordinal"] == ord_val
        assert Path(results[i]["path"]).is_file()
        assert results[i]["width"] == 160
        assert results[i]["height"] == 120
        assert len(results[i]["content_hash"]) == 64


def test_decode_frames_duplicate_selections(cfr_fixture, tmp_path: Path):
    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)

    # Request the same ordinal twice to two different output paths
    sel = select_frame(index, 200)
    p1 = tmp_path / "dup_1.png"
    p2 = tmp_path / "dup_2.png"

    results = decode_frames(video_path, [(sel, p1), (sel, p2)])
    assert len(results) == 2
    assert p1.is_file() and p2.is_file()
    assert results[0]["content_hash"] == results[1]["content_hash"]


def test_decode_frames_pts_mismatch_detected(cfr_fixture, tmp_path: Path):
    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)
    sel = select_frame(index, 100)

    # Forge the PTS in the selection identity so it differs from what decoder yields
    tampered_identity = sel.identity.model_copy(update={"pts": sel.identity.pts + 99999})
    tampered_sel = sel.model_copy(update={"identity": tampered_identity})

    out_p = tmp_path / "mismatch.png"
    with pytest.raises(RuntimeError, match="Decoded frame PTS mismatch"):
        decode_frames(video_path, [(tampered_sel, out_p)])


def test_decode_frames_rejects_another_source_with_the_same_timeline(cfr_fixture, tmp_path: Path):
    original, _ = cfr_fixture
    replaced = tmp_path / "replaced.mp4"
    replaced.write_bytes(original.read_bytes() + b"\x00\x00\x00\x08free")
    selection = select_frame(build_frame_index(original), 100)
    other = select_frame(build_frame_index(replaced), 100)
    assert selection.identity.pts == other.identity.pts
    out = tmp_path / "frame.png"
    with pytest.raises(SelectionError) as error:
        decode_frames(replaced, [(selection, out)])
    assert error.value.code == "frame_identity_mismatch"
    assert not out.exists()


def test_interval_hashes_use_the_indexed_video_stream(cfr_fixture, tmp_path):
    original, _ = cfr_fixture
    multistream = tmp_path / "multistream.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-i", str(original), "-f", "lavfi", "-i",
                    "color=c=red:s=320x240:r=10:d=1", "-map", "0:v:0", "-map", "1:v:0",
                    "-c:v:0", "copy", "-c:v:1", "mpeg4", "-disposition:v:0", "0",
                    "-disposition:v:1", "default", str(multistream)], check=True, capture_output=True)
    assert frame_hashes(multistream, 2, 4) == frame_hashes(original, 2, 4)


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: Pixel Matching Against Reference Decodes
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("fixture_name", [
    "cfr_fixture",
    "vfr_fixture",
    "long_gop_fixture",
    "nonzero_start_fixture",
])
def test_png_pixels_matched_to_reference_decode(fixture_name, request, tmp_path: Path):
    video_path, ref_dir = request.getfixturevalue(fixture_name)
    ref_files = sorted(list(ref_dir.glob("frame_*.png")))
    assert len(ref_files) > 0

    index = build_frame_index(video_path)
    assert index.frame_count == len(ref_files)

    # Select first frame, middle frame, and last frame
    test_ordinals = [0, len(ref_files) // 2, len(ref_files) - 1]
    selections_and_paths = []
    for ord_val in test_ordinals:
        rel_ms = index.relative_ms_for_ordinal(ord_val)
        sel = select_frame(index, rel_ms)
        assert sel.identity.ordinal == ord_val
        out_p = tmp_path / f"{fixture_name}_ord_{ord_val}.png"
        selections_and_paths.append((sel, out_p))

    # Batched decode with showinfo verification
    results = decode_frames(video_path, selections_and_paths)
    assert len(results) == len(test_ordinals)

    # Assert 100% exact pixel match with reference decode (0 difference)
    for i, ord_val in enumerate(test_ordinals):
        extracted_path = Path(results[i]["path"])
        ref_path = ref_files[ord_val]

        with Image.open(extracted_path) as img_ext, Image.open(ref_path) as img_ref:
            assert img_ext.mode == img_ref.mode == "RGBA"
            assert img_ext.tobytes() == img_ref.tobytes(), (
                f"Pixel mismatch between extracted PNG {extracted_path.name} "
                f"and reference frame {ref_path.name} for {fixture_name} ordinal {ord_val}"
            )


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: Effective Crops & Nested Out-of-Bounds Crops
# ---------------------------------------------------------------------------

def test_effective_crops_clamping_and_out_of_bounds(cfr_fixture, tmp_path: Path):
    video_path, _ = cfr_fixture
    frame_path = tmp_path / "base_frame.png"
    extract_frame(video_path, frame_path, at_ms=0)

    # 1. Within bounds
    out_valid = tmp_path / "crop_valid.png"
    res_valid = crop_image(frame_path, out_valid, (10, 20, 80, 60))
    assert res_valid["crop_rect"] == (10, 20, 80, 60)
    assert res_valid["requested_rect"] == (10, 20, 80, 60)
    with Image.open(out_valid) as img:
        assert img.size == (80, 60)

    # 2. Partially out-of-bounds (negative start): clamps to effective rectangle
    out_clamp = tmp_path / "crop_clamp.png"
    res_clamp = crop_image(frame_path, out_clamp, (-20, -10, 100, 80))
    assert res_clamp["crop_rect"] == (0, 0, 80, 70)
    assert res_clamp["requested_rect"] == (-20, -10, 100, 80)
    with Image.open(out_clamp) as img:
        assert img.size == (80, 70)

    # 3. Completely out-of-bounds: raises ValueError
    out_oob = tmp_path / "crop_oob.png"
    with pytest.raises(ValueError, match="outside image dimensions"):
        crop_image(frame_path, out_oob, (300, 300, 50, 50))


def test_calculate_nested_crops():
    # Parent effective crop: (100, 100, 400, 300) in root coordinates
    parent_crop = (100, 100, 400, 300)

    # Child crop within parent bounds: (50, 40, 100, 80)
    local_eff, root_eff = calculate_nested_crop(parent_crop, (50, 40, 100, 80))
    assert local_eff == (50, 40, 100, 80)
    assert root_eff == (150, 140, 100, 80)

    # Child crop partially out of parent bounds: (-10, 250, 100, 100)
    # Clamped locally to (0, 250, 90, 50)
    local_eff2, root_eff2 = calculate_nested_crop(parent_crop, (-10, 250, 100, 100))
    assert local_eff2 == (0, 250, 90, 50)
    assert root_eff2 == (100, 350, 90, 50)


# ---------------------------------------------------------------------------
# 0.2.0 Media Requirements: Bounded Subprocesses
# ---------------------------------------------------------------------------

def test_bounded_subprocess_timeout(cfr_fixture, tmp_path: Path):
    from framediff.media import _FRAME_INDEX_CACHE

    video_path, _ = cfr_fixture
    index = build_frame_index(video_path)
    sel = select_frame(index, 0)
    out_p = tmp_path / "timeout.png"

    # Verify that a tiny timeout triggers TimeoutError cleanly
    with pytest.raises(TimeoutError):
        decode_frames(video_path, [(sel, out_p)], timeout=0.000001)

    with pytest.raises(TimeoutError):
        probe_media(video_path, timeout=0.000001)

    # Clear memory cache so ffprobe must actually run
    _FRAME_INDEX_CACHE.clear()
    with pytest.raises(TimeoutError):
        build_frame_index(video_path, timeout=0.000001)


def test_decode_frame_to_literal_percent_filename(cfr_fixture, tmp_path):
    video, _ = cfr_fixture
    output = tmp_path / "100%hp.png"
    selection = select_frame(build_frame_index(video), 0)
    decoded, = decode_frames(video, [(selection, output)])
    assert Path(decoded["path"]) == output
    assert output.is_file()


def test_probe_webm_without_container_duration(tmp_path):
    video = tmp_path / "-capture.webm"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=size=64x48:rate=10",
                    "-frames:v", "3", "-c:v", "libvpx", "-live", "1", str(video)],
                   check=True, capture_output=True)
    assert probe_media(video)["duration_ms"] == 300

def test_interval_extraction_clamps_and_keeps_existing_output(tmp_path):
    source = tmp_path / "-odd%clip.mkv"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=51x71:rate=5",
                    "-t", "4", "-vf", "setsar=2", "-c:v", "libx264", "-pix_fmt", "yuv444p",
                    str(source)], check=True)
    index = build_frame_index(source)
    sample = select_frame(index, 3200)
    frame = tmp_path / "-frame%d.png"
    assert decode_frames(source, [(sample, frame)])[0]["frame"]["identity"]["pts"] == sample.identity.pts
    assert probe_media(source)["height"] == 71
    clip = tmp_path / "clip.mp4"
    report = extract_clip(source, clip, -400, 400)
    assert report["duration_ms"] == 400
    assert probe_media(clip)["duration_ms"] == 400
    assert (report["width"], report["height"]) == (52, 72)
    audio = tmp_path / "audio.wav"
    audio.write_bytes(b"existing")
    with pytest.raises(ValueError, match="no audio stream"):
        extract_audio(source, audio, -400, 400)
    assert audio.read_bytes() == b"existing"
    with pytest.raises(ValueError, match="Invalid interval"):
        extract_clip(source, clip, -400, -1)


def test_crop_coordinates_follow_exif_orientation(tmp_path):
    source = tmp_path / "rotated.jpg"
    exif = Image.Exif()
    exif[274] = 6
    Image.new("RGB", (18, 30), (200, 30, 0)).save(source, exif=exif)
    target = tmp_path / "crop.png"
    assert crop_image(source, target, (25, 0, 5, 6))["crop_rect"] == (25, 0, 5, 6)
    with Image.open(target) as cropped:
        assert cropped.size == (5, 6)


def test_webm_without_duration_can_be_indexed(tmp_path):
    source = tmp_path / "live.webm"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=48x32:rate=5",
                    "-t", "1", "-c:v", "libvpx", "-live", "1", str(source)], check=True)
    assert probe_media(source)["duration_ms"] == 1000
    assert build_frame_index(source).frame_count == 5


def test_probe_rejects_empty_or_truncated_video(tmp_path, cfr_fixture):
    damaged = tmp_path / "corrupt.mp4"
    for content in (b"", cfr_fixture[0].read_bytes()[:64]):
        damaged.write_bytes(content)
        with pytest.raises(RuntimeError, match="ffprobe"):
            probe_media(damaged)
        with pytest.raises(RuntimeError, match="ffprobe"):
            build_frame_index(damaged)
