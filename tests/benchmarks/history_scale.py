#!/usr/bin/env python3
"""Reproducible visual-history scale corpus and timing harness."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
from time import perf_counter, sleep
from urllib.request import urlopen

from PIL import Image

from framediff.history import new_id
from framediff.history_media import digest, packed, publish_file
from framediff.history_models import Submission
from framediff.history_pixels import _pixel_delta
from framediff.history_query import resolve
from framediff.history_reader import HistoryClient
from framediff.history_review import ReviewChange, review


FIXTURES = Path(__file__).resolve().parents[1] / "fixtures" / "visual-history"


def submit(client, revision, **fields):
    return client._history.apply(Submission(revision=revision, **fields), FIXTURES)


def populate(root, subjects, observations):
    if root.exists():
        raise FileExistsError(f"Use a fresh directory: {root}")
    root.mkdir(parents=True)
    (root / "observer.json").write_text('{"project_id":"scale"}', encoding="utf-8")
    client = HistoryClient(root)
    h = client._history
    subjects_payload = []
    for index in range(subjects):
        key = f"screen-{index:04}"
        flow = f"flow-{index % 10}"
        if index % 5 == 4:
            subjects_payload.append(dict(kind="transition", key=key, flow=flow, source=f"screen-{index - 2:04}",
                                         target=f"screen-{index - 1:04}"))
        else:
            subjects_payload.append(dict(kind="screen", key=key, flow=flow, aliases=[f"view-{index:04}"]))
    start = perf_counter()
    receipt = submit(client, "release", branch="main", subjects=subjects_payload, observations=[
        dict(subject="screen-0000", file="flow.mp4", at_ms=0, end_ms=800, event="highlight"),
        dict(subject="screen-0000", file="game.png"),
    ])
    clip, template = (h.observation(identifier) for identifier in receipt["observations"])
    review(h, "main", "release", ReviewChange(action="approve", observation=clip["id"], reviewer="benchmark",
           reason="Measured interval accepted", expected=[]))
    submit(client, "gap", parents=["release"], branch="main")
    submit(client, "candidate", parents=["gap"], branch="main")
    with h.catalog.capture_index_rebuild() as conn:
        required = observations - 2
        batch = 5000
        for offset in range(0, required, batch):
            # Valid observations share two production-measured originals. Batch indexing exercises the
            # real journal and SQLite without re-encoding the same validated pixels 100,000 times.
            items = []
            rev = "release" if offset < required / 2 else "candidate"
            for i in range(offset, min(offset + batch, required)):
                item = deepcopy(template)
                item.update(id=new_id("obs"), run=f"run-{i // subjects}", subject=receipt["subjects"][i % subjects],
                            revision=rev)
                items.append(item)
            subject_revision = Submission(revision=rev)
            record = h._prepare_record(conn, subject_revision, [], digest(["scale", offset]))
            record["observations"] = items
            h._stage_record(conn, record, [])
            temp = h.records / "scale.tmp"
            temp.write_text(packed(record), encoding="utf-8")
            publish_file(temp, h.records / f"{record['sequence']:016d}.json")
            temp.unlink()
    return round((perf_counter() - start) * 1000, 3)


def size(root):
    total = 0
    for directory, _, files in os.walk(root):
        for name in files:
            try:
                total += (Path(directory) / name).stat().st_size
            except FileNotFoundError:
                continue
    return total


def measure(action, repeat):
    values = []
    for _ in range(repeat):
        start = perf_counter()
        action()
        values.append(1000 * (perf_counter() - start))
    values.sort()
    return dict(samples=repeat, mean_ms=round(sum(values) / repeat, 3), p50_ms=round(values[(repeat - 1) // 2], 3),
                p95_ms=round(values[max(0, (repeat * 95 + 99) // 100 - 1)], 3))


def browser_timing(root, executable):
    # Browser addresses the real Inspector. Separate process measures initial rendering from navigation.
    import socket
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    host = f"http://127.0.0.1:{port}"
    server = subprocess.Popen([executable, "--project", str(root), "ui", "--port", str(port), "--no-open"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                with urlopen(host + "/api/v1/history/projects", timeout=1):
                    break
            except OSError:
                if server.poll() is not None:
                    raise RuntimeError("Inspector exited")
                sleep(0.05)
        return json.loads(subprocess.check_output(["node", str(Path(__file__).with_name("map_time.cjs")), host], text=True))
    finally:
        server.terminate()
        server.wait(timeout=10)


def run(root, executable, repeat):
    client = HistoryClient(root)
    h = client._history
    variant = {"viewport": [96, 64]}
    latest = lambda: client.evidence("screen-0000", rev="main", variant=variant, against="approved")
    at = client.history("screen-0001", rev="main", limit=12)
    results = {
        "first_process_metadata": measure(latest, 1),
        "latest_and_approved": measure(latest, repeat),
        "review_items_page": measure(lambda: client.review_items(branch="main"), repeat),
        "history_page": measure(lambda: client.history("screen-0001", rev="main", limit=12,
                                                      cursor=at["next_cursor"]), repeat),
        "search": measure(lambda: client.search("screen-0001", rev="main"), repeat),
        "filtered_map": measure(lambda: client.map(rev="main", flow="flow-0"), repeat),
        "inspector_map_payload": measure(lambda: resolve(h, "main"), repeat),
        "branch_diff": measure(lambda: client.changes(head="main", base="release", flow="flow-0"), repeat),
        "first_preview": measure(lambda: client.evidence("screen-0000", rev="release", format="preview"), 1),
        "cached_preview": measure(lambda: client.evidence("screen-0000", rev="release", format="preview"), repeat),
        "first_clip": measure(lambda: client.evidence("screen-0000", rev="candidate", variant=variant, branch="main",
                                                       against="approved", format="clip"), 1),
    }
    baseline = Image.new("RGBA", (1920, 1080), "black")
    candidate = baseline.copy()
    candidate.paste("white", (0, 0, 320, 240))
    mask = Image.new("L", baseline.size, 255)
    assert _pixel_delta(baseline, candidate, mask, 0)[1] == 320 * 240
    results["opaque_pixel_delta_1080p"] = measure(lambda: _pixel_delta(baseline, candidate, mask, 0), repeat)
    if executable:
        results["cli_version"] = measure(lambda: subprocess.check_output([executable, "--version"]), repeat)
        results["interactive_filtered_map"] = browser_timing(root, executable)
    def ingest(index):
        return submit(client, "candidate", submission=f"benchmark-write-{index}", observations=[
            dict(subject="screen-0000", file="game.png", run=f"concurrent-{index}")])
    start = perf_counter()
    peak = 0
    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = [pool.submit(ingest, index) for index in range(16)]
        while not all(job.done() for job in pending):
            peak = max(peak, size(root))
            sleep(0.01)
        completed = [job.result()["observations"][0] for job in pending]
    results["concurrent_ingest"] = dict(writes=16, workers=4, unique_ids=len(set(completed)),
                                        elapsed_ms=round((perf_counter() - start) * 1000, 3),
                                        peak_sampled_store_bytes=max(peak, size(root)))
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--subjects", type=int, default=1000)
    parser.add_argument("--observations", type=int, default=100000)
    parser.add_argument("--repeat", type=int, default=30)
    parser.add_argument("--browser-framediff", help="Installed framediff CLI path for the optional Chromium benchmark")
    config = parser.parse_args()
    root = config.directory.resolve()
    elapsed = populate(root, config.subjects, config.observations)
    before = size(root)
    results = run(root, config.browser_framediff, config.repeat)
    print(json.dumps(dict(hardware=dict(platform=platform.platform(), cpu=platform.processor(),
                     python=platform.python_version(), sqlite=sqlite3.sqlite_version),
                     corpus=dict(subjects=config.subjects, observations=config.observations, shared_originals=2,
                                 initial_disk_bytes=before, setup_ms=elapsed), measurements=results), indent=2))


if __name__ == "__main__":
    main()
