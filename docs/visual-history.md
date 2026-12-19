# Visual history

Open **History** in `framediff ui` to browse a project's authored map and the evidence attached to it. Each screen, state, transition, overlay, and effect has an immutable subject ID. The map shows which subjects have been observed in the selected revision and variant. Use the list view for keyboard navigation, or export the filtered graph as an SVG.

## Try the walkthrough

Run these commands from the repository root with the checkout's version of `framediff` on PATH.

```sh
demo=$(mktemp -d)
printf '%s\n' '{"project_id":"demo"}' > "$demo/observer.json"
framediff --project "$demo" history apply tests/fixtures/visual-history/release.json
framediff --project "$demo" history apply tests/fixtures/visual-history/candidate.json
framediff --project "$demo" history show finish --rev release-1
framediff --project "$demo" history show finish --rev feature
framediff ui --project "$demo"
```

At `release-1`, open **Finish level** and play the recorded interval with context on either side. Open **Reward glow**, step to the next frame, then copy the link. The link contains the observation ID and frame ordinal. Choose `feature` to see **Results**, the renamed **Victory** screen. The transition has missing coverage on the feature branch. Its history still includes the ancestor evidence from `release-1`.

## Author a map and mark evidence

Save a JSON submission and pass its path to `framediff history apply`. The first two subjects in this example are declared before the transition that refers to them. A later submission can use their keys, aliases, or immutable IDs.

```json
{
  "revision": "release-1",
  "branch": "main",
  "submission": "settings-map-v1",
  "subjects": [
    {"key": "menu", "kind": "screen", "label": "Menu", "flow": "Settings"},
    {"key": "settings", "kind": "screen", "label": "Settings", "flow": "Settings"},
    {"key": "open-settings", "kind": "transition", "source": "menu", "target": "settings", "label": "Open settings", "flow": "Settings"}
  ]
}
```

```sh
framediff history apply map.json
framediff observe settings --rev release-1 --file settings.png --submission settings-still
framediff ingest walkthrough.mp4 --events events.jsonl
framediff observe open-settings --rev release-1 --capture CAPTURE_ID --at-ms 550 --end-ms 700
framediff history show open-settings --rev main
```

Use the capture ID returned by `ingest` or `capture`. A submission can also mark several observations together with an `observations` array. Its `file` values are relative to the submission file. Single-frame PNG, JPEG and WebP files are native stills. Video marks use milliseconds relative to the first presented frame, with an exclusive end for intervals. `--region X Y WIDTH HEIGHT` uses measured media pixels. The CLI records supplied event names, occurrences, setup and observed dimensions with the observation.

A revision has an explicit ID and optional `parents`. Start a branch by submitting a new revision with a parent and a `branch` pointer. Merge revisions with multiple parents require `map_parent` to choose the initial map topology. An optional `release` names a fixed revision. Pass `--producer-checkout PATH` to record Git provenance for the checkout that produced the evidence. When a Git checkout connects to an indexed commit through intervening commits, FrameDiff retains that ancestry and shows those commits as unsampled until evidence is recorded. For a separately supplied build, enter its producer metadata in `build` and use an explicit revision ID. The fixture submissions show a non-Git history with a revision-scoped rename.

Subject operations include `create`, `rename`, `alias`, `retire`, `relink`, `split`, and `merge`. Use `inside` for containment, including effects shared by multiple states. Split and merge declarations supply `predecessors`. To correct an observation assignment, add an entry with `observation`, `subject`, and `reason` to a submission's `corrections`, or use the selected observation's correction form. Each correction preserves the original observation and its link.

At a merge, use `{"op":"adopt","subject":"reward","source_revision":"feature-tip"}` to bring a subject from another direct parent into the selected map. Adoption keeps that subject's ID, observations, and review history. Adopt any missing dependencies as well, or supply revised relationships.

To request an exact variant, pass its observed dimensions as JSON, for example `--variant '{"viewport":[1920,1080],"locale":"en-US"}'`. Results report whether the observation is exact, inherited from an ancestor, or from an alternate variant. The Inspector marks missing coverage even when older evidence can be reopened. **Changed** and **unchanged** compare recorded visual content and timing with the nearest observed ancestor of the same variant.

## Compare revisions and motion

