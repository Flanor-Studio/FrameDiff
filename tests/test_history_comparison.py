import json
import subprocess

from PIL import Image
import pytest

from framediff.catalog import Catalog
from framediff.contracts import CaptureManifest, TimeSync
from framediff.history import VisualHistory
from framediff.history_compare import compare_revisions
from framediff.history_media import passthrough_flags
from framediff.history_models import Submission
from framediff.history_motion import compare_motion
from framediff.publication import publish_ingest
from framediff.store import ArtifactStore


@pytest.fixture
def history(tmp_path):
    store = ArtifactStore(tmp_path)
    return VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "comparison-demo")


def submit(history, revision, **kwargs):
    return history.apply(Submission(revision=revision, **kwargs), history.store.base_dir)


def screen(history, revision, parents, shade=None, branch=None, **extras):
    obs = []
    if shade is not None:
        path = history.store.base_dir / f"{revision}.png"
        Image.new("RGB", (16, 16), (shade, shade, shade)).save(path)
        obs.append(dict(subject="results", file=str(path)))
    return submit(history, revision, parents=parents, branch=branch,
                  observations=obs, **extras)


def test_pair_tracks_first_observed_even_if_reverted_at_tip(history):
    screen(history, "release", [], 0, subjects=[dict(key="results", kind="screen")])
    screen(history, "same", ["release"], 0)
    screen(history, "gap-a", ["same"])
    screen(history, "gap-b", ["gap-a"])
    first = screen(history, "changed", ["gap-b"], 255)
    screen(history, "gap-c", ["changed"])
    screen(history, "reverted", ["gap-c"], 0, "feature")
    pair = compare_revisions(history, "results", "feature", base="release")
    assert pair["status"] == "unchanged"
    change = pair["first_observed_change"]
    assert change["revision"] == "changed"
    assert change["observation"] == first["observations"][0]
    assert change["previous_revision"] == "same"
    assert change["unobserved_revisions"] == ["gap-a", "gap-b"]
    gap = compare_revisions(history, "results", "gap-c", base="release")
    assert gap["status"] == "missing"
    assert gap["head"]["exact"] is None
    assert gap["head"]["nearest_ancestor"]["revision"] == "changed"
    assert gap["first_observed_change"] == change


def test_first_observed_change_uses_latest_run_at_same_commit(history):
    screen(history, "base", [], 0, subjects=[dict(key="results", kind="screen")])
    screen(history, "noisy", ["base"], 250)
    screen(history, "noisy", ["base"], 0)
    first = screen(history, "head", ["noisy"], 255)
    pair = compare_revisions(history, "results", "head", base="base")
    assert pair["first_observed_change"]["observation"] == first["observations"][0]


def test_selected_candidate_stays_pinned_when_new_run_arrives(history):
    screen(history, "base", [], 0, subjects=[dict(key="results", kind="screen")])
    pinned, = screen(history, "head", ["base"], 0)["observations"]
    screen(history, "head", ["base"], 250)
    comparison = compare_revisions(history, "results", "head", base="base", head_observation=pinned)
    assert comparison["head"]["exact"]["id"] == pinned
    assert comparison["status"] == "unchanged"


def test_merge_base_and_parallel_first_observed_changes(history):
    screen(history, "common", [], 0, subjects=[dict(key="results", kind="screen")])
    screen(history, "left", ["common"], 20, "main")
    screen(history, "right", ["common"], 50, "feature")
    pair = compare_revisions(history, "results", "feature", base="main", mode="merge_base")
    assert pair["merge_bases"] == ["common"]
    assert pair["base"]["exact"]["revision"] == "common" and pair["status"] == "changed"
    screen(history, "join", ["left", "right"], map_parent="left")
    ambiguous = compare_revisions(history, "results", "join", base="common")
    assert ambiguous["first_observed_change"] is None
    assert {c["revision"] for c in ambiguous["first_observed_changes"]} == {"left", "right"}
    assert ambiguous["head"]["nearest_ancestor"] is None
    assert {o["revision"] for o in ambiguous["head"]["nearest_ancestors"]} == {"left", "right"}
    screen(history, "other-join", ["right", "left"], map_parent="right")
    criss_cross = compare_revisions(history, "results", "other-join", base="join", mode="merge_base")
    assert criss_cross["status"] == "conflict"
    assert criss_cross["merge_bases"] == ["left", "right"]
    screen(history, "observed-join", ["left", "right"], 75, map_parent="left")
    previous = compare_revisions(history, "results", "observed-join", mode="previous")
    assert previous["status"] == "conflict"
    assert {obs["revision"] for obs in previous["base"]["nearest_ancestors"]} == {"left", "right"}


def test_different_viewports_and_exact_variant_gap(history):
    screen(history, "baseline", [], 0, subjects=[dict(key="results", kind="screen")])
    image = history.store.base_dir / "wide.png"
    Image.new("RGB", (20, 16)).save(image)
    submit(history, "candidate", parents=["baseline"], observations=[dict(file=str(image), subject="results")])
    pair = compare_revisions(history, "results", "candidate", base="baseline")
    assert pair["status"] == "incompatible"
    assert pair["base"]["exact"]["variant"] != pair["head"]["exact"]["variant"]
    scoped = compare_revisions(history, "results", "candidate", base="baseline", variant={"viewport": [16,16]})
    assert scoped["status"] == "missing" and scoped["head"]["exact"] is None
    assert scoped["head"]["nearest_ancestor"]["revision"] == "baseline"


