# Changelog

All notable changes to FrameDiff will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.7.0] - 2026-12-25

### Added

- Add `framediff refresh --only <target>...` to refresh selected scenarios and/or `replay` without re-capturing every target.
- Add `framediff refresh -j/--jobs <N>` and adapter `max_parallel` and `scenario_priority` capability hints for concurrent refresh scheduling.
- Support extracting multiple timestamps in one call with `framediff frame <capture> --at-ms <ms>...` and `extract_frames_service()`.

### Changed

- Parallelize `framediff refresh` across scenarios, replay journeys, asset sync, transition clip extraction, and Visual History poster indexing.
- Speed up frame indexing with a packet-PTS fast path (with automatic frame-level fallback), cache FFmpeg version probes, and batch poster extraction per capture.
- Expose `FRAMEDIFF_PYTHON` to adapter subprocesses and skip unused status recomputation during replay poster publishing.

## [0.6.3] - 2026-12-24

### Fixed

- Open “Inspect diff” in a dedicated side-by-side comparison with a list of changes and one-at-a-time approval.
- Preserve adapter timeout errors on macOS when the exited process group can no longer be signaled.

## [0.6.2] - 2026-12-22

### Changed

- Set up Tab completion for Bash, Zsh, and Fish by default through the shell installer and `framediff update`.

## [0.6.1] - 2026-12-22

### Fixed

- Install Tab completion for Bash, Zsh, and Fish with `framediff completion <shell> --install` and document how to activate it in current and future sessions.

## [0.6.0] - 2026-12-21

### Added

- Add Tab completion for commands, flags, and choices in Bash, Zsh, Fish, and PowerShell.
- Bundle a FrameDiff skill for Claude Code, Codex, OpenCode, and Antigravity. Use `framediff --install` for detected agents or name an agent explicitly.
- Add grouped help, nested `framediff help` topics, terminal colors, and quiet and verbose logging.

### Changed

- Show numbered refresh stages and a timed terminal summary. Use `framediff refresh --json` for the full response with capture IDs and report paths.
- Sync the FrameDiff skill for installed agents during `framediff update`, including when the CLI is already current. Preserve locally edited skills and report any conflicts.

## [0.5.0] - 2026-12-21

### Added

- Run `framediff refresh` to capture adapter scenarios, sync assets, record playable journeys and index replay posters in Visual History.
- Adapters can prepare the game before capture and generate project-specific reports after publication.

## [0.4.1] - 2026-12-20

### Fixed

- Enforce loopback host and origin checks in the Inspector, including IPv6 and port matching. Require a session token for inspection requests and refresh expired tokens automatically.
- Protect project paths, capture metadata, and imported evidence. Preserve existing capture settings unless `init --force` is used, and coordinate concurrent SQLite writes and legacy config migration.
- Stream media with HTTP range and HEAD support. Fix nested Inspector links, video seeking, zoom and crop coordinates, and view cleanup.
- Bound frame-index and preview caches, X11 recording size, and embedded HTML previews. Improve FFmpeg and Wayland error handling and publish complete clips, reports, and replay metadata atomically.
- Apply pixel policies and native crop regions consistently in reviews and CI. Fix transparent comparison pixels, frame timing, search cursors, and variant-specific approvals.
- Restore consistent JSON for piped CLI output, report failed audits with a nonzero exit code, and preserve installed extras when updating. Package the optional MCP support as `framediff[mcp]`.

## [0.4.0] - 2026-12-20

### Added

- Add Git-like core CLI workflow: `framediff init` (stack auto-detection, `framediff.json` scaffolding, and safe legacy `observer.json` migration), `framediff snapshot` (zero-config folder/file snapshot with automatic screen/state/effect/transition/overlay classification and `--retire-missing`), `framediff status`, `framediff approve` (`--all`, `--retire`), and `framediff diff --human`.
- Add built-in Playwright web collector (`framediff snapshot --web`, optional `framediff[web]` extra) supporting pages, hover/click states, recorded animation/effect clips with event anchors, and automatic `replay.json` route publishing.
- Add unified visual status, approval, retirement, and snapshot endpoints (`/api/v1/status`, `/api/v1/status/approve`, `/api/v1/status/retire`, `/api/v1/snapshot`), live SSE synchronization (`/api/v1/events`, `/api/v1/sync-state`), and the `status` tool on the local stdio MCP server.
- Add a live-synced Inspector Overview (`statusView`) with real-time CLI↔UI updates, a header `Synced` indicator, clickable status filter chips, inline **Approve** / **Approve all** / **Re-capture** controls, and actionable empty states.

### Changed

- Streamline `framediff --help` around the 7 core commands (`init`, `snapshot`, `record`, `status`, `diff`, `approve`, `ui`) while keeping all advanced and legacy commands fully callable.
- Default new projects to `framediff.json` (in both Git and non-Git directories) while keeping read-only compatibility and automatic safe migration for legacy `observer.json`, `game-observer.json`, and `.observer.json` files.

## [0.3.0] - 2026-12-19

### Added

