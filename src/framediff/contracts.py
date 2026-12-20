"""Data contracts and schemas for FrameDiff.

All models follow schema versioning and serialize to standard JSON.
"""

from __future__ import annotations

import datetime
from typing import Any, Dict, List, Literal, Optional, Tuple
from pydantic import BaseModel, ConfigDict, Field, field_validator

from framediff import __version__

SCHEMA_VERSION = 1
CAPTURE_BUNDLE_VERSION = 2
DERIVATION_VERSION = 1
DEFAULT_ARTIFACT_DIR = ".framediff"


class FrameIdentity(BaseModel):
    """A video frame identified independently of the requested sample time."""

    video_sha256: str
    decoder_version: str
    ordinal: int = Field(ge=0, strict=True)
    pts: int
    time_base: Tuple[int, int]

    @field_validator("time_base")
    @classmethod
    def positive_time_base(cls, value: Tuple[int, int]) -> Tuple[int, int]:
        if min(value) <= 0:
            raise ValueError("Frame time base must have a positive numerator and denominator")
        return value


class FrameSelection(BaseModel):
    """Requested and measured time relative to the first presented frame."""

    model_config = ConfigDict(allow_inf_nan=False)

    identity: FrameIdentity
    requested_ms: float
    actual_ms: float


class Alignment(BaseModel):
    """How a gameplay selector maps to a requested video-relative time."""

    model_config = ConfigDict(allow_inf_nan=False)

    basis: Literal["manual_timestamp", "video_relative_event", "simulation_frame_map"]
    requested_ms: float
    event: Optional[str] = None
    occurrence: Optional[int] = None
    sim_tick: Optional[int] = None
    sampling_delta_ms: Optional[float] = None
    uncertainty_ms: Optional[float] = None


class SelectionError(ValueError):
    """A selection that cannot be resolved, with details for machine callers."""

    def __init__(self, code: str, message: str, **details: Any):
        super().__init__(message)
        self.code = code
        self.details = details

    def as_dict(self) -> Dict[str, Any]:
        return {"code": self.code, "message": str(self), **self.details}


class Artifact(BaseModel):
    """Derived or source artifact with provenance tracking."""

    id: str
    kind: str = Field(description="image, video, audio, contact_sheet, diff, data, etc.")
    path: str = Field(description="Absolute path to the artifact file")
    width: Optional[int] = None
    height: Optional[int] = None
    duration_ms: Optional[int] = None
    timestamp_ms: Optional[int] = None
    capture_id: Optional[str] = None
    source_artifact_id: Optional[str] = None
    crop_rect: Optional[Tuple[int, int, int, int]] = Field(
        default=None, description="[x, y, width, height] in original image pixels"
    )
    transform_params: Optional[Dict[str, Any]] = None
    derivation_version: Optional[int] = None
    legacy: Optional[bool] = None
    tool_version: str = Field(default_factory=lambda: __version__)
    content_hash: Optional[str] = None


class TimeSync(BaseModel):
    """Synchronization metadata connecting gameplay events to recording timeline."""

    model_config = ConfigDict(allow_inf_nan=False)

    event_clock: Optional[Literal["video_relative", "simulation"]] = None
    recording_start_epoch_ms: Optional[int] = None
    event_offset_ms: int = 0
    precision_ms: Optional[float] = None
    notes: Optional[str] = None


class CaptureManifest(BaseModel):
    """Manifest describing a capture bundle."""

    model_config = {"extra": "allow"}

    schema_version: int = SCHEMA_VERSION
    bundle_version: Optional[int] = None
    capture_id: str
    project_id: str = "default"
    created_at: str = Field(
        default_factory=lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()
    )
    scenario: Optional[str] = None
    build: Optional[str] = None
    seed: Optional[int] = None
    resolution: Optional[Tuple[int, int]] = None
    graphics_settings: Optional[Dict[str, Any]] = None
    time_sync: TimeSync = Field(default_factory=TimeSync)
    time_model: Optional[Dict[str, Any]] = None
    controls: Optional[Dict[str, Any]] = None
    frames: List[Dict[str, Any]] = Field(default_factory=list)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class GameplayEvent(BaseModel):
    """Single gameplay event occurring along the timeline."""

    model_config = ConfigDict(extra="allow", allow_inf_nan=False)

    timestamp_ms: int | float
    event: str
    source_order: Optional[int] = None
    occurrence: Optional[int] = None
    sim_tick: Optional[int] = None
    sim_time_ms: int | float | None = None
    data: Optional[Dict[str, Any]] = None


