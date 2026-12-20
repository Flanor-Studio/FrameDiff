"""Optional system-Python helper for XDG ScreenCast and PipeWire/GStreamer.

Run in a child process so a headless installation needs no desktop bindings.
Commands on stdin are mark/begin/end/still SUBJECT, stop and cancel.
"""
from contextlib import ExitStack, contextmanager
import json
import os
from pathlib import Path
import shutil
import sys
from threading import Lock
import uuid

if __package__:
    from .capture_session import Marks, ffmpeg_encoders
else:
    from capture_session import Marks, ffmpeg_encoders

DEST = "org.freedesktop.portal.Desktop"
DESKTOP = "/org/freedesktop/portal/desktop"
SCREENCAST = "org.freedesktop.portal.ScreenCast"
SESSION = "org.freedesktop.portal.Session"
TARGETS = {"monitor": 1, "window": 2}


class SelectionCancelled(Exception):
    """The user dismissed a portal request."""


def remove_source(GLib, source_id):
    source = GLib.MainContext.default().find_source_by_id(source_id)
    if source is not None:
        source.destroy()


class CommandInput:
    """Share partial lines across portal selection and recording loops."""

    def __init__(self, fd, *, cancel_on_eof=True):
        self.cancel_on_eof = cancel_on_eof
        self.fd = fd
        self.pending = bytearray()

    @contextmanager
    def watch(self, GLib, handle, fail):
        def read_commands(channel, condition):
            # TextIO.readline can block the event loop on a partial command or
            # buffer multiple complete commands behind a single readiness event.
            try:
                chunk = os.read(self.fd, 65536)
                self.pending.extend(chunk)
                lines = self.pending.split(b"\n")
                self.pending[:] = lines.pop()
                if not chunk and self.pending:
                    lines.append(bytes(self.pending))
                for line in lines:
                    if not handle(line.decode("utf-8").strip()):
                        return False
                return True if chunk else (handle("cancel") if self.cancel_on_eof else False)
            except (OSError, UnicodeError) as exc:
                fail(f"Cannot read recorder commands: {exc}")
                return False

        watch = GLib.io_add_watch(self.fd, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR,
                                  read_commands)
        try:
            yield
        finally:
            remove_source(GLib, watch)


def portal_request(bus, GLib, method, *args, session=None, commands=None, **options):
    token = "framediff" + uuid.uuid4().hex
    sender = bus.get_unique_name()[1:].replace(".", "_")
    path = f"{DESKTOP}/request/{sender}/{token}"
    loop = GLib.MainLoop()
    response = error = None
    cancelled = False

    actual = None
    early = {}

    def done(code, results, request_path=path):
        nonlocal response
        if actual is None:
            if len(early) < 16 or request_path == path:
                early[request_path] = int(code), results
        elif request_path == actual:
            response = int(code), results
            loop.quit()

    def fail(message):
        nonlocal error
        error = message
        loop.quit()

    def select_command(line):
        nonlocal cancelled
        if line in ("cancel", "stop"):
            cancelled = True
            loop.quit()
            return False
        if line:
            print("Waiting for portal selection and the first frame", file=sys.stderr, flush=True)
        return True

    with ExitStack() as signals:
        signal = bus.add_signal_receiver(done, "Response", "org.freedesktop.portal.Request",
                                         bus_name=DEST, path_keyword="request_path")
        signals.callback(signal.remove)
        if session:
            signal = bus.add_signal_receiver(lambda *args: fail("Portal session closed during selection"),
                                             "Closed", SESSION, bus_name=DEST, path=session)
            signals.callback(signal.remove)
        actual = method(*args, dict(handle_token=token, **options))
        response = early.get(actual)
        if commands:
            signals.enter_context(commands.watch(GLib, select_command, fail))
        if response is None and error is None and not cancelled:
            timeout = GLib.timeout_add_seconds(120, fail, "Timed out waiting for portal selection")
            signals.callback(remove_source, GLib, timeout)
            loop.run()
        if response is None:
            try:
                bus.get_object(DEST, actual).Close(dbus_interface="org.freedesktop.portal.Request")
            except Exception as exc:
                from dbus import DBusException
                if not isinstance(exc, DBusException):
                    raise
        if cancelled:
            raise SelectionCancelled()
    if error:
        raise ValueError(error)
    if response is None:
        raise ValueError("Portal closed without a selection response")
    code, results = response
    if code == 1:
        raise SelectionCancelled()
    if code:
        raise ValueError("Selection denied or target unavailable")
    return results


