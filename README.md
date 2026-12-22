# FrameDiff — See how your game evolves.

FrameDiff is a local toolkit for capturing, browsing, and comparing game recordings. Its browser Inspector also plays recorded routes.

## Quick start

Install FFmpeg, ffprobe, and uv. The installer adds FrameDiff and sets up Tab completion for Bash, Zsh, or Fish.

```sh
curl -fsSL https://raw.githubusercontent.com/Flanor-Studio/FrameDiff/main/install.sh | sh
```

For an existing Python environment, you can install the [release wheel](https://github.com/Flanor-Studio/FrameDiff/releases/latest), or use `pip install '.[ui]'` from a source checkout. After a direct pip install, run `framediff completion --install` to set up completion.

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

Refresh shows numbered stages on stderr and a timed summary in the terminal. Use `framediff refresh --json` for the full result with capture IDs and report paths, or `framediff --quiet refresh --json` to suppress routine progress. Piped stdout contains JSON automatically.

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

[Visual history](docs/visual-history.md) · [Playable replay](docs/playable-replay.md) · [Changelog](CHANGELOG.md)

## Terminal and agent setup

Run `framediff help` for the command list or `framediff help replay capture` for a nested command. FrameDiff uses terminal colors in Ghostty and other ANSI terminals. Set `NO_COLOR=1` for plain text or `FORCE_COLOR=1` to preserve color in diagnostics when redirected. `--verbose` adds debug output and tracebacks.

The shell installer and `framediff update` install completion for Bash, Zsh, or Fish automatically. To install it manually, run `framediff completion bash --install` with
`bash-completion` enabled, or use `framediff completion fish --install` with Fish.
Open a new terminal after installation. For Zsh, run
`framediff completion zsh --install` and add `fpath=(~/.zfunc $fpath)` to
`~/.zshrc` before `compinit`.

Run the line for your shell to enable completion in the current session.
You can also add it to your shell startup file (PowerShell uses `$PROFILE`).

| Shell | Setup |
| --- | --- |
| Bash | `eval "$(framediff completion bash)"` |
| Zsh | `eval "$(framediff completion zsh)"` |
| Fish | `framediff completion fish \| source` |
| PowerShell | `framediff completion powershell \| Out-String \| Invoke-Expression` |

For the Zsh `eval` command, load completion after `compinit`.

Run `framediff --install` to install the bundled skill for agents FrameDiff detects through their command or user configuration. Select one with `framediff --install claude`, `framediff --install codex`, `framediff --install opencode`, or `framediff --install antigravity`. Use `framediff --install all` to install for all four.

Run `framediff update` to install the latest stable release in your pip or uv tool installation and sync the FrameDiff skill for detected agents, even when the CLI is already current. Locally edited skills are preserved and reported as conflicts. On Windows, run `python -m framediff.cli update` with the Python that runs FrameDiff so the launcher can be replaced. [Stable GitHub release](https://github.com/Flanor-Studio/FrameDiff/releases/latest)

## Development and releases

Branch from `dev` and target `dev` with development pull requests. For each release, open a pull request from `dev` to `main`. Use a merge commit to preserve the shared history for the next release. Once CI passes on `main`, tag the release commit with `vX.Y.Z` to trigger publishing.
