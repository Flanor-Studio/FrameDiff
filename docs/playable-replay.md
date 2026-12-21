# Playable game replay

A replay is a collection of game views connected by recorded player inputs. The Inspector serves captured screenshots and transition clips, and the CLI returns the same graph with shareable links. Every recorded journey is available as a continuous source video. Each view is a specific game state, so the same screen can have separate entries for different tabs, progress, or settings. Browser playback supports the recorded actions for that state.

## Refresh a project

Run `framediff refresh` after changing the game. The adapter's `capabilities` response can list scenario names in `data.scenarios`. FrameDiff captures each name once and reserves `replay` for the journeys in the project's `replay.json`. A project can supply either source or both. Replay posters use `screen/view-id` as their Visual History keys. Approvals remain a separate review step.

Adapters can advertise optional operations in `data.operations`. FrameDiff calls `prepare` once before recording, `assets` to update the asset catalog and `finish_refresh` after publication for project-specific reports. The final hook receives the refresh summary in `parameters`, including the `captures` map from scenario names to capture IDs and `failed_scenarios` with any errors. A failed scenario produces a nonzero exit code while successful captures remain available.

## Open a published replay

Open **Visual map** in the Inspector to see **Recorded routes** for the active project. The graph starts at the game's recorded starting view and shows the actions that connect saved states, including return paths. Select a screenshot to open that state in Replay, or select an action label to play its transition and land at the destination. If the browser pauses autoplay, press **Play** in the video controls.

Open **Replay** to search the saved views. Use **Open source capture** or **Full recordings** there to inspect any frame in the original video. Use **Visual history** in Visual map to browse evidence by revision. Projects without a published replay open Visual history by default.

## Discover and save a route

1. Run `framediff replay explore` for the starting view or `framediff replay explore atlas level-1` to follow specific input IDs. The result includes a frame, its local path, the observed screen and state, and enabled controls with their positions. An agent can inspect that evidence, choose a control, and call the tool again to explore a new branch.
2. Save named views and input journeys in `replay.json` alongside `observer.json`. Declare the expected screen and optionally the phase and any state fields that identify the view. Give distinct states their own view IDs when the same input should lead to different places.
3. Run `framediff replay capture` to record and verify every journey. Successful runs publish a new Inspector replay. If a route fails or the observed state differs, FrameDiff keeps the last successful replay.
4. Use `framediff replay capture VIEW` or **Recapture this view** in the Inspector to record a fresh capture of one destination through its shortest saved route. The fresh capture has its own link.

```json
{
  "schema_version": 1,
  "start": "menu",
  "views": {
    "menu": {"screen": "menu", "label": "Main menu"},
    "settings": {"screen": "settings", "label": "Settings", "state": {"panel": "audio"}}
  },
  "journeys": {
    "settings-tour": [
      {"input": "settings", "target": "settings", "settle_ms": 350},
      {"input": "back", "target": "menu"}
    ]
  }
}
```

An adapter controls which input IDs are available. It can expose a keyboard input or a sequence of gameplay actions alongside button IDs. Those actions are available below the replay view when they have no on-screen rectangle. The optional `label` on a step overrides the recorded control label. `settle_ms` defaults to 350 milliseconds.

## Adapter requirements

Support the existing `capture` operation with `scenario: "replay"`. The request carries `parameters.steps` with an ordered list of `input` and `settle_ms` pairs. Start each journey in a fresh, isolated game with the same seed and build. Use the production input callbacks. Report invalid or unavailable inputs as errors.

Return the normal capture bundle with `manifest.json`, `video.mp4` and `events.jsonl`. Set `manifest.time_sync.event_clock` to `video_relative` with zero offset. A `replay.view` marks the first screenshot and the result of each step. Include the runtime screen, optional phase and scalar state fields, and visible controls with `[x,y,width,height]` rectangles in native recording pixels. The `replay.input` marks the start of the recorded action and must name the requested input.

```jsonl
{"event":"replay.view","timestamp_ms":200,"data":{"screen":"menu","controls":[{"id":"settings","label":"Settings","rect":[16,24,120,48]}]}}
{"event":"replay.input","timestamp_ms":350,"data":{"input":"settings"}}
{"event":"replay.view","timestamp_ms":800,"data":{"screen":"settings","state":{"panel":"audio"},"controls":[{"id":"back","rect":[16,24,100,48]}]}}
```

Use `framediff replay list QUERY` to search by view label, key, screen or phase. Use `framediff replay show` or `GET /api/v1/replay` to inspect the published graph. Use **Visual history** or `framediff changes` to compare revisions.
