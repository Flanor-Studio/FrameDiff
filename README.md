# FrameDiff

FrameDiff is a local toolkit for capturing, browsing, and comparing game recordings. Its browser Inspector also plays recorded routes.

## Quick start

Install FFmpeg and ffprobe, then run these commands from your game project.

```sh
pip install 'framediff[ui]'
framediff ingest recording.mp4
framediff ui
```

The Inspector listens on localhost. Set `artifact_dir` in `observer.json` to choose where FrameDiff keeps its recordings and index.

[Visual history](docs/visual-history.md) · [Playable replay](docs/playable-replay.md) · [Changelog](CHANGELOG.md)
