---
name: framediff
description: Capture and compare game or app visuals with FrameDiff. Use for visual regressions, recorded gameplay, playable replay, screenshot evidence, or Visual History checks.
---

# FrameDiff

Run FrameDiff from the game or app project. Use `framediff --project-dir PATH …` when working elsewhere. Run `framediff help COMMAND` for options and `framediff doctor` to check FFmpeg and the project adapter.

## Capture evidence

- If the project has a capture adapter, run `framediff refresh --json` to capture its scenarios, sync supported assets, and publish any `replay.json` journeys and posters. Check `data.failed_scenarios` even when the response includes successful captures.
- For existing media, use `framediff snapshot PATH --json`. For configured browser steps, use `framediff snapshot --web --json`.
- Use `framediff record --capabilities` to check desktop capture options. `framediff record` can require a user to choose a target and interact with the session.

## Investigate changes

1. Run `framediff status --json` for review state or `framediff find QUERY` to locate an indexed subject.
2. Compare with `framediff changes SUBJECT --base REV` or `framediff compare SUBJECT --base REV`. Use the same subject and variant across revisions. Resolve the intended baseline before drawing a conclusion.
3. Use `framediff evidence SUBJECT --help` to request a specific image, frame, or other bounded evidence. Use returned artifact paths in the review. For saved replay views, use `framediff replay list` and `framediff replay show VIEW`.
4. Use `framediff verify --against REV` for a regression gate. Check the exit status and report concrete changes, missing evidence, and any failed captures.

`framediff ui` opens the local Inspector for visual review. Approve or retire evidence only when the user asks to change the review baseline.
