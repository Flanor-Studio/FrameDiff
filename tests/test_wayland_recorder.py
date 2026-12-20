"""Wayland capture contracts exercised without opening a portal or reading the desktop."""
import json
import os
from pathlib import Path
import subprocess
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from framediff import recorder, wayland_helper
from framediff.catalog import Catalog
from framediff.contracts import ProjectConfig
from framediff.history import VisualHistory
from framediff.history_media import passthrough_flags
from framediff.history_models import Submission
from framediff.store import ArtifactStore


def record_args():
    return SimpleNamespace(rev="test", capabilities=False, target="window")


@pytest.mark.parametrize("code,exception", [(1, wayland_helper.SelectionCancelled), (2, ValueError)])
def test_dismissed_portal_requests_release_signal_subscription(code, exception):
    bus, glib = Mock(), Mock()
    bus.get_unique_name.return_value = ":1.42"
    def respond(options):
        callback = bus.add_signal_receiver.call_args.args[0]
        callback(code, {})
        return f"{wayland_helper.DESKTOP}/request/1_42/{options['handle_token']}"
    with pytest.raises(exception):
        wayland_helper.portal_request(bus, glib, respond)
    bus.add_signal_receiver.return_value.remove.assert_called_once()


def test_cancel_during_picker_closes_the_outstanding_request():
    from contextlib import contextmanager

    bus, glib = Mock(), Mock()
    bus.get_unique_name.return_value = ":1.42"
    commands = Mock()
    @contextmanager
    def watch(glib, handle, fail):
        glib.MainLoop.return_value.run.side_effect = lambda: handle("cancel")
        yield
    commands.watch = watch
    with pytest.raises(wayland_helper.SelectionCancelled):
        wayland_helper.portal_request(bus, glib, lambda options: "/picker", commands=commands)
    bus.get_object.assert_called_once_with(wayland_helper.DEST, "/picker")
    bus.get_object.return_value.Close.assert_called_once_with(dbus_interface="org.freedesktop.portal.Request")
    assert bus.add_signal_receiver.return_value.remove.call_count == 1


@pytest.mark.parametrize("result", [
    dict(cancelled=True, marks=[], pts_ns=[10]),
    dict(cancelled=False, marks=[], pts_ns=[]),
    ValueError("Portal session closed"),
])
def test_interrupted_or_empty_capture_leaves_nothing_published(tmp_path, monkeypatch, result):
    store = ArtifactStore(tmp_path)
    helper = Mock(side_effect=result) if isinstance(result, Exception) else Mock(return_value=result)
    monkeypatch.setattr(recorder, "helper", helper)
    if isinstance(result, Exception):
        with pytest.raises(ValueError, match="Portal session closed"):
            recorder.record(record_args(), ProjectConfig(), store, None)
    else:
        assert recorder.record(record_args(), ProjectConfig(), store, None) == dict(cancelled=True, observations=[])
    assert not list(store.captures_dir.iterdir())
    assert not list(store.staging_dir.iterdir())
    assert not (store.base_dir / "history").exists()


def test_variable_rate_stream_preserves_native_still_and_interval(tmp_path, monkeypatch):
    store = ArtifactStore(tmp_path)
    catalog = Catalog(tmp_path / "catalog.db")
    history = VisualHistory(store, catalog, "demo")
    history.apply(Submission(revision="test", subjects=[dict(kind="screen", key="s")]), tmp_path)
    source_times = [1_123_456_789 + offset * 1_000_000 for offset in (0, 125, 375, 500)]
    def synthetic_stream(stage, target):
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=65x51:rate=8",
                        "-vf", "select='not(eq(n,2))'", "-frames:v", "4", *passthrough_flags(),
                        "-pix_fmt", "yuv420p", "-c:v", "libvpx", str(Path(stage) / "stream.webm")], check=True)
        return dict(cancelled=False, marks=[dict(subject="s", frame=1, end=3),
                                            dict(subject="s", frame=2, still=True)], pts_ns=source_times)
    monkeypatch.setattr(recorder, "helper", synthetic_stream)
    receipt = recorder.record(record_args(), ProjectConfig(project_id="demo"), store, catalog)
    interval, still = (history.observation(key) for key in receipt["observations"])
    assert (interval["at_ms"], interval["end_ms"]) == (125, 625)
    assert interval["last_frame"] == 3
    assert interval["variant"]["viewport"] == [65, 51]
    assert interval["run"] == still["run"] == receipt["capture"]
    assert (still["media"]["width"], still["media"]["height"], still["media"]["mime"]) == (65, 51, "image/png")
    assert "at_ms" not in still
    bundle = store.get_capture_dir(receipt["capture"])
    manifest = json.loads((bundle / "manifest.json").read_text())
    assert manifest["resolution"] == [65, 51]
    assert manifest["time_sync"]["event_clock"] == "video_relative"
    assert [frame["source_pts_ns"] for frame in manifest["frames"]] == source_times
    assert [frame["encoded_pts_ms"] for frame in manifest["frames"]] == [0, 125, 375, 500]
    events = [json.loads(line) for line in (bundle / "events.jsonl").read_text().splitlines()]
    assert [e["frame_index"] for e in events] == [1, 2]


