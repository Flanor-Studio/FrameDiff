"""Replay the two archived renderer pilots and a live Chromium documentation walkthrough."""

import argparse
import base64
from contextlib import ExitStack
import json
from pathlib import Path
import pydoc
import socket
import subprocess
import sys
import time
from urllib.request import Request, urlopen


def write(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return str(path)


def run(project, *args):
    process = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(project), *map(str, args)],
                             capture_output=True, text=True, check=False)
    if process.returncode != 0:
        raise RuntimeError(f"{args[0]} failed: {process.stdout} {process.stderr}")
    return json.loads(process.stdout)["data"]


def project(base, name):
    path = base / name
    path.mkdir()
    write(path / "observer.json", {"project_id": name})
    return path


def declare(path, subjects, rules=()):
    return write(path / "visual-history.json", dict(schema_version=1, subjects=subjects, events=list(rules)))


def produce(path, revision, clips):
    return write(path / "session.json", dict(schema_version=1, branch="pilot", revision=revision, clips=clips))


def kashi_pilot(base, capture):
    path = project(base, "kashi-kari")
    manifest = json.loads((capture / "manifest.json").read_text())
    keys = ["menu", "settings", "atlas", "study"]
    declare(path, [dict(key=key, kind="screen", flow="start-level") for key in keys])
    clips = [dict(file=str((capture / "screens" / name).resolve()), subject=key, run=manifest["capture_id"],
                  variant=dict(locale=manifest["language"], renderer="LOVE"))
             for key, name in zip(keys, ["01-menu.png", "02-settings.png", "03-atlas.png", "04-study.png"])]
    result = run(path, "history", "ci", produce(path, manifest["build"], clips))
    assert result["observations_total"] == 4
    return result


