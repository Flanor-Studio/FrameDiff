"""Exercise x11grab against an authenticated, private Xvfb server."""
import ctypes
from ctypes.util import find_library
import json
import os
import secrets
import select
import shlex
import shutil
import subprocess
import sys
import time

import pytest

from framediff.capture_session import Target
from framediff.x11_provider import X11Provider
from framediff.media import probe_media


@pytest.fixture(scope="module")
def xserver(tmp_path_factory):
    required = ("Xvfb", "xauth", "xwininfo", "xrandr", "ffmpeg", "ffprobe")
    if sys.platform != "linux" or not all(shutil.which(program) for program in required):
        pytest.skip("Requires Xvfb, X11 utilities and FFmpeg")
    root = tmp_path_factory.mktemp("xserver")
    cookie = secrets.token_hex(16)
    server_auth, client_auth = root / "server.auth", root / "client.auth"
    server_auth.touch(mode=0o600)
    client_auth.touch(mode=0o600)
    # Xvfb reads the server-side cookie at startup. -displayfd atomically
    # chooses a free display, then the client needs an entry under that number.
    subprocess.run(["xauth", "-f", str(server_auth), "add", ":999", ".", cookie], check=True)
    with subprocess.Popen(["Xvfb", "-displayfd", "1", "-auth", str(server_auth),
                           "-screen", "0", "320x240x24", "-nolisten", "tcp"], stdout=subprocess.PIPE) as server:
        try:
            assert select.select([server.stdout], [], [], 15)[0], "Xvfb startup timed out"
            display = ":" + str(int(server.stdout.readline()))
            subprocess.run(["xauth", "-f", str(client_auth), "add", display, ".", cookie], check=True)
            yield dict(DISPLAY=display, XAUTHORITY=str(client_auth))
        finally:
            server.terminate()
            server.wait(timeout=10)


@pytest.fixture
def window(xserver, monkeypatch):
    for key, value in xserver.items():
        monkeypatch.setenv(key, value)
    x = ctypes.CDLL(find_library("X11"))
    # Specify pointer-sized XIDs and connection handles on both Linux architectures.
    ptr, xid = ctypes.c_void_p, ctypes.c_ulong
    for name, args, result in (
        ("XOpenDisplay", [ctypes.c_char_p], ptr),
        ("XDefaultRootWindow", [ptr], xid),
        ("XCreateSimpleWindow", [ptr, xid, ctypes.c_int, ctypes.c_int, *[ctypes.c_uint] * 3, xid, xid], xid),
        ("XMapWindow", [ptr, xid], ctypes.c_int),
        ("XSync", [ptr, ctypes.c_int], ctypes.c_int),
        ("XDestroyWindow", [ptr, xid], ctypes.c_int),
        ("XResizeWindow", [ptr, xid, ctypes.c_uint, ctypes.c_uint], ctypes.c_int),
        ("XCloseDisplay", [ptr], ctypes.c_int),
    ):
        fn = getattr(x, name)
        fn.argtypes, fn.restype = args, result
    connection = x.XOpenDisplay(xserver["DISPLAY"].encode())
    assert connection
    try:
        window_id = x.XCreateSimpleWindow(connection, x.XDefaultRootWindow(connection), 5, 9, 81, 73, 0, 0, 0x3388dd)
        x.XMapWindow(connection, window_id)
        x.XSync(connection, 0)
        yield x, connection, window_id
    finally:
        x.XCloseDisplay(connection)


def command(project, *args):
    return [sys.executable, "-m", "framediff.cli", "--project", str(project), *args]


def call(project, *args):
    result = subprocess.run(command(project, *args), capture_output=True, text=True, timeout=20)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)["data"]


@pytest.fixture
def project(tmp_path):
    submission = tmp_path / "map.json"
    submission.write_text(json.dumps(dict(revision="r", subjects=[dict(key="menu", kind="screen")])))
    call(tmp_path, "history", "apply", str(submission))
    return tmp_path


def test_capability_probe_does_not_acquire_and_reports_inaccessible_display(monkeypatch):
    monkeypatch.delenv("DISPLAY", raising=False)
    caps = X11Provider().capabilities(Target("window"))
    assert not caps["available"] and caps["targets"] == []


@pytest.mark.parametrize("kind", ["window", "screen", "monitor"])
def test_quick_still_without_a_clip(project, window, kind):
    caps = call(project, "record", "--provider", "x11", "--capabilities")
    assert caps["available"] and caps["still"] and caps["clip"] and caps["audio"] is False
    assert sorted(caps["targets"]) == ["monitor", "screen", "window"]
    selector = {"window": ["--window-id", hex(window[2])], "screen": [], "monitor": ["--monitor", caps["monitors"][0]]}
    receipt = call(project, "record", "--provider", "x11", "--rev", "r", "--target", kind, "--still", "menu",
                   *selector[kind])
    assert len(receipt["observations"]) == 1
    assert not list((project / ".framediff" / "captures").iterdir())
    result = call(project, "history", "show", "menu", "--rev", "r")
    assert result["observation"]["variant"]["viewport"] == ([81, 73] if kind == "window" else [320, 240])


