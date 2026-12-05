# FrameDiff evidence interfaces

The CLI envelope and adapter schema remain version 1. New capture manifests add
`bundle_version: 2`. A missing bundle version identifies legacy inputs.
`complete.json` lists SHA-256 hashes of the finalized inputs. Source files are
immutable after publication. Repair reconstructs catalog entries from disk.

## Media

- `build_frame_index(video_path, cache_dir=None) -> FrameIndex` records frames in
  presentation order. Its cache key includes SHA-256 and decoder version.
- `select_frame(index, at_ms) -> FrameSelection` picks the first presented
  frame at or after the request, measured from the first presented frame.
  A request beyond the index raises `SelectionError("frame_out_of_range", ...)`.
- `decode_frames(video_path, selections_and_paths) -> list[dict]` accepts
  `(FrameSelection, Path)` pairs in caller order and decodes their ordinals in one
  FFmpeg invocation. Returned dictionaries preserve the existing
  `extract_frame` keys and include `frame` with the serialized selection.
- `extract_frame(video_path, output_path, at_ms)` remains available.
  `crop_image` returns `crop_rect` for the effective local rectangle.

## Capture storage

`publication.publish_ingest(store, catalog, recording, manifest, *, manifest_path=None,
events_path=None, runtime_path=None)` and
`publication.publish_capture(store, catalog, adapter, manifest)` return
`(capture_dir, video_artifact, adapter_data)`. The caller supplies a generated
capture ID in the manifest. Explicit CLI scenario and build arguments override
values in supplied manifests. The publisher probes the staged recording and
sets its measured resolution. Legacy adapter manifests can use the staging
directory's basename as their capture ID. `publication.audit_captures(store, catalog)`
and `publication.reindex_captures(store, catalog)` return JSON-compatible reports.
`publication.sync_captures(store, catalog)` returns the count of newly cataloged
captures. To reconstruct new derived artifacts, read `artifact.json` inside each
`derived/<artifact-id>/` directory. Its path is relative to that directory.
Legacy flat derived files remain readable and are marked as legacy.

`Catalog.get_events(capture_id, event_name=None)` returns records in source
order with a zero-based `source_order` and per-name zero-based `occurrence`.
The source file stays in the bundle.

## Gameplay time

`time_sync.event_clock = "video_relative"` declares that an event's
`timestamp_ms + time_sync.event_offset_ms` is relative to the first video
frame. Optional `time_sync.precision_ms` describes known mapping uncertainty.
`"simulation"` allows alignment through `frames`, and a usable frame map can
also align a legacy event with simulation fields. Map records use
`encoded_pts_ms` for video-relative time and can supply `frame_index` for exact
frame identity. The simulation tick selector requires an exact recorded tick.
Simulation event mapping can use the first sample at or after the event's
simulation time or tick and reports its sampling delta when known. Missing
clocks or samples are reported with structured errors. Manual selection is
available on all captures.
