# Exchanging and recovering visual history

## Share a release

Export from a checkout whose Observer configuration selects the project. A pack contains the project's immutable records in ancestry order, the SHA-256-addressed originals those records require and the capture sidecars needed to reopen recorded events and intervals.

```sh
framediff --project-dir ./game history pack-export ./release.pack --release v1
framediff --project-dir ./other-checkout history pack-import ./release.pack
framediff --project-dir ./other-checkout history pack-import ./release.pack
```

The release option ends the export at the first record that published that release name. Omit it to export through the current journal head, including reviews added later. Import reports the project's immutable ID and configuration key. Use that key as `project_id` in the receiving checkout's `observer.json` to make it the default. Observation and decision IDs and their Inspector links survive import. The second import reports zero new records and objects.

```sh
framediff --project-dir ./game history pack-export ./candidate.pack --base ./release.pack
framediff --project-dir ./other-checkout history pack-import ./candidate.pack
```

An incremental pack lists every required original and omits bytes already available through its base. Import the base chain first. Store packs on the team's existing CI artifact service, object store or release attachment system. Keep each base for at least as long as every dependent pack. Save the export's manifest checksum alongside its release. Local deep links resolve while the receiving Observer store retains the evidence. A remote archive link also depends on the artifact host's access controls and expiry. Archive checksums verify contents. Use your project's normal authenticated release channel to establish who produced a pack.

Two authors can update an approved reference from the same base while offline. On import, each decision keeps its original record parents, reviewer, reason and artifact. When the choices diverge, `history approved` returns both IDs as alternatives. A reviewer can inspect them and use `history review ... supersede` with both expected IDs to resolve the choice.

## Restore the complete store

```sh
framediff --project-dir ./game history backup ./game.backup
framediff history restore ./game.backup ./recovered-project
framediff --project-dir ./recovered-project history verify
```

Backup includes a SQLite snapshot, project configuration, `visual-history.json` when present, the portable journal, referenced originals, legacy capture bundles and registered artifacts. The snapshot retains database-only capture review revisions and operation history. For a custom declaration location, add `--config-file path/within/project.json`. A restore needs a new or empty directory. It verifies the archive, replays the journal, restores local paths and publishes the recovered directory after validation. An absolute or out-of-project artifact directory in the original configuration is relocated to `.game-observer`. Restore backups from your own trusted storage, since they contain project configuration, database schema and adapter settings. A project pack is sufficient for visual-history exchange. Use a backup to recover database-only legacy data.

`history verify` checks SQLite integrity, portable record replay, originals, registered artifacts and capture integrity. Its JSON report includes missing objects, unavailable observations and incomplete captures. Use `history audit` to rebuild the visual index from its journal.

## Retention

```sh
framediff --project-dir ./game history retention
framediff --project-dir ./game history retention --previews
framediff --project-dir ./game history retention --previews --apply
```

The first two commands report candidates and reclaimable bytes. All originals referenced by published records are pinned, including approved, superseded and exported release evidence. The third command removes unreferenced originals and regenerable previews. Private staging directories belong to their publishers. Cleanup takes an exclusive publication lease and rechecks references while holding the catalog writer lock.

## Linux recovery measurement

The Social Game 3D qualification copied its existing project store into a temporary directory and used SQLite's online backup API for its catalog. It verified the original columns of both accepted capture reviews, their two review revisions and all 29 operation records. Recovery checked every capture video's SHA-256 and all 81 restored artifact paths. One restore followed deletion of the disposable index. The second followed a simulated disk-full failure inside the schema migration. Each restored project used a fresh directory.

| Input and operation | Measured result |
| --- | ---: |
| Captures | 24 |
| Artifacts | 81 |
| Backup size | 296,101,386 bytes |
| Backup | 0.249 s |
| Restore after index loss | 0.332 s |
| Restore after interrupted migration | 0.318 s |

Measured on x86-64 Linux 7.2.15-1-omarchy with Python 3.15.2 and a temporary filesystem. These are local recovery timings with warm file caches. The separate fixture test also restores an immutable branch approval, resolves its subject and verifies original pixels.

```sh
.venv/bin/python tests/qualify_history_restore.py ../social-game-3d
.venv/bin/pytest -q tests/test_history_maintenance.py tests/test_visual_history_durability.py
```
