"""Project declarations, producer session input and clock-aware event mapping."""

from collections import defaultdict
from graphlib import TopologicalSorter
import json
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, model_validator

from .history_models import Input, Mark, SubjectChange


class Subject(Input):
    key: str = Field(min_length=1)
    kind: Literal["screen", "state", "transition", "effect", "overlay"]
    label: str | None = None
    flow: str | None = None
    inside: list[str] = Field(default_factory=list)
    source: str | None = None
    target: str | None = None


class Rule(Input):
    event: str = Field(min_length=1)
    subject: str = Field(min_length=1)
    phase: Literal["enter", "exit", "start", "end", "point"]
    action: str | None = None
    where: dict[str, Any] = Field(default_factory=dict)


class Coverage(Input):
    subject: str
    variant: dict[str, Any] = Field(default_factory=dict)


class Policy(Input):
    required: list[Coverage] = Field(default_factory=list)
    require_review: bool = False
    fail_unmapped: bool = False


class Declaration(Input):
    schema_version: Literal[1]
    subjects: list[Subject]
    events: list[Rule] = Field(default_factory=list)
    variant_dimensions: dict[str, list[Any]] = Field(default_factory=dict)
    policy: Policy = Field(default_factory=Policy)

    @model_validator(mode="after")
    def validate_keys(self):
        keys = {s.key for s in self.subjects}
        if len(keys) != len(self.subjects):
            raise ValueError("Declaration subject keys must be unique")
        references = {r.subject for r in [*self.events, *self.policy.required]}
        if references - keys:
            raise ValueError(f"Unknown declared subjects: {sorted(references - keys)}")
        self.changes()
        return self

    def changes(self):
        subjects = {s.key: s for s in self.subjects}
        graph = {s.key: sorted(set(s.inside) | {v for v in (s.source, s.target) if v}) for s in self.subjects}
        ordered = list(TopologicalSorter(graph).static_order())
        if missing := set(ordered) - subjects.keys():
            raise ValueError(f"Unknown declared endpoints: {sorted(missing)}")
        return [SubjectChange(op="declare", **subjects[key].model_dump()) for key in ordered]

    def check_variant(self, values):
        for key, allowed in self.variant_dimensions.items():
            if key in values and allowed and values[key] not in allowed:
                raise ValueError(f"Undeclared value for variant dimension {key!r}")


class Clip(Input):
    file: str = Field(min_length=1)
    run: str = Field(min_length=1)
    variant: dict[str, Any] = Field(default_factory=dict)
    subject: str | None = None
    label: str | None = None
    group: Literal["screen", "overlay", "loading"] = "screen"
    events: str | list[dict[str, Any]] | None = None
    clock: str | None = None
    # Pairs of measured [producer time, video-relative time]. Unknown times stay unassigned.
    clock_maps: dict[str, list[tuple[float, float]]] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check_maps(self):
        for name, pairs in self.clock_maps.items():
            if name == "video_relative" or any(min(pair) < 0 for pair in pairs):
                raise ValueError("Invalid source clock mapping")
            if any(b[0] <= a[0] or b[1] <= a[1] for a, b in zip(pairs, pairs[1:])):
                raise ValueError("Clock samples must increase in both domains")
        return self


class Session(Input):
    schema_version: Literal[1]
    revision: str | None = Field(default=None, min_length=1)
    branch: str | None = Field(default=None, min_length=1)
    parents: list[str] | None = None
    map_parent: str | None = None
    build: dict[str, Any] | None = None
    clips: list[Clip]
    recording_error: str | None = None
    submission: str | None = None


def read_model(model, path):
    return model.model_validate_json(Path(path).read_text(encoding="utf-8"))


def load_events(clip, base):
    if isinstance(clip.events, str):
        path = base / clip.events
        return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    return clip.events or []


def field_value(row, key):
    for part in key.split("."):
        if not isinstance(row, dict) or part not in row:
            return object()
        row = row[part]
    return row


def map_events(declaration, clip, media, rows, last_frame_ms):
    """Pair within one recording and quarantine ambiguous marker groups as a unit."""
    from math import isfinite

    groups = defaultdict(list)
    inbox, marks = [], []
    active, counters = {}, defaultdict(int)
    maps = {clock: dict(pairs) for clock, pairs in clip.clock_maps.items()}
    mark_base = dict(file=media["sha256"], variant=clip.variant, run=clip.run, method="event")
    declaration.check_variant(clip.variant)

    def problem(reason, raw):
        inbox.append(dict(reason=reason, run=clip.run, media=media, marker=raw))

    for row in rows:
        if not isinstance(row, dict):
            problem("invalid_marker", row)
            continue
        name, run, clock = row.get("event"), row.get("run", clip.run), row.get("clock", clip.clock)
        rules = [r for r in declaration.events if r.event == name and all(
            field_value(row, k) == v for k, v in r.where.items())]
        if len(rules) != 1 or run != clip.run:
            problem("wrong_run" if run != clip.run else "ambiguous_event" if rules else "unknown_event", row)
            continue
        rule, timestamp = rules[0], row.get("timestamp_ms")
        if not isinstance(clock, str) or not isinstance(timestamp, (int, float)) or isinstance(timestamp, bool) or not isfinite(timestamp):
            problem("unresolved_clock", row)
            continue
        at = timestamp if clock == "video_relative" else maps.get(clock, {}).get(timestamp)
        boundary = media.get("duration_ms", 0) if rule.phase in ("end", "exit") else last_frame_ms
        if at is None or at < 0 or at > boundary or not media["mime"].startswith("video/"):
            problem("unresolved_clock", row)
            continue
        family = {"enter": "screen", "exit": "screen", "start": "span", "end": "span", "point": "point"}[rule.phase]
        scope = (rule.subject, clock, family, rule.action)
        occurrence = row.get("occurrence")
        if occurrence is not None and (type(occurrence) is not int or occurrence < 0):
            problem("invalid_occurrence", row)
            continue
        if occurrence is None:
            if scope not in active:
                active[scope] = counters[scope]
                counters[scope] += 1
            occurrence = active[scope]
            if rule.phase in ("point", "exit", "end"):
                active.pop(scope)
        else:
            counters[scope] = max(counters[scope], occurrence + 1)
        groups[(scope, occurrence)].append((rule, at, row))
    for ((subject, clock, family, action), occurrence), events in groups.items():
        phases = [r.phase for r, _, _ in events]
        span = phases in (["start", "end"], ["enter", "exit"])
        if phases != ["point"] and not (span and events[0][1] < events[1][1]):
            for _, _, row in events:
                problem("unpaired_or_contradictory_marker", row)
            continue
        rule, at, first = events[0]
        provenance = dict(clock=clock, action=action, markers=[row for _, _, row in events],
                          mapped_video_ms=[t for _, t, _ in events])
        marks.append(Mark(**mark_base, subject=subject, event=rule.event, occurrence=occurrence, at_ms=at,
                          end_ms=events[-1][1] if span else None, provenance=provenance))
    return marks, inbox
