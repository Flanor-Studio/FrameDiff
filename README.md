# FrameDiff

A reliable toolkit for developers and autonomous agents to capture, locate, inspect, and compare game evidence without requiring servers, vector databases, or LLM API keys.

## Features

- **Standardized capture bundles**: `manifest.json`, `video.mp4`, `events.jsonl`, `runtime.json`, and `derived/`.
- **Local Browser Inspector (`framediff ui`)**: Media-first developer tool for visual inspection, measured frame extraction, interactive coordinate-aware cropping, event timeline mapping, before/after comparisons, auditable operation history, and human review recording.
- **Media inspection & extraction**: Subprocess FFmpeg/ffprobe frame extraction with exact presentation timestamps (PTS), bounded clips, nested crops, and contact sheets.
- **Fast metadata & asset search**: Built-in SQLite + FTS5 full-text indexing with automatic capture discovery.
- **Before/after comparison**: Event-aligned side-by-side frames, synchronized video clips, diagnostic pixel differences, and compatibility caveat detection.
- **Machine-first JSON CLI & versioned REST API**: Deterministic JSON contracts, stderr diagnostics, and auditable operation logging.

---

## Installation & Startup

### 1. Basic CLI

```bash
pip install framediff
# Or using uv in a project:
uv add framediff
```

### 2. Verify a file recording

Install FFmpeg and ffprobe and make them available on `PATH`. Ingest recordings
from the original reproduction and the baseline run.

```bash
framediff ingest before.mp4 --scenario menu --build baseline
framediff ingest after.mp4 --scenario menu --build candidate
framediff compare BEFORE_ID AFTER_ID --before-ms 750 --after-ms 900 --no-clip
framediff doctor --audit
framediff reindex
```

Use the capture IDs returned by ingest. The comparison records the requested
and measured time of each frame and the IDs of the two extracted images.
A manifest can declare `time_sync.event_clock` as `video_relative` or supply
a simulation frame map. With either mapping, `framediff compare --event NAME` can
resolve an event independently in each capture. Occurrence indices start at zero.
Use a manual timestamp for older captures without a mapped clock.

### 3. With Local Inspector UI

```bash
pip install "framediff[ui]"
# Or with uv:
uv add "framediff[ui]"
```

Run the Inspector from any game project repository:

```bash
framediff ui [--project PATH] [--port PORT] [--no-open]
```

- `--project PATH`: Specifies game project directory (defaults to finding `observer.json` or git root).
- `--port PORT`: Selects a local port. If occupied, fails with a clear error. If omitted, automatically selects an available port (starting from 8484).
- `--no-open`: Prevents automatically launching the default browser.
- Binds **strictly to loopback** (`127.0.0.1`).

### Contributor Frontend & Wheel Build

Contributors building the frontend from source:

```bash
# 1. Compile TypeScript frontend to static assets
cd frontend
npm ci
npm run build

# 2. Build Python wheel with bundled assets
cd ..
uv build
```

The resulting wheel in `dist/` contains all compiled frontend assets in `framediff/ui_dist/`. An end-user installing the wheel can run `framediff ui` with zero Node or npm dependencies.

---

## Visual history

Open **Visual map → Visual history** to browse revision-scoped screens, transitions and effects. Compare revisions, align two recordings by an input event, or review evidence against a branch's approved reference. The walkthrough covers file import, Wayland marks, variants, review, and legacy migration. [Visual history guide](docs/visual-history.md)

## Playable game replay

Open **Replay** in `framediff ui` to search saved views, click recorded controls and watch the game respond. Each action plays production footage and opens the resulting view. Browse and play with the game closed. Select **Recapture this view** to rerun a saved route against the current build.

```sh
framediff replay list workshop         # Search published views
framediff replay show settings         # Find a saved view and its Inspector link
framediff replay capture settings      # Replay the shortest saved route to Settings
framediff replay capture               # Rebuild the complete declared replay
framediff replay explore settings      # Discover controls after following an input
```

See how agents discover new views and how adapters record them. [Playable replay guide](docs/playable-replay.md)

