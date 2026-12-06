# FrameDiff

FrameDiff is a local toolkit for capturing, browsing, and comparing game recordings. Its browser Inspector also plays recorded routes.

## Quick start

Install FFmpeg and ffprobe, then run these commands from your game project.

```sh
pip install 'framediff[ui] @ https://github.com/Flanor-Studio/FrameDiff/releases/download/v0.2.0/framediff-0.2.0-py3-none-any.whl'
framediff ingest recording.mp4
framediff ui
```

The Inspector listens on localhost. Set `artifact_dir` in `observer.json` to choose where FrameDiff keeps its recordings and index.

Run `framediff update` to install the latest stable [GitHub release](https://github.com/Flanor-Studio/FrameDiff/releases/latest) in your existing pip or uv tool installation. On Windows, run `python -m framediff.cli update` with the Python that runs FrameDiff so the launcher can be replaced.

[Visual history](docs/visual-history.md) · [Playable replay](docs/playable-replay.md) · [Changelog](CHANGELOG.md)

## Development and releases

Branch from `dev` and target `dev` with development pull requests. For each release, open a pull request from `dev` to `main`. Use a merge commit to preserve the shared history for the next release. Once CI passes on `main`, tag the release commit with `vX.Y.Z` to trigger publishing.