- Start a project with `framediff init` and record a Linux window without specifying a revision. Named marks create reusable screen subjects and recordings include Git context when available.
- Inspect indexed evidence with `changes`, `find`, `inspect SUBJECT` and `compare SUBJECT --base REV`. Connect agents through the optional read-only `framediff mcp` server.
- Run `framediff verify --against REV` for a paginated CI check with configurable failure conditions, pixel policies and optional standalone HTML reports.
- Trace the first observed response delay with `history slowdown`. Inspect recorded frame intervals, aligned playback and plots of the center of visual changes.
- Compare stills with adjustable overlays, a draggable split and a global luminance similarity score.

### Changed

- Open the Inspector on Overview with changes, missing coverage and a selectable baseline. Navigate through Explore, Compare, History and Library.
- Load map thumbnails on demand and reuse the current map until the revision, variant or history changes.
- Search the Library by screen, event, metadata, date or resolution and page capture results in SQLite.

## [0.2.0] - 2026-12-06

- Add `framediff update` to install the latest stable GitHub release.
- Add an Inspector review workspace with a branch-scoped queue, comparison tools, subject history, and evidence notes.
- Highlight changed regions in visual comparisons and share links to individual observations.
- Combine checksummed CI recording shards, evaluate partial coverage, and export reports that can be reevaluated after review.
- Require review when identical frames belong to different events or occurrences, and keep unresolved decisions in review navigation.

## [0.1.0] - 2026-12-06

- Add `framediff diff` and **Visual map → Visual diff** to compare stored pages and frames with their previous recorded versions.
- Open changed subjects in the Inspector to see the pixel diff, view the originals side by side, or play both recorded intervals.
- Improve Inspector navigation, media review, and capture filtering.
- Add `framediff --version` and ship the bundled Inspector in the GitHub release wheel.

## Development history

### Build 0.9.0

- Add explicit X11 screen, monitor and window targets, standalone Wayland and X11 stills, and provider capability and timing diagnostics.
- Back up and restore project stores with SQLite reviews and original media. Audit integrity and preview retention before applying it.
- Measure map, evidence and ingest performance at 100,000 observations and document the Linux qualification matrix.

### Build 0.8.0

- Map project-owned event declarations to evidence, author and correct suggestions from recorded walkthroughs, and publish from CI with coverage and review policies.
- Exchange project packs with checksummed records and optional incremental objects. Preserve immutable decisions and surface concurrent alternatives.

### Build 0.7.0

- Query map neighbors, history, changes and approved evidence from the CLI, loopback API or Python.
- Search keys, aliases and review notes. Request bounded images, native regions, contact sheets or clips with stable original-evidence links.

### Build 0.6.0

- Compare revisions, a branch and its merge base, or candidate evidence and a branch's approved reference. See exact and inherited evidence and the unsampled commits between known changes.
- Inspect native frames side by side, as an overlay or diff, or cropped to a shared marked region. Save justified masks and tolerances and see variation across repeated runs.
- Align motion using a common event occurrence or labeled manual anchors. Inspect onset, duration, recovery and sampling gaps on both original timelines.
- Approve, request changes, supersede, or withdraw evidence by branch. Resolve conflicting approvals explicitly and reopen decisions by immutable ID.

### Build 0.5.0

- Add an Inspector visual graph, accessible list and revision history with immutable observation and frame links.
- Browse coverage by branch, release and observed variant. Play marked transition and effect intervals, compare frames and export the filtered diagram.
- Preserve revision-scoped subject identities, corrections and review decisions in portable records and index them in SQLite.
- Add native-still and interval marks, optional Wayland ScreenCast recording, legacy capture migration and visual history reindexing.

### Build 0.2.0 (2026-11-18)

#### Added
- Apache-2.0 licensing for framediff codebase and third-party notices in `NOTICE`.
- Comprehensive compatibility policy in `COMPATIBILITY.md`.
- Shared frame indexing and deterministic PTS timeline decoding architecture.
- Staged capture and ingest publication with atomic completion records.
- Automated catalog reindexing and capture audit capabilities.
- Pre-compiled Inspector web assets bundled directly into wheel distribution.
- Portable headless Chromium verification harness with generated synthetic test fixtures.
- Multi-platform CI matrix supporting Python 3.10 and 3.15 on Linux, cross-platform file ingest smoke tests on Windows and macOS, and clean installed-wheel verification.
- Release workflow gating package publication behind owner approval.

#### Changed
- Bumped project version to `0.2.0`.
- Package source distributions exclude `frontend/node_modules` while wheel distributions bundle Inspector UI assets.
- Inspector server functions in clean environments without Node.js or development dependencies.
- Frontend dependency manifest and lockfile synchronized with reproducible clean builds.

#### Removed
- Committed `node_modules` artifacts from repository tracking.

### Initial prototype (2026-11-16)

#### Added
- Initial implementation of framediff CLI and local Inspector REST API.
- Adapter protocol for game client capture ingestion.
- Media frame extraction, image cropping, and pixel comparison utilities.
- Local SQLite catalog for captures, events, and reviews tracking.