## Inspector Capabilities & User Journey

### 1. Capture Browser (`#/captures`)
- Lists real local captures with status (`completed` or `incomplete`), duration, resolution, build identity, seed, scenario, and event counts.
- Scenario and text search filters with sorting (date, duration).
- Background polling (every 5 seconds) discovers new CLI-created captures in real time without restarting.

### 2. Capture Detail Viewer (`#/captures/:id`)
- **Video Player**: HTML5 video with byte-range seeking, playback-rate selection (0.25x–2.0x), volume controls (or honest "No Audio" notification).
- **Event Timeline**: Proportional event markers along the timeline. Clicking seeks video to the event and exposes occurrence mapping.
- **Timing Model & Uncertainty**:
  - Displays approximate browser HTML video seek time vs exact extracted PTS vs simulation tick / time.
  - Exposes timing caveats: browser-decoded frame display is approximate; extracted frames use exact video presentation timestamps.
- **Interactive Cropping**:
  - Draw a rectangle directly over the rendered frame.
  - Coordinate transform math handles display scaling and letterboxing offsets to compute original image coordinates `[x, y, width, height]`.
  - Nested crops accumulate original coordinates while preserving parent provenance (`source_artifact_id`).
- **Runtime Snapshot**:
  - Displays recorded runtime objects, materials, vectors, and camera parameters.
  - Labeled with explicit scope (`recorded_runtime`).
  - Clear notice: historical snapshots do not silently interpolate state across frames.
- **Explicit Reviews**:
  - Record reviewer label, decision (`accepted`, `needs_work`, `inconclusive`), observations, hypotheses, and limitations.
  - Full revision history preserved in SQLite. Acceptance is an explicit user action; derivation success or difference metrics never set it.

### 3. Comparison Tool (`#/compare`)
- Select two captures (baseline vs target).
- Surfaces compatibility caveats: scenario mismatch, build differences, resolution differences, and seed differences.
- Alignment options: by shared gameplay event (with explicit occurrence index), by simulation tick, or by manual timestamp.
- Generates side-by-side aligned stills, pixel differences (measuring visual change, not test scores), and synchronized side-by-side video clips.

### 4. Activity & Operations (`#/activity`)
- Structured log of all CLI and UI service operations.
- Records operation ID, parent ID, caller (`CLI` vs `UI`), project/capture IDs, duration, start time, status (`queued`, `running`, `succeeded`, `failed`, `interrupted`), safe inputs, and outputs.
- Interrupted jobs from previous crashes or restarts are automatically reconciled on startup.

---

## Security & Local Boundaries

- **Loopback Only**: Server binds exclusively to `127.0.0.1`.
- **Host & Origin Validation**: Rejects requests with non-loopback Host headers. Mutations require origin/referer verification.
- **CSRF Protection**: All mutating endpoints (`POST`, `PUT`, `DELETE`) require a session-bound `X-CSRF-Token` header obtained via `GET /api/v1/session`.
- **Path Confinement**: Media streaming resolves canonical artifact IDs and strictly validates that file paths remain within project or artifact roots. Path traversal attempts are rejected with HTTP 403.
- **Safe Ranges**: Media streaming supports HTTP 206 Partial Content byte ranges for video and audio scrubbing.

---

## Project Agent Guidelines

1. **When to Open Evidence**: Open the Inspector (`framediff ui`) when a visual regression is reported, when comparing before/after scenario captures, or when examining runtime object properties alongside gameplay events.
2. **Artifact Creation vs Review**:
   - Creating an extracted frame, crop, or clip is a deterministic *derivation action*. It records execution provenance, not acceptance.
   - Marking evidence as `accepted` requires an explicit human or designated evaluator review record with recorded observations and limitations.
3. **Decoupled Simulation Timing**: Games using fixed-timestep physics (e.g. 60Hz sim with 20fps recording) decouple wall-clock time from simulation ticks. Look at `sim_tick` and `sim_time_ms` for deterministic comparisons rather than browser wall-clock timers.
