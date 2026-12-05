# Query visual history

Start with a subject name, an alias, a review-note phrase, or a known ID. The query interface returns compact JSON by default. Media is generated on request, and a query never advances a review.

```sh
framediff search "reward reveal" --rev main
framediff map --rev main --flow Rewards --limit 24
framediff neighbors victory.reveal --rev main
framediff history timeline victory.reveal --rev main --event reward_input --limit 12
framediff changes --base release-1 --head main --flow Rewards
framediff evidence victory.reveal --rev main --against approved --format clip \
  --variant '{"viewport":[96,160]}' --max-bytes 500000
```

`main` above is a project history branch. Use a recorded revision ID or release name to pin the source. `--branch` explicitly names the review branch. An exact variant is a JSON object containing all requested observed dimensions, such as viewport and locale. Use the returned `variant` to repeat a query. The full Inspector map and subject detail are still available with `framediff map --full` and `framediff history show`.

Check the result's `status`, `candidate.match`, `approved_reference`, and `fill_gap` before making a verdict. `ancestor` and `alternate_variant` identify older or different evidence. An approved clip may still be returned when candidate evidence is missing. The candidate and approved observations have independent addresses, native media metadata, source intervals and build information. The hash fragment in an observation's `address` opens that immutable evidence in the Inspector. Join it or a relative media URL to the loopback origin printed by `framediff ui`.

## Check a review in one call

```sh
framediff evidence settings --rev main --format review \
  --variant '{"viewport":[960,540],"locale":"en"}' --output settings-review.png
```

Review mode selects the branch's approved reference and reports both the exact comparison `status` and the policy `verdict`. `unchanged` and `within_policy` require no preview. `needs_review` and a recorded `request_changes` produce one labeled PNG, with up to three original frame samples per side for a video interval. The JSON carries both observation IDs, the approval decision ID, and native pixel counts for changed stills. For intervals, the digest covers the recorded pixels and timing, and differences go to review. Event and occurrence must match when recorded.

Use `fill_gap` to see the missing subject, revision, variant, and event. It includes the producer scenario when known from comparable evidence. A successful query can report missing, incompatible, or unavailable evidence. Read the `verdict` field. The optional CLI `--output` creates a new PNG only when the query produced a comparison, and fails if the destination already exists. The HTTP and Python interfaces accept `format=review` and return the same artifact handle.

## Python and IPython

```python
from framediff.history_reader import HistoryClient

history = HistoryClient("/path/to/checkout")
matches = history.search("reward reveal", rev="main")
subject_id = matches["items"][0]["id"]
answer = history.evidence(subject_id, rev="main", against="approved",
                          variant={"viewport": [96, 160]}, format="pair")
for handle in answer["artifacts"]:
    image_bytes = history.artifact_bytes(handle["id"])
    # In IPython or Jupyter with IPython installed:
    display(history.display(handle["id"]))
```

`map`, `neighbors`, `history`, `search`, and `changes` return at most 24 items by default, with an upper limit of 100. Pass `next_cursor` back with the same arguments to continue. A cursor becomes stale when the project journal changes. `HistoryQueryError.code` gives a stable machine-readable error code.

## Media limits

| Format | Output |
| --- | --- |
| `metadata` | Observation identifiers, match and approval context, native dimensions and original media links |
| `preview` | A PNG of the exact selected frame, resized only when needed |
| `region` | The marked region at native scale, with an explicit error if it exceeds the requested dimensions |
| `pair` | Before and after PNGs from the approved and candidate observations, separately labeled |
| `sheet` | Up to 12 evenly spaced original frame ordinals, each with its source time |
| `clip` | A silent MP4 preview of up to 4,000 source milliseconds for each requested side |
| `review` | A compact approved comparison and one labeled PNG when review is needed |

`max_size` caps each image dimension at up to 1,600 pixels and defaults to 720. `max_bytes` caps the combined encoded response media at up to 4,000,000 bytes. A handle reports the actual file size, dimensions, MIME type, checksum and applicable frame ordinals or source times. A clip offers a continuation offset when its marked interval extends past the preview window. Use the original URL to retrieve full-resolution evidence. Clip encoding and preview scaling are separate from the immutable original. Review decisions pin the original hash.

## CLI and HTTP clients

Call `framediff` with an argument array and parse standard output as JSON. Keep shell quoting out of generated arguments and keep diagnostic standard error separate. Check the numeric process return code and the envelope's `ok` field. The CLI puts stable query error codes in `error_details.code`. `framediff history artifact ARTIFACT_ID --output new-file.png` saves a generated handle when you need a local file.

Send GET requests to `/api/v1/history/query/map`, `search`, `neighbors`, `timeline`, `changes`, and `evidence` using the same snake-case argument names as Python. Responses match the CLI envelope's `data` object and carry `schema_version: 1`. Structured HTTP errors use `detail.code`. Handle URLs under `/api/v1/history/artifacts/` serve derived bytes and can be regenerated from their source observations after cache cleanup.
