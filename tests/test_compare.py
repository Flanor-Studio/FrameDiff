"""Tests for comparison evidence generation."""

from pathlib import Path
from framediff.catalog import Catalog
from framediff.compare import compare_captures
from framediff.contracts import CaptureManifest, GameplayEvent
from framediff.store import ArtifactStore


def test_compare_captures_event_aligned(tmp_path: Path, sample_video: Path):
    store = ArtifactStore(base_dir=tmp_path / "artifacts")
    catalog = Catalog(tmp_path / "artifacts" / "catalog.db")

    # Setup before capture
    cap_before = "cap_before_01"
    store.create_capture_bundle(
        capture_id=cap_before,
        video_src=sample_video,
        manifest=CaptureManifest(capture_id=cap_before, time_sync={"event_clock": "video_relative"}),
        events=[GameplayEvent(timestamp_ms=1000, event="reward_started")],
    )
    catalog.register_capture(CaptureManifest(capture_id=cap_before, time_sync={"event_clock": "video_relative"}))
    catalog.register_events(cap_before, [GameplayEvent(timestamp_ms=1000, event="reward_started")])

    # Setup after capture
    cap_after = "cap_after_01"
    store.create_capture_bundle(
        capture_id=cap_after,
        video_src=sample_video,
        manifest=CaptureManifest(capture_id=cap_after, time_sync={"event_clock": "video_relative"}),
        events=[GameplayEvent(timestamp_ms=1200, event="reward_started")],
    )
    catalog.register_capture(CaptureManifest(capture_id=cap_after, time_sync={"event_clock": "video_relative"}))
    catalog.register_events(cap_after, [GameplayEvent(timestamp_ms=1200, event="reward_started")])

    artifacts, meta = compare_captures(
        store=store,
        catalog=catalog,
        before_capture_id=cap_before,
        after_capture_id=cap_after,
        event_name="reward_started",
        generate_clip=True,
        generate_diff=True,
    )

    assert meta["alignment_mode"] == "event:reward_started"
    kinds = {a.kind for a in artifacts}
    assert "image" in kinds  # side-by-side
    assert "diff" in kinds   # pixel difference diagnostic
    assert "video" in kinds  # synchronized clip

    for art in artifacts:
        assert Path(art.path).is_file()
        assert art.content_hash is not None


def test_comparison_provenance_and_independent_anchors(tmp_path: Path, sample_video: Path):
    from concurrent.futures import ThreadPoolExecutor

    import pytest

    from framediff.contracts import SelectionError
    from framediff.service import compare_captures_service

    store = ArtifactStore(tmp_path / "artifacts")
    catalog = Catalog(store.base_dir / "catalog.db")
    for capture_id, timestamps in (("before", [800, 100]), ("after", [600])):
        manifest = CaptureManifest(capture_id=capture_id, time_sync={"event_clock": "video_relative", "event_offset_ms": 5})
        events = [GameplayEvent(timestamp_ms=ms, event="sample") for ms in timestamps]
        store.create_capture_bundle(capture_id, sample_video, manifest, events)

    def compare(**kwargs):
        return compare_captures_service(store, catalog, "before", "after", generate_clip=False, **kwargs)

    with pytest.raises(SelectionError, match="occurrence 1") as exc:
        compare(event_name="sample", event_occurrence=1)
    assert exc.value.code == "event_occurrence_missing"
    artifacts, metadata, _ = compare(event_name="sample", before_occurrence=1, after_occurrence=0)
    assert metadata["alignment"]["before"]["requested_ms"] == 105
    assert metadata["alignment"]["after"]["requested_ms"] == 605
    assert metadata["before_timestamp_ms"] >= 105
    assert artifacts[0].transform_params["inputs"][1]["artifact_id"] == metadata["after_frame_artifact_id"]

    def manual(_):
        return compare(before_ms=200, after_ms=600)[0][0]

    with ThreadPoolExecutor(max_workers=2) as workers:
        left, right = workers.map(manual, range(2))
    assert left == right
    assert left.id != artifacts[0].id
    assert (Path(left.path).parent / "artifact.json").is_file()


def test_simulation_mapping_and_missing_clock(tmp_path: Path, sample_video: Path):
    import pytest

    from framediff.contracts import SelectionError
    from framediff.service import capture_selection

    store = ArtifactStore(tmp_path / "artifacts")
    catalog = Catalog(store.base_dir / "catalog.db")
    event = GameplayEvent(timestamp_ms=9000, event="spawn", sim_time_ms=200, sim_tick=12)
    store.create_capture_bundle("legacy", sample_video, CaptureManifest(capture_id="legacy"), [event])
    with pytest.raises(SelectionError, match="manual timestamp"):
        capture_selection(store, catalog, "legacy", event_name="spawn")
    _, _, alignment, frame = capture_selection(store, catalog, "legacy", at_ms=0)
    assert alignment.basis == "manual_timestamp"
    assert frame.identity.ordinal == 0

    manifest = CaptureManifest(capture_id="sampled", time_sync={"precision_ms": 2}, frames=[
        {"sim_tick": 10, "sim_time_ms": 170, "encoded_pts_ms": 160},
        {"sim_tick": 20, "sim_time_ms": 330, "encoded_pts_ms": 320},
    ])
    store.create_capture_bundle("sampled", sample_video, manifest, [event])
    _, _, alignment, frame = capture_selection(store, catalog, "sampled", event_name="spawn")
    assert alignment.basis == "simulation_frame_map"
    assert alignment.sampling_delta_ms == 130
    assert alignment.uncertainty_ms == 2
    assert frame.actual_ms >= 320
    with pytest.raises(SelectionError, match="tick 12"):
        capture_selection(store, catalog, "sampled", sim_tick=12)