# Exercise the real GLib loop and Gst probes with a synthetic source when the
# optional system bindings are available. The fake session never opens D-Bus.
SYNTHETIC_PIPELINE = """
import importlib.util
import json
import os
import sys
from unittest.mock import Mock
try:
    import gi
    gi.require_version("Gst", "1.0")
    from gi.repository import GLib, Gst
except (ImportError, ValueError):
    sys.exit(77)
sys.path.insert(0, os.path.dirname(sys.argv[1]))
spec = importlib.util.spec_from_file_location("helper", sys.argv[1])
helper = importlib.util.module_from_spec(spec)
spec.loader.exec_module(helper)
Gst.init(None)
if not all(Gst.ElementFactory.find(n) for n in ("videotestsrc", "identity", "fakesink")):
    sys.exit(77)
source = "videotestsrc is-live=true"
if sys.argv[2] in ("eos", "still"):
    source += " num-buffers=1" if sys.argv[2] == "still" else " num-buffers=4"
if sys.argv[2] == "full":
    pipeline = Gst.parse_launch(source + " ! identity name=encoder ! filesink location=/dev/full buffer-mode=unbuffered")
else:
    pipeline = Gst.parse_launch(source + " ! capsfilter name=size caps=video/x-raw,width=64,height=48 "
                                "! identity name=encoder ! fakesink")
bus = Mock()
r, w = os.pipe()

def close_portal():
    bus.add_signal_receiver.call_args.args[0]()
    return False

def commands():
    if sys.argv[2] == "close":
        os.write(w, b"partial command")
        GLib.timeout_add(50, close_portal)
    elif sys.argv[2] == "stop":
        os.write(w, b"mark a\\nstill b\\nstop\\n")
    elif sys.argv[2] == "resize":
        pipeline.get_by_name("size").set_property("caps", Gst.Caps.from_string("video/x-raw,width=93,height=73"))
    elif sys.argv[2] == "eof":
        os.close(w)
    return False

GLib.timeout_add(150, commands)
try:
    print(json.dumps(helper.record_pipeline(pipeline, bus, "/session", Gst, GLib, helper.CommandInput(r), sys.argv[2] == "still")))
except ValueError as exc:
    print(json.dumps({"error": str(exc)}))
finally:
    assert pipeline.get_state(0)[1] == Gst.State.NULL
    bus.add_signal_receiver.return_value.remove.assert_called_once()
"""


@pytest.mark.skipif(sys.platform != "linux", reason="Optional Linux system bindings")
@pytest.mark.parametrize("action", ["eos", "close", "eof", "stop", "still", "resize", "full"])
def test_pipeline_commands_and_shutdown(action):
    python = Path(os.environ.get("GOBS_DESKTOP_PYTHON", "/usr/bin/python3"))
    if not python.is_file():
        pytest.skip("System Python unavailable")
    result = subprocess.run([str(python), "-c", SYNTHETIC_PIPELINE, wayland_helper.__file__, action],
                            capture_output=True, text=True, timeout=8)
    if result.returncode == 77:
        pytest.skip("Optional system GStreamer bindings or test elements unavailable")
    assert result.returncode == 0, result.stderr
    data = json.loads(result.stdout)
    if action == "full":
        assert "error" in data
    if action == "resize":
        assert "resized" in data["error"]
    if action == "still":
        assert not data["cancelled"] and len(data["pts_ns"]) == 1
    if action == "eos":
        assert data == {"error": "Selected stream closed before stop"}
    if action == "close":
        assert data == {"error": "Portal session closed"}
    if action == "eof":
        assert data["cancelled"]
    if action == "stop":
        assert not data["cancelled"]
        assert data["pts_ns"]
        assert [(m["subject"], m["still"]) for m in data["marks"]] == [("a", False), ("b", True)]


def test_sigterm_cleans_wayland_helper_and_staging(tmp_path, monkeypatch):
    import signal
    import time

    if os.name != "posix":
        pytest.skip("POSIX process groups")
    marker = tmp_path / "helper-started"
    orphan = tmp_path / "orphan"
    helper = tmp_path / "helper"
    child = f"import time; from pathlib import Path; time.sleep(1); Path({str(orphan)!r}).touch()"
    helper.write_text(f"#!{sys.executable}\nimport subprocess, sys, time\nfrom pathlib import Path\n"
                      f"subprocess.Popen([sys.executable, '-c', {child!r}])\n"
                      f"Path({str(marker)!r}).touch()\n"
                      "time.sleep(60)\n")
    helper.chmod(0o755)
    monkeypatch.setenv("GOBS_DESKTOP_PYTHON", str(helper))
    cmd = [sys.executable, "-m", "framediff.cli", "--project", str(tmp_path), "record", "--rev", "test"]
    with subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            deadline = time.monotonic() + 5
            while not marker.exists() and proc.poll() is None and time.monotonic() < deadline:
                time.sleep(0.02)
            assert marker.exists()
            proc.send_signal(signal.SIGTERM)
            proc.communicate(timeout=5)
            assert proc.returncode == 128 + signal.SIGTERM
        finally:
            if proc.poll() is None:
                proc.kill()
    assert not list((tmp_path / ".framediff" / "staging").iterdir())
    time.sleep(1)
    assert not orphan.exists()


def test_portal_handles_early_response_to_a_different_request_path():
    bus, glib = Mock(), Mock()
    bus.get_unique_name.return_value = ":1.42"

    def respond(_):
        callback = bus.add_signal_receiver.call_args.args[0]
        callback(0, {"streams": [1]}, request_path="/actual-picker")
        return "/actual-picker"

    assert wayland_helper.portal_request(bus, glib, respond) == {"streams": [1]}
    glib.MainLoop.return_value.run.assert_not_called()
