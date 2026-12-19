# Linux capture and qualification

`framediff record` starts acquisition only when invoked. Use `--capabilities` to inspect the selected provider before granting access. The response identifies the provider, supported target kinds, stream formats, still and clip availability, audio availability, clock, and missing programs, elements or encoders. Both Linux providers currently produce silent clips. File ingest preserves audio supplied by the producer.

## Select and record a target

Without `--rev`, recording uses the current Git commit, working tree digest and branch when available. Repeated runs on the same build share a revision. Outside a committed Git checkout, each run creates a revision on the local history branch named `local`. Interactive X11 sessions without a window ID prompt you to click a window. Wayland uses the portal. Unknown mark names create screen subjects. An unmarked video contributes its first frame under `recording`. Use named marks to compare corresponding screens.

With `--rev`, choose an existing subject at the revision for stills and marks. A standalone still saves one native-size PNG, creates an observation and exits. A clip can be saved without adding any marks.

```sh
framediff record --provider wayland --capabilities
framediff record --provider wayland --target window --rev release-1 --still settings
framediff record --provider wayland --target monitor --rev release-1

framediff record --provider x11 --display :0.0 --capabilities
xwininfo -display :0.0 -root -tree
framediff record --provider x11 --target window --window-id 0x4600007 --rev release-1
framediff record --provider x11 --target monitor --monitor DP-1 --rev release-1 --still settings
framediff record --provider x11 --target screen --display :0.0 --rev release-1
```

Wayland uses the desktop's ScreenCast chooser. Its `AvailableSourceTypes` property determines the advertised target kinds. The helper needs system Python with D-Bus and GI bindings, GStreamer, and PipeWire. PNG requires `pngenc`. Clips use `vp8enc` and `webmmux`, followed by FFmpeg with libx264. Set `GOBS_DESKTOP_PYTHON` to select the interpreter containing those desktop bindings. [ScreenCast portal](https://flatpak.github.io/xdg-desktop-portal/docs/doc-org.freedesktop.portal.ScreenCast.html)

X11 uses FFmpeg with x11grab and `xwininfo` for physical pixel dimensions. Window selection requires a nonzero decimal or hexadecimal XID. `--target screen` selects the root of the chosen X screen. Named monitors require `xrandr --listactivemonitors`. Select a name from the capability report if more than one is active. X11 clips stage lossless FFV1 before H.264 publication. Provide enough temporary space for both files. [FFmpeg x11grab](https://ffmpeg.org/ffmpeg-devices.html#x11grab)

At the recorder prompt use `mark SUBJECT`, `still SUBJECT`, or `begin SUBJECT` and `end SUBJECT`. Commands refer to the last measured source frame. Enter `stop` to finalize or `cancel` to discard. Interactive EOF cancels. Each clip manifest maps its source presentation timestamps to relative encoded timestamps. X11 samples its selected target at a requested 30 Hz. Frame addresses use observed timestamps, including gaps between frames.

A detected size change aborts the recording. Start again at the new resolution. x11grab takes a fixed rectangle and can keep cropping a growing window. FrameDiff checks geometry during the session and before finalization. Wayland checks negotiated dimensions on each incoming buffer. A compositor may keep a fixed-size stream when the application resizes. The published dimensions always describe the acquired pixels.

## Qualification evidence

Local runs on 2026-11-21 used an x86_64 AMD Ryzen 9 9955HX, Omarchy Linux 7.2.15, FFmpeg 9.0.2, GStreamer 1.28.8, PipeWire 1.6.9, and Xvfb 21.1.26. File and adapter media and X11 windows were synthetic. The X server used a private MIT-MAGIC-COOKIE, a dedicated display and a 320 × 240 screen. The test window measured 81 × 73.

| Environment | Executed here | Outstanding qualification |
| --- | --- | --- |
| X11, private Xvfb | Standalone PNG of a window, whole screen and named monitor. Silent clip with an interval and a still. Growth, shrinkage, target destruction, invalid target, cookie denial, EOF, explicit cancel and a constrained encoder file size. | Physical multi-monitor mixed-DPI layout, live-window occlusion and compositor-specific behavior. |
| Wayland, Hyprland | The real portal reported window and monitor support. The base installation lacked VP8, WebM and PNG elements. With those plugins extracted privately, the capability probe reported both modes available. | Physical mixed-DPI, native portal backend failure cases and the GNOME/KDE/wlroots matrix below. |
| Wayland, synthetic source | Real GLib and GStreamer pipeline exercised one-buffer EOS, interval-independent still termination, resize, app EOS, control EOF, stop, session close and a write to Linux `/dev/full`. Mocked portal replies covered user dismissal, denial and picker cancellation. Variable-frame-rate evidence retained a missing frame interval and odd dimensions through encoding. | These results cover the shared helper. Portal behavior needs measurement in each desktop session. |
| GNOME, KDE Plasma, wlroots (e.g. Sway) | No sessions of these desktops were available on the reference host. | Native window/monitor permissions, marks, resize, app exit, interruption, disk pressure and mixed-DPI cases remain open for each desktop. |
| Headless file and adapter ingest | CLI and adapter subprocess tests imported real generated media, events, and runtime data, extracted frames and clips, and reopened captures. | Physical aarch64 run. |

The Linux CI matrix runs the full suite on Ubuntu 24.04 x86_64 and aarch64 for CPython 3.10 through 3.15. Workflow configuration alone records no passing result. Attach a successful run for each native architecture to the release evidence. [CI workflow](../.github/workflows/ci.yml)

### Reproduce the local assertions

Install the project with its dev and UI extras, FFmpeg/ffprobe, Xvfb, xauth, xwininfo, xrandr and libX11. Use a system Python with PyGObject and GStreamer base elements for the synthetic Wayland tests. The tests allocate their own X display. No desktop picker opens.

```sh
python -m pytest -q -rs tests/test_x11_recorder.py tests/test_wayland_recorder.py tests/test_adapter.py tests/test_cli.py
```

### Complete each physical session row

1. Record the OS, architecture, Python and FFmpeg versions, compositor and portal backend, two monitor scales, and the JSON from `record --capabilities`. Attempt only target kinds advertised by that backend.
2. Capture one standalone PNG and one silent clip for a disposable test application. Mark a frame and interval, stop, and reopen both observations. Verify native pixel dimensions, absence of audio, the interval endpoints and monotonically increasing mapped timestamps.
3. Move the window between displays with different scales, grow and shrink it, then close it during recording. Record what happens to the stream dimensions on each move and check the published receipt or cancellation. Re-open on the other output and repeat for a monitor.
4. Dismiss the chooser, deny access where the backend provides that option, and interrupt during selection and recording. Verify the chooser closes, the provider releases the stream and the project has no partial bundle.
5. Run a changing frame-counter fixture under load. Inspect source timestamps, retained gaps and matching encoded ordinals. In a disposable project on a small test filesystem, exhaust staging space and verify the error and cleanup. Keep the exact commands, native target dimensions, manifest frame rows, observation IDs and driver versions with the matrix result.