def social_pilot(base, capture):
    path = project(base, "social-game-3d")
    manifest = json.loads((capture / "manifest.json").read_text())
    revision = "archive-" + manifest["capture_id"]
    keys = ["town.spawn", "town.checkpoint"]
    rules = [dict(event="entered_square_clocks_reset", subject="walk", phase="start", action="walk"),
             dict(event="walking_checkpoint", where={"timestamp_ms": 2600}, subject="walk", phase="end", action="walk")]
    declare(path, [dict(key=key, kind="state") for key in keys] +
            [dict(key="walk", kind="transition", source=keys[0], target=keys[1])], rules)
    times = [(f["sim_time_ms"], f["encoded_pts_ms"]) for f in manifest["frames"]]
    clip = dict(file=str((capture / "video.mp4").resolve()), run=manifest["capture_id"], clock="simulation",
                clock_maps={"simulation": times}, events=str((capture / "events.jsonl").resolve()),
                variant=dict(renderer="WebGL"))
    manifest_file = produce(path, revision, [clip])
    result = run(path, "history", "ci", manifest_file)
    obs_id = result["observations"][0]["observation"]
    obs = run(path, "history", "observation", obs_id)
    assert (obs["at_ms"], obs["end_ms"], obs["last_frame"]) == (0, 3000, 2)
    review = run(path, "history", "review", "pilot", revision, "approve", obs_id, "--reviewer", "archive-pilot",
                 "--reason", "Verified the first three presented walking checkpoints against the measured source clock",
                 "--expected")
    assert run(path, "history", "ci", manifest_file)["counts"]["approved_change"] == 1
    raw = sorted((capture / "raw_frames").glob("*.png"))[0]
    local = run(path, "observe", keys[0], "--rev", revision, "--file", raw, "--run", manifest["capture_id"])
    pack = base / "walk.framediff"
    run(path, "history", "pack-export", pack)
    restored = base / "restored"
    restored.mkdir()
    write(restored / "observer.json", {"project_id": "social-game-3d"})
    imports = [run(restored, "history", "pack-import", pack) for _ in range(2)]
    assert run(restored, "history", "observation", local["observations"][0])["id"] == local["observations"][0]
    assert run(restored, "history", "observation", obs_id)["visual_digest"] == obs["visual_digest"]
    ref = run(restored, "history", "approved", "pilot", "walk", "--variant", json.dumps(obs["variant"]))
    assert ref["reference"]["id"] == review["id"]
    rendered = run(restored, "evidence", "walk", "--rev", revision, "--observation", obs_id, "--format", "clip")
    artifact = rendered["artifacts"][0]
    run(restored, "history", "artifact", artifact["id"], "--output", base / "offline-walk.mp4")
    return dict(result=result, reviewed=obs_id, frames=obs["last_frame"]+1, offline_bytes=(base / "offline-walk.mp4").stat().st_size,
                local=local["observations"][0], imports=imports)


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def browser_screens(path):
    # Render standard-library help and follow the real module link with WebDriver.
    import json.decoder
    import http.server
    from threading import Thread

    for module in (json, json.decoder):
        html = pydoc.HTMLDoc().docmodule(module)
        (path / (module.__name__ + ".html")).write_text(html, encoding="utf-8")
    from functools import partial
    handler = partial(http.server.SimpleHTTPRequestHandler, directory=path)
    with ExitStack() as stack:
        server = stack.enter_context(http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler))
        Thread(target=server.serve_forever, daemon=True).start()
        stack.callback(server.shutdown)
        driver_port = free_port()
        driver = subprocess.Popen(["chromedriver", f"--port={driver_port}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        stack.callback(driver.wait)
        stack.callback(driver.terminate)

        def call(method, url, data=None):
            req = Request(f"http://127.0.0.1:{driver_port}" + url, method=method,
                          data=json.dumps(data).encode() if data is not None else None,
                          headers={"Content-Type": "application/json"})
            with urlopen(req, timeout=20) as res:
                return json.load(res)["value"]
        for _ in range(100):
            try:
                call("GET", "/status")
                break
            except OSError:
                time.sleep(.05)
        capabilities = {"goog:chromeOptions": {"args": ["--headless=new", "--disable-gpu", "--window-size=800,600"]}}
        result = call("POST", "/session", {"capabilities": {"alwaysMatch": capabilities}})
        sid = "/session/" + result["sessionId"]
        stack.callback(call, "DELETE", sid)
        call("POST", sid + "/url", {"url": f"http://127.0.0.1:{server.server_port}/json.html"})
        (path / "index.png").write_bytes(base64.b64decode(call("GET", sid + "/screenshot")))
        element = call("POST", sid + "/element", {"using": "css selector", "value": "a[href='json.decoder.html']"})
        call("POST", sid + "/element/" + next(iter(element.values())) + "/click", {})
        assert call("GET", sid + "/url").endswith("/json.decoder.html")
        (path / "module.png").write_bytes(base64.b64decode(call("GET", sid + "/screenshot")))
        return result["capabilities"]["browserVersion"]


def browser_pilot(base):
    path = project(base, "python-docs")
    version = browser_screens(path)
    declare(path, [dict(key=k, kind="screen") for k in ["index", "module"]])
    # Use the captured first screen as known visual evidence for subsequent suggestions.
    run(path, "history", "ci", produce(path, "docs-1", [dict(file="index.png", subject="index", run="browse")]))
    report = path / "proposals.json"
    run(path, "history", "suggest", produce(path, "docs-1", [dict(file="module.png", label="index", run="browse")]),
        "--output", report)
    suggestion, = json.loads(report.read_text())["suggestions"]
    assert suggestion["candidates"][0]["key"] == "index"
    decisions = write(path / "decisions.json", dict(reviewer="pilot", decisions=[dict(
        suggestion=suggestion["suggestion"], action="accept", subject="index", reason="Initial author accepted suggested label")]))
    obs = run(path, "history", "author", report, decisions)["observations"][0]
    correction = dict(revision="docs-2", parents=["docs-1"], branch="pilot",
                      corrections=[dict(observation=obs, subject="module", reason="Address and page heading identify decoder module")])
    run(path, "history", "apply", write(path / "correction.json", correction))
    assert run(path, "history", "show", "index", "--rev", "docs-1")["observation"]["id"] == obs
    assert run(path, "history", "show", "module", "--rev", "docs-2")["observation"]["id"] == obs
    return dict(chromium=version, corrected_observation=obs, proposed=suggestion["candidates"][0])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="A fresh output directory")
    parser.add_argument("--kashi-capture", type=Path, required=True)
    parser.add_argument("--social-capture", type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir()
    outcomes = dict(kashi=kashi_pilot(args.output, args.kashi_capture), social=social_pilot(args.output, args.social_capture),
                    browser=browser_pilot(args.output))
    print(write(args.output / "pilot-results.json", outcomes))
