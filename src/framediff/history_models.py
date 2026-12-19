"""Authoring inputs for a single atomic visual map change."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .history_annotations import AnnotationChange
from .history_pixel_models import PixelPolicy


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class SubjectChange(Input):
    op: Literal["create", "rename", "alias", "retire", "relink", "split", "merge", "adopt", "declare", "ensure_screen"] = "create"
    subject: str | None = None
    source_revision: str | None = None
    key: str | None = None
    label: str | None = None
    kind: Literal["screen", "state", "transition", "effect", "overlay"] | None = None
    flow: str | None = None
    aliases: list[str] | None = None
    inside: list[str] | None = None
    source: str | None = None
    target: str | None = None
    predecessors: list[str] | None = None
    status: Literal["authored", "proposed"] | None = None


class Mark(Input):
    subject: str = Field(min_length=1)
    file: str | None = None
    capture: str | None = None
    at_ms: float | None = Field(default=None, ge=0)
    end_ms: float | None = Field(default=None, gt=0)
    region: tuple[int, int, int, int] | None = None
    variant: dict[str, Any] = Field(default_factory=dict)
    requested: dict[str, Any] = Field(default_factory=dict)
    run: str | None = None
    setup: str | None = None
    method: str = "manual"
    event: str | None = None
    occurrence: int | None = Field(default=None, ge=0)
    uncertainty_ms: float | None = Field(default=None, ge=0)
    captured_at: str | None = None
    provenance: dict[str, Any] | None = None

    @model_validator(mode="after")
    def check_source(self):
        if bool(self.file) == bool(self.capture):
            raise ValueError("Supply exactly one file or published capture")
        return self


class Decision(Input):
    observation: str
    reviewer: str = Field(min_length=1)
    decision: Literal["accepted", "needs_work", "inconclusive", "withdrawn"]
    reason: str = Field(min_length=1)


class AssignmentCorrection(Input):
    observation: str = Field(min_length=1)
    subject: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class ReviewChange(Input):
    action: Literal["approve", "request_changes", "supersede", "withdraw"]
    observation: str = Field(min_length=1)
    reviewer: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    expected: list[str]
    subject: str | None = Field(default=None, min_length=1)

    @model_validator(mode="after")
    def validate_scope(self):
        if not self.reviewer.strip() or not self.reason.strip():
            raise ValueError("A review requires a reviewer and reason")
        if len(set(self.expected)) != len(self.expected):
            raise ValueError("Expected references must be distinct decision IDs")
        return self


class Submission(Input):
    revision: str = Field(min_length=1)
    parents: list[str] | None = None
    map_parent: str | None = None
    branch: str | None = None
    release: str | None = None
    build: dict[str, Any] | None = None
    submission: str | None = None
    subjects: list[SubjectChange] = Field(default_factory=list)
    observations: list[Mark] = Field(default_factory=list)
    decisions: list[Decision] = Field(default_factory=list)
    corrections: list[AssignmentCorrection] = Field(default_factory=list)
    policies: list[PixelPolicy] = Field(default_factory=list)
    review: ReviewChange | None = None
    annotation: AnnotationChange | None = None
    inbox: list[dict[str, Any]] = Field(default_factory=list)
