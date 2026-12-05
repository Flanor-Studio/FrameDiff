"""Inputs for native-pixel comparison policies."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator


class PixelPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    subject: str = Field(min_length=1)
    variant: dict[str, Any] | None = None
    masks: list[tuple[int, int, int, int]] = Field(default_factory=list)
    channel_tolerance: int = Field(default=0, ge=0, le=255)
    allowed_changed_ratio: float = Field(default=0, ge=0, le=1)
    reason: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_masks(self):
        if any(min(x, y) < 0 or min(w, h) <= 0 for x, y, w, h in self.masks):
            raise ValueError("Masks require nonnegative origins and positive extents in native pixels")
        return self
