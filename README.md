# FrameDiff — See how your game evolves.

FrameDiff is a local toolkit for capturing, browsing, and comparing game recordings. Its browser Inspector also plays recorded routes.

## Quick start

Install FFmpeg and ffprobe. Install the release wheel or use `pip install '.[ui]'` from a source checkout.

```sh
pip install 'framediff[ui] @ https://github.com/Flanor-Studio/FrameDiff/releases/download/v0.5.0/framediff-0.5.0-py3-none-any.whl'
```

Run these commands in your game project on Linux.

```sh
framediff init
framediff record
framediff ui
```

Select your game window. Enter `mark main-menu` in the terminal while the menu is visible. Enter `stop` to save. The Inspector opens on **Overview**. Use **Library** to reopen the recording. For a single screenshot, use `framediff record --still main-menu`. Check [Linux capture requirements](docs/linux-capture-qualification.md) if the window picker doesn't open.

You can also import existing video with `framediff ingest recording.mp4`. Imported captures appear in **Library**. [Mark observations](docs/visual-history.md#author-a-map-and-mark-evidence) to include them in comparisons.

## Refresh an adapter project

After a game change, run `framediff refresh` in the project directory. FrameDiff records the scenarios advertised by the adapter, syncs supported assets, and runs the journeys in `replay.json`. It publishes the playable replay and indexes its posters in Visual History. Open `framediff ui` to review the new recordings.

## Check a build

After recording comparable revisions, use the same subject keys across builds. Replace `main` with an indexed reference or revision.

```sh
framediff changes
framediff find "main menu"
framediff inspect main-menu
framediff compare main-menu --base main
framediff verify --against main --html review.html
```

See [agent commands and CI](docs/visual-history.md#agent-commands-and-ci) for exit codes, review policies, motion regression discovery and optional MCP.

The Inspector listens on localhost. Set `artifact_dir` in `observer.json` to choose where FrameDiff keeps its recordings and index.

Run `framediff update` to install the latest stable [GitHub release](https://github.com/Flanor-Studio/FrameDiff/releases/latest) in your existing pip or uv tool installation. On Windows, run `python -m framediff.cli update` with the Python that runs FrameDiff so the launcher can be replaced.

[Visual history](docs/visual-history.md) · [Playable replay](docs/playable-replay.md) · [Changelog](CHANGELOG.md)

## Development and releases

Branch from `dev` and target `dev` with development pull requests. For each release, open a pull request from `dev` to `main`. Use a merge commit to preserve the shared history for the next release. Once CI passes on `main`, tag the release commit with `vX.Y.Z` to trigger publishing.