class WebCaptureStep(BaseModel):
    """Single browser step for built-in Playwright visual capture."""

    key: str
    kind: Literal["screen", "state", "transition", "effect", "overlay"] = "screen"
    label: Optional[str] = None
    flow: Optional[str] = None
    url: Optional[str] = None
    hover: Optional[str] = None
    click: Optional[str] = None
    selector: Optional[str] = None
    wait_ms: int = 250
    record_ms: Optional[int] = None


class CaptureConfig(BaseModel):
    """Project capture configuration used by framediff snapshot and the Inspector."""

    mode: Literal["folder", "web", "desktop", "adapter"] = "folder"
    source_dir: Optional[str] = None
    base_url: Optional[str] = None
    viewport: Tuple[int, int] = (1280, 720)
    steps: List[WebCaptureStep] = Field(default_factory=list)


class ProjectConfig(BaseModel):
    """Project configuration for capture, adapter, and observer settings."""

    model_config = ConfigDict(extra="allow")

    schema_version: int = SCHEMA_VERSION
    project_id: str = "default"
    adapter_command: Optional[List[str]] = None
    artifact_dir: str = DEFAULT_ARTIFACT_DIR
    asset_roots: List[str] = Field(default_factory=list)
    scenario_dir: Optional[str] = None
    capture: Optional[CaptureConfig] = None


class CommandResponse(BaseModel):
    """Top-level machine JSON response printed by the CLI on stdout."""

    schema_version: int = SCHEMA_VERSION
    ok: bool = True
    capture_id: Optional[str] = None
    artifacts: List[Artifact] = Field(default_factory=list)
    data: Optional[Dict[str, Any]] = None
    warnings: List[str] = Field(default_factory=list)
    error: Optional[str] = None
    error_details: Optional[Dict[str, Any]] = None


class AdapterRequest(BaseModel):
    """Request sent to the project adapter via stdin."""

    schema_version: int = SCHEMA_VERSION
    operation: str
    scenario: Optional[str] = None
    output_dir: Optional[str] = None
    object_name: Optional[str] = None
    parameters: Optional[Dict[str, Any]] = None


class AdapterResponse(BaseModel):
    """Response returned by the project adapter via stdout."""

    schema_version: int = SCHEMA_VERSION
    ok: bool = True
    supported: bool = True
    operation: str
    data: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


class OperationRecord(BaseModel):
    """Structured record of an executed or running CLI/UI operation."""

    model_config = {"extra": "allow"}

    id: str
    parent_id: Optional[str] = None
    name: str
    caller: Literal["cli", "ui"] = "cli"
    project_id: Optional[str] = None
    capture_id: Optional[str] = None
    artifact_ids: List[str] = Field(default_factory=list)
    started_at: str
    ended_at: Optional[str] = None
    duration_ms: Optional[int] = None
    status: Literal["queued", "running", "succeeded", "failed", "interrupted"] = "queued"
    stage: Optional[str] = None
    inputs: Dict[str, Any] = Field(default_factory=dict)
    outputs: Dict[str, Any] = Field(default_factory=dict)
    error: Optional[str] = None


class ReviewRevision(BaseModel):
    """Historical revision of a review note."""

    revision_id: Optional[int] = None
    review_id: str
    reviewer: str
    decision: Literal["accepted", "needs_work", "inconclusive"]
    observations: Optional[str] = None
    hypotheses: Optional[str] = None
    limitations: Optional[str] = None
    timestamp: str


class ReviewRecord(BaseModel):
    """Explicit review record tied to capture, artifact, or comparison."""

    id: str
    target_type: Literal["capture", "artifact", "comparison"]
    target_id: str
    reviewer: str
    decision: Literal["accepted", "needs_work", "inconclusive"]
    observations: Optional[str] = None
    hypotheses: Optional[str] = None
    limitations: Optional[str] = None
    created_at: str
    updated_at: str
    revisions: List[ReviewRevision] = Field(default_factory=list)