def record_pipeline(pipeline, bus, session, Gst, GLib, commands, still=False):
    """Collect measured buffer times and map commands to the latest received frame."""
    loop, times, marks = GLib.MainLoop(), [], Marks()
    times_lock = Lock()
    dimensions = None
    stopping = cancelled = False
    error = None

    def frame(pad, info):
        nonlocal dimensions
        caps = pad.get_current_caps()
        if caps:
            fmt = caps.get_structure(0)
            size = fmt.get_value("width"), fmt.get_value("height")
            if dimensions and dimensions != size:
                GLib.idle_add(fail, f"Selected target resized from {dimensions} to {size}. Restart capture.")
                return Gst.PadProbeReturn.DROP
            dimensions = size
        with times_lock:
            times.append(int(info.get_buffer().pts))
        return Gst.PadProbeReturn.OK

    def fail(message):
        nonlocal error
        error = message
        loop.quit()

    def frame_count():
        with times_lock:
            return len(times)

    def bus_event(bus, message):
        if message.type == Gst.MessageType.ERROR:
            fail(message.parse_error()[0].message)
        elif message.type == Gst.MessageType.EOS:
            if stopping or (still and frame_count()):
                loop.quit()
            else:
                fail("Selected stream closed before stop")

    def first_frame_deadline():
        if not frame_count():
            fail("Selected PipeWire stream produced no frames in 15 seconds")
        return False

    def handle(line):
        nonlocal stopping, cancelled
        action = marks.command(line, frame_count())
        if action == "cancel":
            cancelled = True
            loop.quit()
            return False
        if action == "stop":
            stopping = True
            if pipeline.send_event(Gst.Event.new_eos()):
                timeout_id = GLib.timeout_add_seconds(10, fail, "Timed out finalizing capture")
                cleanup.callback(remove_source, GLib, timeout_id)
            else:
                fail("Could not finalize the selected stream")
            return False
        return True

    with ExitStack() as cleanup:
        gst_bus = pipeline.get_bus()
        gst_bus.add_signal_watch()
        cleanup.callback(gst_bus.remove_signal_watch)
        cleanup.callback(gst_bus.disconnect, gst_bus.connect("message", bus_event))
        close_signal = bus.add_signal_receiver(lambda *args: fail("Portal session closed"), "Closed", SESSION,
                                               bus_name=DEST, path=session)
        cleanup.callback(close_signal.remove)
        encoder_pad = pipeline.get_by_name("encoder").get_static_pad("sink")
        probe = encoder_pad.add_probe(Gst.PadProbeType.BUFFER, frame)
        cleanup.callback(encoder_pad.remove_probe, probe)
        cleanup.enter_context(commands.watch(GLib, handle, fail))
        cleanup.callback(remove_source, GLib, GLib.timeout_add_seconds(15, first_frame_deadline))
        cleanup.callback(pipeline.set_state, Gst.State.NULL)
        if pipeline.set_state(Gst.State.PLAYING) == Gst.StateChangeReturn.FAILURE:
            raise ValueError("Could not start PipeWire stream")
        message = ("Waiting for one frame from the selected target." if still else
                   "Recording selected target. Enter mark/begin/end/still SUBJECT, stop or cancel.")
        print(message, file=sys.stderr, flush=True)
        loop.run()
    if error:
        raise ValueError(error)
    if not cancelled and any(pts == Gst.CLOCK_TIME_NONE for pts in times):
        raise ValueError("PipeWire supplied a frame without a presentation timestamp")
    return dict(cancelled=cancelled, marks=marks.marks, pts_ns=times)


