# Authoring a visual map

Publish the sample walkthrough from the repository root. Use a separate project directory if you want to inspect the fixture without adding it to your own history.

```sh
project=$(mktemp -d)
fixture=tests/fixtures/visual-history/authoring
framediff --project "$project" history ci "$fixture/session.json" --declaration "$fixture/visual-history.json"
framediff --project "$project" history show victory.reveal --rev walkthrough-1
framediff --project "$project" history inbox --rev walkthrough-1
```

The sample produces a native still of the game and a clip mark from 400 to 700 ms. The unrecognized glow marker remains in the inbox with the original media digest. Open an observation's `link` under your Inspector URL to see that exact selection. Rerunning the same CI command returns the original observation IDs and reevaluates review policy.

## Project declaration

Keep `visual-history.json` alongside `observer.json`. The file describes subjects, producer event mappings, expected variant dimensions and CI policy. The checked-in sample contains a complete declaration. [Example declaration](../tests/fixtures/visual-history/authoring/visual-history.json)

- Give each subject a project-unique `key` and a `kind` of `screen`, `state`, `transition`, `effect` or `overlay`. Use `label` for its display name and `flow` for a named journey. Reapplying the same key retains its immutable ID.
- Declare `inside` as an array of containing subject keys for state and overlay hierarchy. A transition takes both `source` and `target`. Dependencies may appear in any order in the declaration. Use ordinary history rename, alias and retirement operations when evolving stable keys.
- Each event rule matches the exact `event` name and optional `where` fields. For example, `"where": {"data.screen": "settings"}` matches the producer's nested `data.screen` value. Declare `subject`, optional `action`, and one `phase` per rule. Use `enter`/`exit` for screen visibility, `start`/`end` for effects or actions, and `point` for a single frame.
- `variant_dimensions` maps dimension names to allowed values. An empty array permits arbitrary observed values for that dimension. CI records supplied measurements and native media size. The policy's `required` entries can require specific observed dimensions.

Use `framediff history declare visual-history.json --rev BUILD --branch BRANCH` to publish the hierarchy before capturing media. The CI and suggestion commands also apply it.

## CI and event instrumentation

The producer manifest has `schema_version: 1`, a `clips` array, and either an explicit build revision and branch or a producer checkout supplied on the command line. For a synthetic or archived build, set `revision`, `branch`, optional `parents`, optional `map_parent` for merges, and optional `build` metadata. When measuring an actual Git build, pass `--producer-checkout PATH`. It records the commit, dirty digest, parents and branch. A detached checkout additionally needs the intended branch in the manifest. [Example session](../tests/fixtures/visual-history/authoring/session.json)

```sh
framediff --project "$project" history ci session.json --producer-checkout "$producer_checkout"
```

Each clip supplies a native PNG/JPEG/WebP still or MP4/WebM recording, a producer `run` ID, and an optional observed `variant` object. Set `subject` to link an entire file directly, or attach `events` as a JSONL path or an inline array. Paths are relative to the session manifest. A recorder can instead emit `"recording_error": "reason"` with an empty clips array when no footage could be produced.

A game or browser adapter can use its existing event names. For a visibility span, map these two rows to `enter` and `exit` for the same subject and action.

```jsonl
{"event":"panel_shown","timestamp_ms":100,"run":"job-18","clock":"video_relative","occurrence":0,"data":{"screen":"settings"}}
{"event":"panel_closed","timestamp_ms":650,"run":"job-18","clock":"video_relative","occurrence":0,"data":{"screen":"settings"}}
```

The clip can supply a default `clock`. For another clock domain, supply `clock_maps` on that clip with measured `[producer_ms, video_relative_ms]` pairs, such as `{"simulation": [[0,0],[2600,3000]]}`. Matching uses exact producer timestamps. The inbox retains unpaired, contradictory, ambiguous, unknown and unresolved markers for inspection. The mapper keeps occurrences separate per recording, run, subject, action, clock and marker family. Omitting `occurrence` numbers sequential pairs from zero. For overlapping instances, give both endpoints distinct explicit occurrence numbers. The stored observation retains the raw markers, source clock and mapped endpoints.

| CI outcome | Interpretation |
| --- | --- |
| `recording_failure`, exit 2 | The producer reported failure, supplied no media or supplied unreadable input. |
| `unmapped_evidence` count | Evidence entered the inbox and retains its original. `policy.fail_unmapped` controls whether this fails the job. |
| `needs_reference` | This candidate lacks comparable exact baseline evidence. |
| `visual_change` | Comparable candidate and reference differ in their selected native pixels or frame timing. |
| `unchanged` | Selected evidence matches the comparable reference. |
| `approved_change` | This exact observation is the active branch-approved reference. |
| `review_conflict` or `request_changes` | The branch has conflicting decisions or a reviewer requested changes. |
| `missing_coverage` | The current submission lacks a required subject or its requested variant dimensions. |

A successful publish exits zero. A coverage or review policy failure exits one and keeps the published evidence for review. `policy.require_review` gates on an active approval for this observation or equivalent unchanged evidence against an approved reference. A new candidate with no approved reference needs review, including when it matches the preceding unreviewed build. The summary includes outcome counts and links for up to 30 observations. The `submission` field can name a producer job for idempotent retries. Reusing a job identifier with changed input raises a conflict.

## Assisted authoring

```sh
framediff --project "$project" history suggest walkthrough.json --declaration visual-history.json --output proposals.json
framediff --project "$project" history author proposals.json decisions.json
```

A walkthrough session uses the same clip format. Start with `{"schema_version":1,"subjects":[]}` for a new map. Supply a clip `label` or a known subject ID when available. Set its `group` to `screen`, `overlay` or `loading` to control candidate kinds. Loading states use declared state subjects. A reviewer can choose a different subject for each interval, including an overlay within a longer unlabelled walkthrough.

The detector compares 16 × 16 RGB thumbnails with native presentation timestamps. It samples at most 1,200 frames per recording and proposes intervals with at least two sampled frames and 120 ms of stability. Native stills yield one suggestion. A recording without a qualifying interval enters the inbox. Proposals include the grouping, sample count, label and thumbnail signals, up to three candidate IDs, and a heuristic confidence score. The thresholds describe the implementation and the score is a ranking aid. Publication of the report retains the original and suggestions in portable history.

Inspect the report and put **one decision for each suggestion** in `decisions.json`. A reviewer supplies an explicit chosen subject for acceptance and a reason for each decision. The optional `subjects` array can declare the first subjects in a previously empty map. For example, adapt these IDs and times to the published report.

```json
{
  "reviewer": "walkthrough-author",
  "subjects": [
    {"key":"settings","kind":"screen"},
    {"key":"settings.loading","kind":"state","inside":["settings"]}
  ],
  "decisions": [
    {"suggestion":"suggestion-…1","action":"accept","subject":"settings","reason":"The heading and active tab identify Settings"},
    {"suggestion":"suggestion-…2","action":"split","segments":[
      {"subject":"settings.loading","end_ms":900},
      {"subject":"settings","end_ms":1600}
    ],"reason":"The loading indicator disappears at 900 ms"},
    {"suggestion":"suggestion-…3","action":"reject","reason":"The window was obscured"}
  ]
}
```

Split spans start at the proposal's recorded start. Segment ends increase through its exact end and each segment must contain a presented frame. Original proposal data and the author's choice remain in history. If an accepted match proves wrong, publish an assignment correction with `framediff history apply` on a child revision. The old revision still resolves the original assignment. The new revision associates the same observation ID and pixels with the corrected subject. [Recorded correction and import pilots](visual-history-pilots.md)