def test_candidate_against_reference_uses_approved_artifact_across_branch_tips(history):
    release = screen(history, "release", [], 0, "main", subjects=[dict(key="results", kind="screen")])
    approved_id, = release["observations"]
    receipt = submit(history, "release", branch="main", review=dict(
        observation=approved_id, action="approve", reviewer="artist", reason="Verified release", expected=[]))
    screen(history, "updated", ["release"], 20, "main")
    candidate = screen(history, "feature1", ["release"], 255, "feature")
    pair = compare_revisions(history, "results", "feature", mode="approved", branch="main")
    assert pair["status"] == "changed"
    assert pair["base"]["exact"]["id"] == approved_id and pair["base"]["revision"] == "release"
    assert pair["head"]["exact"]["id"] == candidate["observations"][0]
    assert pair["approved_reference"]["reference"]["id"] == receipt["review"]["id"]
    assert pair["approved_reference"]["revision"] == "updated"
    assert pair["first_observed_change"]["revision"] == "feature1"


def capture(history, name, active, anchor, *, drop=None, simulation=False, pts_offset=0):
    video = history.store.base_dir / f"{name}.mp4"
    frames = b"".join(bytes([255 if i in active else 0]) * 16 * 16 * 3 for i in range(10))
    command = ["ffmpeg", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "16x16",
               "-r", "10", "-i", "-", "-an"]
    if drop is not None:
        command.extend(["-vf", f"select='not(eq(n,{drop}))'"])
    subprocess.run([*command, *passthrough_flags(), "-c:v", "libx264rgb", "-crf", "0", str(video)],
                   input=frames, check=True)
    sim = dict(frames=[dict(frame_index=i, sim_tick=i, sim_time_ms=i * 10, encoded_pts_ms=i * 100 + pts_offset)
                       for i in range(10)], time_model={"model": "decoupled_fixed_timestep"}) if simulation else {}
    sync = TimeSync(event_clock="simulation" if simulation else "video_relative")
    manifest = CaptureManifest(capture_id=name, project_id=history.project, time_sync=sync, **sim)
    events = history.store.base_dir / f"{name}.jsonl"
    event = dict(event="fire", timestamp_ms=anchor)
    if simulation:
        event.update(sim_tick=anchor // 10, sim_time_ms=anchor)
    events.write_text(json.dumps(event) + "\n")
    publish_ingest(history.store, history.catalog, video, manifest, events_path=events)
    return name


def interval(history, revision, capture_id, *, parent=None, at_ms=0):
    return submit(history, revision, parents=[parent] if parent else [],
                  subjects=[] if parent else [dict(key="flash", kind="effect")],
                  observations=[dict(capture=capture_id, subject="flash", at_ms=at_ms, end_ms=900)])["observations"][0]


def test_independent_input_anchors_expose_delay_and_recovery_in_identical_endpoints(history):
    before = interval(history, "base", capture(history, "old", [3, 4], 100))
    after = interval(history, "head", capture(history, "new", [6, 7], 200), parent="base")
    report = compare_motion(history, before, after, event="fire", trajectory=True)
    assert report["before"]["change_centroids"][0] == dict(x=8, y=8, aligned_ms=200, ordinal=3)
    assert report["status"] == "observed" and report["onset_delta_ms"] == 200
    assert report["before"]["anchor_ms"] == 100 and report["after"]["anchor_ms"] == 200
    assert report["after"]["onset_ms"] == 400 and report["after"]["duration_ms"] == 200
    assert report["after"]["recovery_ms"] == 600 and report["after"]["onset_range_ms"] == [300, 400]
    for side in (report["before"], report["after"]):
        assert side["recorded_pacing"]["p95_ms"] == 100
        assert side["anchor"]["basis"] == "video_relative_event"
        assert side["frames"][0]["pixel_hash"] == side["frames"][-1]["pixel_hash"]
        assert side["media_url"] and side["sampling_gaps"] == []
    with pytest.raises(ValueError, match="explicit label"):
        compare_motion(history, before, after, before_anchor_ms=50, after_anchor_ms=50)
    manual = compare_motion(history, before, after, before_anchor_ms=100, after_anchor_ms=200,
                            manual_label="Mouse down in original clip", region=[0, 0, 8, 8])
    assert manual["alignment_method"] == "manual" and manual["onset_delta_ms"] == 200


def test_missing_one_frame_pulse_in_presentation_gap_is_insufficient(history):
    before = interval(history, "base", capture(history, "old", [4], 100))
    after = interval(history, "head", capture(history, "new", [4], 100, drop=4), parent="base")
    report = compare_motion(history, before, after, event="fire")
    assert report["status"] == "insufficient_evidence" and report["onset_delta_ms"] is None
    assert report["after"]["onset_ms"] is None
    assert report["after"]["sampling_gaps"] == [dict(from_ms=300, to_ms=500, duration_ms=200, missing_sim_ticks=None)]


def test_offline_export_uses_event_simulation_time_and_original_pts(history):
    before = interval(history, "base", capture(history, "old", [3, 4], 10, simulation=True))
    after = interval(history, "head", capture(history, "new", [5, 6], 20, simulation=True), parent="base")
    report = compare_motion(history, before, after, event="fire")
    assert report["onset_delta_ms"] == 10
    assert report["display_latency_ms"] is None
    side = report["after"]
    assert side["timing_domain"] == "simulation" and side["anchor_ms"] == 200
    assert side["onset_ms"] == 30 and side["duration_ms"] == 20
    assert side["frames"][5]["video_ms"] == 500 and side["frames"][5]["sim_time_ms"] == 50


def test_event_tag_on_file_interval_does_not_establish_input_timestamp(history):
    capture(history, "local", [3], 100)
    obs = submit(history, "base", subjects=[dict(key="flash", kind="effect")], observations=[
        dict(subject="flash", file="local.mp4", event="fire", at_ms=300, end_ms=600)])["observations"][0]
    with pytest.raises(ValueError, match="no recorded event clock"):
        compare_motion(history, obs, obs, event="fire")
    manual = compare_motion(history, obs, obs, before_anchor_ms=100, after_anchor_ms=100,
                            manual_label="Input visible in original clip")
    assert manual["status"] == "observed" and manual["before"]["onset_ms"] == 200


def test_motion_with_no_pre_anchor_frame_withholds_timing(history):
    before = interval(history, "base", capture(history, "old", [3], 0))
    after = interval(history, "head", capture(history, "new", [4], 100), parent="base")
    report = compare_motion(history, before, after, event="fire")
    assert report["status"] == "insufficient_evidence" and report["onset_delta_ms"] is None
    assert report["before"]["baseline_ordinal"] is None and report["before"]["onset_ms"] is None
    assert report["after"]["onset_ms"] == 300


def test_motion_onset_is_scoped_to_the_marked_effect(history):
    before = interval(history, "base", capture(history, "old", [2, 5], 100), at_ms=500)
    after = interval(history, "head", capture(history, "new", [2, 7], 100), parent="base", at_ms=500)
    report = compare_motion(history, before, after, event="fire")
    assert report["status"] == "observed" and report["onset_delta_ms"] == 200
    assert report["before"]["onset_ms"] == 400
    assert report["after"]["onset_ms"] == 600


def test_first_observed_slowdown_skips_gaps_and_survives_revert(history):
    from framediff.history_motion import first_slowdown

    interval(history, "base", capture(history, "start", [3, 4], 100))
    submit(history, "gap", parents=["base"])
    submit(history, "no-clock", parents=["gap"], observations=[
        dict(subject="flash", file="start.mp4", event="fire", at_ms=0, end_ms=900)])
    delayed = capture(history, "delayed", [6, 7], 200)
    interval(history, "slow", delayed, parent="no-clock")
    submit(history, "slow", observations=[
        dict(subject="flash", capture=delayed, event="other", at_ms=0, end_ms=900),
        dict(subject="flash", capture=delayed, region=[0, 0, 8, 8], at_ms=0, end_ms=900)])
    interval(history, "fixed", capture(history, "reverted", [3, 4], 100), parent="slow")
    result = first_slowdown(history, "flash", "base", "fixed", "fire", 150)
    assert result["first_observed"] == "slow" and result["last_known_good"] == "base"
    missing, unaligned = result["gaps"]
    assert missing == dict(revision="gap", reason="missing_interval")
    assert unaligned["revision"] == "no-clock" and "no recorded event clock" in unaligned["reason"]
    assert result["onset_delta_ms"] == 200


def test_mapped_anchor_rounding_preserves_pre_event_baseline(history):
    before = interval(history, "base", capture(history, "old", [5], 50, simulation=True, pts_offset=0.4), at_ms=500)
    after = interval(history, "head", capture(history, "new", [6], 50, simulation=True, pts_offset=0.4),
                     parent="base", at_ms=500)
    report = compare_motion(history, before, after, event="fire")
    assert report["status"] == "observed" and report["onset_delta_ms"] == 10
    assert report["before"]["baseline_ordinal"] == 4
    assert report["before"]["onset_ms"] == 0


def test_historical_approval_does_not_see_future_reference(history):
    first = screen(history, "release", [], 0, "main", subjects=[dict(key="results", kind="screen")])
    approval = submit(history, "release", branch="main", review=dict(
        observation=first["observations"][0], action="approve", reviewer="qa", reason="First", expected=[]))
    second = screen(history, "updated", ["release"], 255, "main")
    submit(history, "updated", branch="main", review=dict(
        observation=second["observations"][0], action="supersede", reviewer="qa", reason="Next",
        expected=[approval["review"]["id"]]))
    result = compare_revisions(history, "results", "release", mode="approved", branch="main")
    assert result["status"] == "unchanged" and result["base"]["exact"]["id"] == first["observations"][0]