def run(directory=None, target=None, still=False):
    import dbus
    from dbus.mainloop.glib import DBusGMainLoop
    import gi
    gi.require_version("Gst", "1.0")
    from gi.repository import GLib, Gst

    DBusGMainLoop(set_as_default=True)
    bus = dbus.SessionBus()
    desktop = bus.get_object(DEST, DESKTOP)
    portal = dbus.Interface(desktop, SCREENCAST)
    mask = int(desktop.Get(SCREENCAST, "AvailableSourceTypes", dbus_interface=dbus.PROPERTIES_IFACE))
    Gst.init(None)
    base = ("pipewiresrc", "queue", "videoconvert", "capsfilter", "filesink")
    def missing(elements):
        return [name for name in (*base, *elements) if not Gst.ElementFactory.find(name)]
    missing_clip, missing_still = missing(("vp8enc", "webmmux")), missing(("pngenc",))
    targets = [key for key, bit in TARGETS.items() if mask & bit]
    programs = [name for name in ("ffmpeg", "ffprobe") if not shutil.which(name)]
    missing_encoders = sorted({"libx264"} - ffmpeg_encoders())
    caps = dict(targets=targets, missing_encoders=missing_encoders, missing_elements=missing_clip, missing_still_elements=missing_still,
                missing_programs=programs, still=bool(targets) and not missing_still,
                clip=bool(targets) and not (missing_clip or programs or missing_encoders))
    caps["available"] = caps["clip"] or caps["still"]
    if directory is None:
        return caps
    if not caps["still" if still else "clip"] or target not in targets:
        raise ValueError(f"Recorder unavailable for the requested target and mode: {caps}")

    session = None
    commands = CommandInput(sys.stdin.fileno(), cancel_on_eof=not still)
    try:
        result = portal_request(bus, GLib, portal.CreateSession, commands=commands,
                                session_handle_token="framediff" + uuid.uuid4().hex)
        session = dbus.ObjectPath(result["session_handle"])
        portal_request(bus, GLib, portal.SelectSources, session, session=session, commands=commands,
                       types=dbus.UInt32(TARGETS[target]), multiple=dbus.Boolean(False))
        streams = portal_request(bus, GLib, portal.Start, session, "", session=session, commands=commands)["streams"]
        if len(streams) != 1:
            raise ValueError("Expected one selected stream")
        node, props = streams[0]
        fd = portal.OpenPipeWireRemote(session, dbus.Dictionary(signature="sv")).take()
        try:
            if still:
                elements = ("pipewiresrc name=source num-buffers=1 ! queue ! videoconvert ! video/x-raw,format=RGB "
                            "! pngenc name=encoder ! filesink name=output")
            else:
                elements = ("pipewiresrc name=source ! queue ! videoconvert ! video/x-raw,format=I420 "
                            "! vp8enc name=encoder deadline=1 target-bitrate=12000000 ! webmmux ! filesink name=output")
            pipeline = Gst.parse_launch(elements)
            src = pipeline.get_by_name("source")
            src.set_property("fd", fd)
            if "pipewire-serial" in props and src.find_property("target-object"):
                src.set_property("target-object", str(props["pipewire-serial"]))
            else:
                src.set_property("path", str(node))
            pipeline.get_by_name("output").set_property("location", str(directory / ("still.png" if still else "stream.webm")))
            return record_pipeline(pipeline, bus, session, Gst, GLib, commands, still)
        finally:
            os.close(fd)
    except SelectionCancelled:
        return dict(cancelled=True, marks=[], pts_ns=[])
    finally:
        if session is not None:
            try:
                bus.get_object(DEST, session).Close(dbus_interface=SESSION)
            except dbus.DBusException:
                pass


if __name__ == "__main__":
    try:
        result = run(Path(sys.argv[1]), sys.argv[2], "still" in sys.argv[3:]) if len(sys.argv) > 1 else run()
    except (Exception, KeyboardInterrupt) as exc:
        print(json.dumps(dict(available=False, error=str(exc) or "Cancelled")))
        sys.exit(1)
    print(json.dumps(result))
