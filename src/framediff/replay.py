"""Capture production input journeys and publish their playable recording map."""

from __future__ import annotations

from pathlib import Path
from tempfile import NamedTemporaryFile
import json
import re

from pydantic import BaseModel, ConfigDict, Field

from framediff.adapters import AdapterClient
from framediff.contracts import CaptureManifest
from framediff.publication import publish_capture
from framediff.service import extract_clip_service, extract_frame_service

REPLAY_LINK = "#/replay"
ID_PATTERN = r"^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$"


class ReplayModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class View(ReplayModel):
    label: str = Field(min_length=1)
    screen: str = Field(pattern=ID_PATTERN)
    phase: str | None = Field(default=None, pattern=ID_PATTERN)
    state: dict[str, str | int | bool | None] = Field(default_factory=dict)


class Step(ReplayModel):
    input: str = Field(pattern=ID_PATTERN)
    target: str = Field(pattern=ID_PATTERN)
    label: str | None = Field(default=None, min_length=1)
    settle_ms: int = Field(default=350, ge=150, le=10000)


class Plan(ReplayModel):
    schema_version: int = Field(ge=1, le=1)
    start: str = Field(pattern=ID_PATTERN)
    views: dict[str, View] = Field(min_length=1)
    journeys: dict[str, list[Step]] = Field(min_length=1)


class Control(ReplayModel):
    id: str = Field(pattern=ID_PATTERN)
    label: str | None = None
    rect: tuple[float, float, float, float]


class Observation(ReplayModel):
    screen: str = Field(pattern=ID_PATTERN)
    phase: str | None = Field(default=None, pattern=ID_PATTERN)
    state: dict[str, str | int | bool | None] = Field(default_factory=dict)
    controls: list[Control] = Field(default_factory=list)


def load_plan(path):
    plan = Plan.model_validate_json(path.read_text(encoding="utf-8"))
    if plan.start not in plan.views:
        raise ValueError(f"Unknown replay start view {plan.start!r}")
    if any(not re.fullmatch(ID_PATTERN, key) for key in (*plan.views, *plan.journeys)):
        raise ValueError("Invalid view or journey ID")
    reached = {plan.start}
    actions = {}
    for journey in plan.journeys.values():
        source = plan.start
        for step in journey:
            if step.target not in plan.views:
                raise ValueError(f"Unknown replay target {step.target!r}")
            route = (source, step.input)
            if route in actions and actions[route] != step:
                raise ValueError(f"Conflicting outcome for {step.input!r} at {source!r}. Give different game states separate view IDs.")
            actions[route] = step
            reached.add(step.target)
            source = step.target
    if missing := plan.views.keys() - reached:
        raise ValueError(f"Unreachable replay views: {', '.join(sorted(missing))}")
    return plan


def read_replay(store, view=None):
    path = store.base_dir / "replay.json"
    if not path.is_file():
        raise FileNotFoundError("Run framediff replay capture to publish a playable replay.")
    replay = json.loads(path.read_text(encoding="utf-8"))
    if view is None:
        return replay
    if view not in replay["views"]:
        raise ValueError(f"Unknown replay view {view!r}")
    return replay["views"][view]


def list_views(store, query=""):
    replay = read_replay(store)
    fields = ("key", "label", "screen", "phase", "link")
    query = query.strip().casefold()
    views = []
    for view in replay["views"].values():
        searchable = " ".join(view[field] or "" for field in fields[:-1]).casefold()
        if query in searchable:
            views.append({field: view[field] for field in fields} | {"actions": len(view["actions"])})
    return {"start": replay["start"], "build": replay["build"], "views": views}


def _record(root, config, store, catalog, steps, name):
    capture_id = store.generate_capture_id("replay")
    _, video, _ = publish_capture(
        store, catalog, AdapterClient(config, project_dir=root),
        CaptureManifest(capture_id=capture_id, project_id=config.project_id, scenario="replay"),
        parameters={"steps": steps}, timeout=900,
    )
    manifest = catalog.get_capture(capture_id)
    views, inputs = [], []
    for event in catalog.get_events(capture_id):
        if event.event == "replay.view":
            observation = Observation.model_validate(event.data)
            controls = observation.controls
            if len({control.id for control in controls}) != len(controls):
                raise ValueError(f"{name}: duplicate replay control IDs")
            for control in controls:
                x, y, w, h = control.rect
                if min(x, y) < 0 or min(w, h) <= 0 or x + w > video.width or y + h > video.height:
                    raise ValueError(f"{name}: replay control {control.id!r} is outside the recording")
            views.append((event.timestamp_ms, observation))
        elif event.event == "replay.input":
            index = len(inputs)
            if index >= len(steps) or (event.data or {}).get("input") != steps[index]["input"]:
                raise ValueError(f"{name}: unexpected recorded replay input")
            inputs.append(event.timestamp_ms)
    if manifest.time_sync.event_clock != "video_relative" or manifest.time_sync.event_offset_ms:
        raise ValueError(f"{name}: replay events require a video-relative clock")
    if len(views) != len(steps) + 1 or len(inputs) != len(steps):
        raise ValueError(f"{name}: expected a view before the first input and one after every input")
    if views[0][0] < 0 or views[-1][0] >= video.duration_ms or any(
        not before <= pressed < after for (before, _), pressed, (after, _) in zip(views, inputs, views[1:])
    ):
        raise ValueError(f"{name}: replay event timestamps are out of order or outside the video")
    return capture_id, manifest.build, video, views, inputs