Open **Overview** to see what changed in a stored revision. Select **Baseline** to compare all mapped subjects against a release, branch or revision. The default uses the nearest previous observation. Choose a subject to open its pixel diff or play both recorded intervals. The list compares each recorded subject and variant with its nearest recorded ancestor, skipping revisions without a matching observation. It also reports observations that lack a comparable baseline.

```sh
framediff diff
framediff diff --head feature
framediff diff settings --head feature
```

With no `--head`, the CLI uses the most recently indexed revision. Record the updated page or frame at a new revision linked to the earlier one through `parents` before running the diff. Follow `next_cursor` with `--cursor` to check further observations, even if a page contains zero changes. Pass a subject key to get the matching evidence and pixel diff for an individual still or frame.

Choose **Compare revisions** on a subject to compare an explicit pair, use the merge base with another branch, or use a branch's approved evidence. A missing observation can still have an ancestor you can open. When the recorded graph contains more than one first observed change, each one has its own range of unsampled revisions. Record intermediate revision IDs and parents to see them in the range.

```sh
framediff changes game --base release-1 --head feature
framediff changes game --merge-base main --head feature
framediff changes game --against-approved main --head feature
framediff changes game --base release-1 --head feature --head-observation OBSERVATION_ID
framediff history motion BEFORE_OBSERVATION AFTER_OBSERVATION --event finish_pressed --occurrence 0
```

For stills and individual frames, choose **Side by side**, **Overlay**, **Diff**, or **Marked region**. The marked region needs matching native coordinates in both observations. For a policy, set the native mask rectangles, the channel tolerance from 0 to 255, and the fraction of unmasked pixels allowed to change. Saving through the Inspector scopes the policy to the chosen subject, revision and observed variant. In `framediff history apply`, a `policies` entry accepts `subject`, optional `variant`, `masks`, `channel_tolerance`, `allowed_changed_ratio`, and a `reason`. The most recent policy in the selected revision's map ancestry applies. At the same revision, a variant-specific policy takes precedence over a subject-wide policy. The comparison reports variation across available independent repeats on the same revision and variant. A pixel change above policy tolerance nominates the evidence for review.

For intervals, play both originals and align them on the same input event when investigating input-to-effect timing. FrameDiff resolves the event separately on each published capture's timeline. File-only marks require two manual timestamps and an explicit label because an event tag alone does not establish the input time. The reported onset is the first sampled departure from a pre-anchor reference frame in the marked region or full frame. Recovery is the first sampled return to it. Sampling gaps or a missing pre-anchor frame can withhold the onset difference. Recorded-video times and simulation times describe their respective clocks. Display latency is unmeasured.

## Review a branch

Open **Review queue**, select a branch, and open an observation. Approve the initial evidence, request changes without advancing the approval, supersede an approval, or withdraw the current reference. A saved decision carries its own permalink and the immutable observation and media hash. The branch's current reference has a separate address and can advance independently. Divergent inherited decisions at a merge are shown together. Choose the evidence you want and submit **Resolve approval conflict** with your reason.

```sh
framediff history review-queue feature
framediff history approved feature game --variant '{"viewport":[96,64]}'
framediff history review feature candidate-2 approve OBSERVATION_ID --reviewer 'Your name' --reason 'Checked native frames' --expected
framediff history decision DECISION_ID
framediff history show game --rev candidate-2 --branch feature
```

For each write, pass all decision IDs in the current reference's `expected` list. Pass `--expected` by itself for an empty list. If another reviewer advances the reference or the branch moves, reload the state and repeat the review against what you see. The first branch binding at a revision captures its inherited approval context. In particular, approve the shared base before creating a branch if the branch should inherit that approval. Capture-level review records and visual-history decisions authored before 0.6.0 remain available in their original scope.

## Use visual history outside the Inspector

- [CLI, Python and HTTP query guide](visual-history-queries.md)
- [Project declarations, assisted authoring and CI](visual-history-authoring.md)
- [Kashi Kari, Social Game 3D and browser pilot results](visual-history-pilots.md)
- [Portable project packs, backup and recovery](history-exchange-and-recovery.md)
- [Linux provider setup and qualification matrix](linux-capture-qualification.md)
- [Scale measurements and task benchmark](visual-history-benchmarks.md)

## Record a Wayland window

The optional helper uses the desktop's ScreenCast portal and PipeWire. It requires a system Python with PyGObject and D-Bus bindings, GStreamer with `pipewiresrc`, `videoconvert`, `vp8enc`, and `webmmux`, and the existing FFmpeg tools. Set `GOBS_DESKTOP_PYTHON` if the desktop bindings live under a different interpreter. Screen and window availability depends on the installed portal backend. [XDG ScreenCast documentation](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.ScreenCast.html)

