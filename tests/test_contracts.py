"""Tests for contract and schema validation."""

import pytest
from pydantic import ValidationError

from framediff.contracts import (
    Artifact,
    CaptureManifest,
    CommandResponse,
    GameplayEvent,
    ProjectConfig,
    TimeSync,
    AdapterRequest,
    AdapterResponse,
)


def test_artifact_contract():
    art = Artifact(
        id="frame_0042_075",
        kind="image",
        path="/tmp/frame_075.png",
        width=1080,
        height=1920,
        timestamp_ms=1250,
        capture_id="cap_0042",
        crop_rect=(10, 20, 100, 200),
        content_hash="abc123hash",
    )
    assert art.id == "frame_0042_075"
    assert art.kind == "image"
    assert art.crop_rect == (10, 20, 100, 200)

    # Test serialization
    data = art.model_dump()
    assert data["timestamp_ms"] == 1250
    assert data["crop_rect"] == (10, 20, 100, 200)


def test_command_response_contract():
    art = Artifact(
        id="frame_001",
        kind="image",
        path="/tmp/f.png",
        width=640,
        height=360,
    )
    resp = CommandResponse(
        schema_version=1,
        ok=True,
        capture_id="cap_0001",
        artifacts=[art],
    )
    json_str = resp.model_dump_json()
    assert "cap_0001" in json_str
    assert "frame_001" in json_str


def test_capture_manifest_defaults():
    manifest = CaptureManifest(
        capture_id="cap_test_1",
        project_id="test_project",
        scenario="reward_popup",
    )
    assert manifest.schema_version == 1
    assert manifest.time_sync.event_offset_ms == 0
    assert manifest.created_at is not None


def test_gameplay_event_validation():
    ev = GameplayEvent(timestamp_ms=1500, event="reward_started", data={"gold": 50})
    assert ev.timestamp_ms == 1500
    assert ev.event == "reward_started"
    assert ev.data["gold"] == 50

    with pytest.raises(ValidationError):
        GameplayEvent(timestamp_ms="not_a_number", event=123)  # type: ignore


def test_project_config_validation():
    cfg = ProjectConfig(
        project_id="awesome-game",
        adapter_command=["python3", "adapter.py"],
        artifact_dir=".custom-observer",
    )
    assert cfg.project_id == "awesome-game"
    assert cfg.adapter_command == ["python3", "adapter.py"]
    assert cfg.artifact_dir == ".custom-observer"

def test_timeline_contracts_accept_submillisecond_events_and_reject_invalid_values():
    from framediff.contracts import Alignment, FrameIdentity, FrameSelection

    event = GameplayEvent(timestamp_ms=0.25, sim_time_ms=12.125, event="input")
    assert GameplayEvent.model_validate_json(event.model_dump_json()) == event
    for value in (float("nan"), float("inf")):
        with pytest.raises(ValidationError):
            GameplayEvent(timestamp_ms=value, event="input")
        with pytest.raises(ValidationError):
            TimeSync(precision_ms=value)
        with pytest.raises(ValidationError):
            Alignment(basis="manual_timestamp", requested_ms=value)
    frame = {"video_sha256": "id", "decoder_version": "decoder", "ordinal": 0, "pts": 0, "time_base": (1, 1000)}
    for invalid in ({"time_base": (1, 0)}, {"ordinal": True}, {"ordinal": -1}):
        with pytest.raises(ValidationError):
            FrameIdentity(**(frame | invalid))
    with pytest.raises(ValidationError):
        FrameSelection(identity=FrameIdentity(**frame), requested_ms=0, actual_ms=float("inf"))
