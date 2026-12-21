# Compatibility Policy

This document defines the compatibility, versioning, and platform support guarantees for FrameDiff.

## Semantic Versioning Guarantees

FrameDiff adheres to [Semantic Versioning 2.0.0](https://semver.org/).

- **Major releases (X.0.0)** may introduce breaking changes to public CLI flags, JSON output envelopes, or Python library interfaces.
- **Minor releases (0.X.0)** introduce backwards-compatible features, schema enhancements, or new commands.
- **Patch releases (0.X.Y)** provide backwards-compatible bug fixes, performance improvements, and documentation updates.

## Interface Contracts & Schemas

### 1. CLI Envelope & Exit Codes
- CLI JSON output adheres to `schema_version: 1`. On an interactive terminal, `init`, `snapshot`, `status`, `approve`, `refresh`, `update`, and `--install` use a human-readable format unless `--json` is set. Redirected and piped output from these commands is JSON.
- Standard keys (`schema_version`, `ok`, `data`, `error`) maintain consistent types.
- Success exits with return code 0; structured validation errors or operational failures return non-zero codes with actionable error details.

### 2. Capture Bundle Format
- **Bundle Version 2 (introduced in 0.2.0)**: New capture bundles include `bundle_version: 2` in `manifest.json` and a finalized `complete.json` manifest listing cryptographic SHA-256 hashes of input files. Source captures are immutable once published.
- **Legacy Captures**: Captures lacking `bundle_version` are treated as legacy (version 1) captures. FrameDiff preserves reading, indexing, and reviewing legacy captures without requiring data loss or bundle re-recording.
- **Derived Artifacts**: New derived artifacts are isolated under `derived/<artifact-id>/artifact.json`. Legacy flat derived artifacts remain readable and are marked as legacy evidence.

### 3. REST API (`/api/v1`)
- The Inspector web UI communicates with the backend via the `/api/v1/*` HTTP endpoints.
- Endpoints guarantee stable request/response schemas across minor versions.
- Runtime and source inspection use `POST /api/v1/inspect` with the session CSRF token.

## Platform & Runtime Support

| Platform | Python Versions | Core Features | Native Recording |
| :--- | :--- | :--- | :--- |
| **Linux (x86_64, aarch64)** | 3.10 – 3.15 | Ingest, Frame Index, Compare, UI, CLI | Wayland portal and X11 x11grab |
| **macOS (Apple Silicon / Intel)** | 3.10 – 3.15 | Ingest, Frame Index, Compare, UI, CLI | File Ingest Only |
| **Windows (x86_64)** | 3.10 – 3.15 | Ingest, Frame Index, Compare, UI, CLI | File Ingest Only |

Linux desktop and runtime verification results are tracked separately for each provider, target and architecture. [Linux qualification matrix](docs/linux-capture-qualification.md)

### System Prerequisites
- **FFmpeg**: Version 4.4 or higher (`ffmpeg` and `ffprobe` in system `PATH`).
- **Web Browser**: Modern Chromium, Firefox, or WebKit for the Inspector GUI.
- **Node.js**: Only required during frontend development or building from source; the distributed wheel bundles pre-compiled Inspector assets and requires no Node.js runtime.
