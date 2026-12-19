# Visual history benchmarks

## Scale at 100,000 observations

The reference run on November 21, 2026 used an AMD Ryzen 9 9955HX (32 logical CPUs), Omarchy Linux 7.2.15 x86_64, Python 3.15.2, SQLite 3.53.1, FFmpeg 9.0.2 and Chromium 155. The generated corpus has 1,000 subjects, 100,000 observations, two shared originals and a three-revision history. Generation and indexing took 1.77 seconds and initially occupied 160,827,375 bytes. The generator batch-indexes already measured fixture frames. The concurrent ingest measurement uses the ordinary publication path.

```sh
python tests/benchmarks/history_scale.py /path/to/fresh-corpus --browser-framediff "$(command -v framediff)"
```

| Measurement | Median | p95 |
| --- | ---: | ---: |
| Latest and approved metadata | 2.61 ms | 2.71 ms |
| History page of 12 | 0.93 ms | 1.06 ms |
| Filtered map query | 4.49 ms | 4.77 ms |
| Full Inspector map payload | 105.87 ms | 114.70 ms |
| Branch diff page | 36.78 ms | 39.45 ms |
| Cached PNG preview | 0.90 ms | 1.03 ms |
| Filtered map to usable link, warm browser | 155.50 ms | 175.90 ms |

Warm service measurements use 30 calls each. Browser navigation uses 10 changes of the selected flow. The first filtered browser view rendered in 315.8 ms. The first metadata query in the measurement process took 3.39 ms. PNG generation took 1.85 ms and the first approved clip took 139.62 ms. The operating-system file cache was not explicitly cleared. Four workers completed 16 concurrent ingests with 16 distinct observation IDs in 88.15 ms. Sampled peak storage was 160,878,174 bytes.

### December 19 working tree

A second run used Linux x86_64, Python 3.10.21, SQLite 3.53.1 and headless Chrome 159 with the same corpus shape. The Inspector reuses one map while the revision, variant and record heads remain unchanged. The first filtered view took 315.5 ms. The ten subsequent flow switches measured time to a usable link. They do not wait for all thumbnails to decode.

| Operation | Samples | Mean | p95 |
| --- | ---: | ---: | ---: |
| CLI process through `--version` | 30 | 94.92 ms | 98.90 ms |
| Subject search | 30 | 4.44 ms | 5.10 ms |
| Cached PNG preview | 30 | 0.98 ms | 1.09 ms |
| Opaque 1080p pixel difference | 30 | 15.65 ms | 16.13 ms |
| Branch diff page | 30 | 42.06 ms | 46.94 ms |
| Full Inspector map payload | 30 | 120.05 ms | 142.56 ms |
| Warm browser map navigation | 10 | 32.07 ms | 56.30 ms |
| Warm browser review navigation | 10 | 94.97 ms | 107.10 ms |

Search matched subject metadata across 1,000 subjects in the 100,000-observation corpus. Pixel timing covers two decoded RGBA images with a 320 × 240 changed rectangle. It excludes decoding, connected regions, diagnostics and artifact publication. The full map payload exceeds 100 ms. These samples do not measure game frame rate, native capture cost, or seeking across many distinct videos.

## Same task with three toolsets

On November 22, 2026, three independent GPT‑6.2 Astra high sessions investigated the same generated project with a six-minute time limit and identical ground truth. The ordinary tools and 0.2.0 sessions had the recording, revision, and approval sidecars. The 0.9.0 session used its corresponding indexed history. The fixture preparer generated the media, sidecars and annotations and imported both versions in 2.40 seconds total. It did not measure human annotation effort.

The task asked for the portrait reward delay relative to an input marker, the first recorded revision and intervening gap, the scope of an approved redesign, and how to capture the missing landscape evidence. An independent agent graded all three answers without toolset labels using the same rubric.

| Toolset | Correct | False approvals | False alarms | Gaps handled | Time to answer | Reviewer time | Measured calls | Text delivered | Media delivered |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| FFmpeg and standard tools | 5/5 | 0 | 0 | 2/2 | ~40 s | ~6 s | 10 | 6,538 B | 0 B |
| FrameDiff 0.2.0 | 5/5 | 0 | 0 | 2/2 | ~50 s | ~10 s | 22 | 13,644 B | 0 B |
| FrameDiff 0.9.0 working tree | 5/5 | 0 | 0 | 2/2 | ~49 s | ~13 s | 24 | 64,255 B | 0 B |

All three found +200 ms delay at `r3` with `r2` unsampled, preserved the intentional redesign approval on `accessible`, and asked for a new `r3` landscape run with `reward_input`. The current build supplied immutable observation and decision IDs. The other reports supplied file or frame locators. The current build returned more text and made more calls on this fixture. Byte counts cover subprocess output forwarded by the wrapper. Media processing occurred locally, and no binary media was forwarded to the sessions. Reviewer times are approximate, from a single agent reading the same fixture sequentially. One synthetic task does not establish comparative performance on real projects.

Reproduce the setup with FrameDiff 0.2.0 installed from commit `166771a` in a separate environment.

```sh
python tests/benchmarks/history_task.py prepare /path/to/fresh-task --legacy-framediff /path/to/0.2/bin/framediff
python tests/benchmarks/history_task.py run /path/to/task-log.jsonl cat /path/to/fresh-task/TASK.md
```

Give separate sessions the same task and time limit. Use the wrapper for every external command, with separate logs. Sum each log's `text_bytes` and `media_bytes`, and count wrapper invocations. Evaluate all responses against the known fixture timing, branch, and coverage outcomes.