```sh
framediff record --capabilities
framediff record --target window --rev release-1
```

Select a window in the system picker. In the recorder's terminal, enter `mark settings` for a frame, `begin open-settings` and `end open-settings` for an interval, or `still settings` for a native-size PNG from the selected stream. Enter `stop` to publish the capture and its marks, or `cancel` to discard the session. The monitor target can be requested with `--target monitor`. On a headless machine, use file or adapter ingest.

## Migrate and recover

`framediff history migrate` validates and indexes existing capture directories in place. Unassigned captures are visible from the map and listed with partial or unreadable inputs in `.framediff/history/migration-report.json`. Mark a valid capture by its existing ID.

The catalog upgrade saves a SQLite snapshot as `catalog.db.pre-history` next to the index. Upgrading an early visual-history catalog saves a `catalog.db.pre-v4` snapshot. The upgrade from 0.5.0 saves `catalog.db.pre-v5`. The upgrade from 0.6.0 saves `catalog.db.pre-v6`. Keep a current copy of the database for capture-level review and operation history. Keep the capture directories, `history/records`, and `history/objects` for original evidence, map changes, pixel policies and branch decisions. `framediff reindex` rebuilds the indexes and reports missing or corrupt history objects. Derived previews can be regenerated.

## Agent commands and CI

`framediff changes` reads the newest indexed revision by default. Pass `--head REV` to pin it. It skips unchanged observations and returns a separate count of uncovered active subjects. Follow `next_cursor` with `--cursor` even on pages with no changes. `framediff find TEXT` searches subject addresses, labels and review notes. The Library search also checks capture metadata, resolution and recorded events.

`framediff inspect SUBJECT` returns an observation ID, timing and links. An inherited observation is labeled `ancestor`. When a capture and subject share an ID, use `--rev` to select the subject. Paths beginning with `/api/` and links beginning with `#/` are relative to your local Inspector. `framediff compare SUBJECT --base BASE --head HEAD` reports changed pixel count, ratio and up to five regions. For recorded intervals add `--event NAME` to align motion.

```sh
framediff history slowdown attack --base release-1 --head candidate --event fire --threshold-ms 50
```

Use `framediff history motion BEFORE AFTER --event fire --trajectory` or **Plot center of visual changes** to see the center of RGB changes relative to the pre-event frame. This samples at most 120 frames at 32 × 32 within the marked region. Multiple objects, camera motion and lighting can move this center. For stills, global luminance SSIM provides an additional similarity measure over unmasked pixels. Pixel policies continue to determine review tolerance.

The slowdown command follows the selected map parent through merges. It compares the latest matching interval at each sampled revision to the fixed baseline, stops at the first observed onset increase of at least 50 ms and lists gaps. It requires event telemetry for both recordings. Recorded frame intervals describe the video file. They cannot measure physical display latency.

### Verification

Run verification after restoring the indexed project and publishing candidate evidence. A GitHub Actions step can use the same shell command as local CI.

```yaml
- name: Check indexed visual evidence
  run: framediff verify --against main --head candidate --fail-on changed missing --html review.html
```

The default baseline is the indexed map parent. Verification checks all pages. It returns JSON with totals and up to ten issue links. By default changed, new and missing observations require review. Use `--fail-on none` to report those without blocking. Ambiguous variants, conflicts and incompatible evidence still block. Select one variant with `--variant` when necessary. Applicable pixel policies can mark changed stills as `within_tolerance`. For approval-based publication use `history ci` with a producer manifest.

Exit 0 means the selected checks passed. Exit 2 signals review required for a valid verification request. Operational errors exit 1. Argument parsing errors also exit 2 and print usage on stderr.

The optional standalone report embeds issue previews, up to four seconds per clip, event metadata, build details and observation annotations. It requires a new output filename. Inspect it for sensitive evidence before sharing. Use a history pack to transfer original media.

### MCP

Install `pip install 'mcp>=1.9,<2'` alongside FrameDiff. Configure a local stdio client to launch `framediff --project /absolute/path/to/game mcp`. The tools are `changes`, `find`, `inspect`, `compare`, `verify` and `preview`. Only `preview` returns image bytes. The server exposes no authoring or capture tools.