def _view(store, catalog, recording, index, key, view=None):
    capture_id, _, video, views, _ = recording
    time, observation = views[index]
    poster, _ = extract_frame_service(store, catalog, capture_id, time)
    return {
        **observation.model_dump(), "key": key, "label": view.label if view else observation.screen,
        "capture_id": capture_id, "capture_link": f"#/captures/{capture_id}?t={time}",
        "at_ms": time, "poster": poster.id, "poster_path": poster.path,
        "size": [video.width, video.height], "link": f"{REPLAY_LINK}?view={key}", "actions": [],
    }


def explore(root, config, store, catalog, inputs):
    if any(not re.fullmatch(ID_PATTERN, value) for value in inputs):
        raise ValueError("Invalid replay input ID")
    steps = [{"input": value, "settle_ms": 2400} for value in inputs]
    recording = _record(root, config, store, catalog, steps, "explore")
    view = _view(store, catalog, recording, len(steps), "explore")
    return view | {"inputs": inputs, "link": view["capture_link"]}


def capture_replay(root, config, store, catalog, target=None):
    plan = load_plan(root / "replay.json")
    if target is not None:
        if target not in plan.views:
            raise ValueError(f"Unknown replay view {target!r}")
        prefixes = [[]] if target == plan.start else [
            steps[:index + 1] for steps in plan.journeys.values() for index, step in enumerate(steps)
            if step.target == target
        ]
        steps = min(prefixes, key=len)
        journeys = {"target": steps}
    else:
        journeys = plan.journeys

    captured = {}
    runs = []
    builds = set()
    for name, steps in journeys.items():
        recording = _record(root, config, store, catalog, [step.model_dump(include={"input", "settle_ms"}) for step in steps], name)
        capture_id, build, _, observations, inputs = recording
        builds.add(build)
        runs.append({"key": name, "link": f"#/captures/{capture_id}", "capture_id": capture_id})
        keys = [plan.start, *(step.target for step in steps)]
        for index, key in enumerate(keys):
            observation = observations[index][1]
            expected = plan.views[key]
            if observation.screen != expected.screen or (expected.phase is not None and observation.phase != expected.phase):
                raise ValueError(f"{name}/{key}: expected {expected.screen}/{expected.phase}, observed {observation.screen}/{observation.phase}")
            for field, value in expected.state.items():
                actual = observation.state.get(field)
                if field not in observation.state or type(actual) is not type(value) or actual != value:
                    raise ValueError(f"{name}/{key}: expected {field}={value!r}, observed {actual!r}")
            if target is None and key not in captured:
                captured[key] = _view(store, catalog, recording, index, key, expected)
        if target is not None:
            view = _view(store, catalog, recording, len(steps), target, plan.views[target])
            return view | {"link": view["capture_link"]}
        for index, step in enumerate(steps):
            source = captured[keys[index]]
            if any(action["input"] == step.input for action in source["actions"]):
                continue
            control = next((control for control in observations[index][1].controls if control.id == step.input), None)
            if control is not None:
                poster_control = next((item for item in source["controls"] if item["id"] == step.input), None)
                if poster_control is None or poster_control["rect"] != control.rect:
                    raise ValueError(f"{name}/{source['key']}: {step.input!r} is in a different place. Give different layouts separate view IDs.")
            clip, _ = extract_clip_service(store, catalog, capture_id, inputs[index], observations[index + 1][0])
            source["actions"].append({
                "input": step.input, "label": step.label or (control.label if control else None) or step.input,
                "target": step.target, "clip": clip.id, "rect": control.rect if control else None,
            })
    if len(builds) != 1:
        raise ValueError("Game build changed while recording the replay. Run the capture again.")
    replay = {
        "schema_version": 1, "start": plan.start, "build": builds.pop(),
        "link": REPLAY_LINK, "views": captured, "journeys": runs,
    }
    # A failed route or interrupted write leaves the preceding playable replay intact.
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=store.base_dir, delete=False) as output:
        pending = Path(output.name)
        try:
            json.dump(replay, output, ensure_ascii=False)
            output.close()
            pending.replace(store.base_dir / "replay.json")
        finally:
            pending.unlink(missing_ok=True)
    return replay