@pytest.mark.parametrize("action", ["stop", "cancel", "resize", "shrink", "destroy", "eof"])
def test_window_session(project, window, action):
    x, connection, wid = window
    cmd = command(project, "record", "--provider", "x11", "--rev", "r", "--window-id", str(wid))
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            assert select.select([proc.stderr], [], [], 10)[0], "Recorder did not receive a frame"
            ready = proc.stderr.readline()
            assert b"Recording selected X11 target" in ready, ready
            if action in ("resize", "shrink", "destroy"):
                if action == "destroy":
                    x.XDestroyWindow(connection, wid)
                else:
                    x.XResizeWindow(connection, wid, 91 if action == "resize" else 39, 73)
                x.XSync(connection, 0)
                proc.wait(timeout=10)
            if action == "stop":
                proc.stdin.write(b"begin menu\n")
                proc.stdin.flush()
                time.sleep(0.3)
            tail = {"stop": b"end menu\nstill menu\nstop\n", "cancel": b"cancel\n"}.get(action)
            stdout, stderr = proc.communicate(tail, timeout=15)
        finally:
            if proc.poll() is None:
                proc.kill()
    receipt = json.loads(stdout)
    captures = project / ".framediff" / "captures"
    if action == "stop":
        assert receipt["ok"], (receipt, stderr)
        assert len(receipt["data"]["observations"]) == 2
        capture = captures / receipt["data"]["capture"]
        manifest = json.loads((capture / "manifest.json").read_text())
        assert manifest["resolution"] == [81, 73] and manifest["metadata"]["clock"] == "x11grab_realtime"
        assert len(manifest["frames"]) >= 2
        assert not probe_media(capture / "video.mp4")["has_audio"]
    elif action in ("cancel", "eof"):
        assert receipt["ok"] and receipt["data"]["cancelled"]
        assert not list(captures.iterdir())
    else:
        assert not receipt["ok"] and receipt["error"]
        assert not list(captures.iterdir())
    assert not list((project / ".framediff" / "staging").glob("*"))

def test_encoder_file_size_limit_aborts_publication(project, window, monkeypatch, tmp_path):
    # Limit only the child encoder so the history catalog can record normally.
    # FFmpeg must propagate a failed file write before a bundle becomes visible.
    executable = shutil.which("ffmpeg")
    bin_dir = tmp_path / "limits"
    bin_dir.mkdir()
    wrapper = bin_dir / "ffmpeg"
    wrapper.write_text("#!/bin/sh\nulimit -f 1\nexec " + shlex.quote(executable) + ' "$@"\n')
    wrapper.chmod(0o755)
    monkeypatch.setenv("PATH", str(bin_dir) + os.pathsep + os.environ["PATH"])
    cmd = command(project, "record", "--provider", "x11", "--rev", "r", "--window-id", str(window[2]))
    with subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        try:
            assert select.select([proc.stderr], [], [], 10)[0]
            assert b"Recording selected X11 target" in proc.stderr.readline()
            time.sleep(0.5)
            stdout, _ = proc.communicate(b"stop\n", timeout=10)
        finally:
            if proc.poll() is None:
                proc.kill()
    assert not json.loads(stdout)["ok"]
    assert not list((project / ".framediff" / "captures").iterdir())
    assert not list((project / ".framediff" / "staging").iterdir())


def test_x11_authorization_denial_returns_before_recording(xserver, monkeypatch, tmp_path):
    empty_auth = tmp_path / "unauthorized"
    empty_auth.touch()
    monkeypatch.setenv("XAUTHORITY", str(empty_auth))
    caps = X11Provider().capabilities(Target("screen", display=xserver["DISPLAY"]))
    assert not caps["available"] and caps["error"]


def test_real_window_requires_an_explicit_nonzero_id(project, window):
    cmd = command(project, "record", "--provider", "x11", "--rev", "r")
    for selector in ([], ["--window-id", "0"], ["--window-id", "invalid"]):
        result = subprocess.run(cmd + selector, capture_output=True, text=True, timeout=10)
        assert result.returncode and "--window-id" in json.loads(result.stdout)["error"]
    assert not list((project / ".framediff" / "captures").iterdir())


def test_recorder_accepts_high_numbered_command_pipe():
    if sys.platform != "linux":
        pytest.skip("Linux X11 file descriptors")
    import fcntl
    import resource
    from framediff.x11_provider import watch_session

    if resource.getrlimit(resource.RLIMIT_NOFILE)[0] <= 1100:
        pytest.skip("File descriptor limit is too low")
    read, write = os.pipe()
    high = fcntl.fcntl(read, fcntl.F_DUPFD, 1100)
    os.close(read)
    try:
        os.write(write, b"cancel\n")
        with subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"],
                              stdin=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
            try:
                assert watch_session(proc, high, lambda: True)["cancelled"]
            finally:
                proc.kill()
    finally:
        os.close(high)
        os.close(write)
