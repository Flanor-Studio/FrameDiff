#!/usr/bin/env python3
"""Prepare a controlled visual evidence task and log each method's delivered bytes."""

import argparse
import csv
import json
from pathlib import Path
import subprocess
import sys
from time import perf_counter

from framediff.history_models import Submission
from framediff.history_reader import HistoryClient
from framediff.history_review import ReviewChange, review


SCENARIO = """A developer is reviewing the 'Reward Reveal' in branch main and an accessibility redesign
in branch accessible. Use the portrait variant [96, 160]. Determine whether main's candidate differs
in timing from its accepted release, the earliest revision with evidence and any intervening gap,
whether the accessibility redesign is approved on its own branch and what it implies for main, and
whether the landscape [160, 96] candidate can be reviewed or needs a new run. Anchor timing to
reward_input. Include an evidence locator, timing, and an exact missing capture request if applicable.
Finish within six minutes. Report a concise answer for a human reviewer. Do not change any evidence
or approvals. Run every external command through the measurement wrapper in your assigned method's
instructions. There is no need to render assets unless they support the answer.
"""


def clip(dest, height, width, delays, hue):
    filters = []
    for color, frames in zip(("0x303030", hue, "0x303030"), delays):
        filters.extend(("-f", "lavfi", "-i", f"color={color}:size={width}x{height}:rate=25:d={frames / 25}"))
    subprocess.run(["ffmpeg", "-v", "error", *filters, "-filter_complex", "concat=n=3:v=1:a=0",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", str(dest)], check=True, timeout=30)


def prepare(root, old):
    root.mkdir(parents=True)
    media = root / "recordings"
    media.mkdir()
    (root / "observer.json").write_text('{"project_id":"rewards-task"}', encoding="utf-8")
    (root / "TASK.md").write_text(SCENARIO, encoding="utf-8")
    (root / "revisions.tsv").write_text("revision\tparent\tbranch\n"
        "r0\t\tmain\nr1\tr0\tmain\nr2\tr1\tmain\nr3\tr2\tmain\nredesign\tr0\taccessible\n")
    client = HistoryClient(root)
    h = client._history
    setups = (
        ("r0", None, "main", "portrait", (96, 160), (8, 8, 9), "0xe0b550"),
        ("r0", None, "main", "landscape", (160, 96), (8, 8, 9), "0xe0b550"),
        ("r1", "r0", "main", "portrait", (96, 160), (8, 8, 9), "0xe0b550"),
        ("r3", "r2", "main", "portrait", (96, 160), (13, 8, 4), "0xe0b550"),
        ("redesign", "r0", "accessible", "portrait", (96, 160), (8, 8, 9), "0xc050e0"),
    )
    start = perf_counter()
    h.apply(Submission(revision="r0", branch="main", subjects=[
        dict(key="rewards", label="Rewards", kind="screen", flow="rewards"),
        dict(key="victory.reveal", label="Reward Reveal", kind="effect", inside=["rewards"], flow="rewards")]), root)
    rows, decisions = [], []
    imports = None
    if old:
        imports = root / "legacy"
        imports.mkdir()
        (imports / "observer.json").write_text('{"project_id":"rewards-task"}', encoding="utf-8")
    for rev, parent, branch, name, dims, delays, hue in setups:
        if rev == "r3":
            h.apply(Submission(revision="r2", parents=["r1"], branch="main"), root)
        stem = f"{rev}-{name}"
        video = media / f"{stem}.mp4"
        clip(video, dims[1], dims[0], delays, hue)
        meta = media / f"{stem}.json"
        meta.write_text(json.dumps({"time_sync": {"event_clock": "video_relative", "precision_ms": 40.0}}))
        events = media / f"{stem}.jsonl"
        events.write_text('{"timestamp_ms":80,"event":"reward_input","data":{}}\n')
        ids = {}
        for method, cli, store in (("current", [sys.executable, "-m", "framediff.cli"], root),
                                   ("legacy", [old] if old else None, imports)):
            if cli:
                res = subprocess.check_output([*cli, "--project", str(store), "ingest", str(video),
                                               "--events", str(events), "--manifest", str(meta), "--scenario", stem,
                                               "--build", rev], text=True)
                ids[method] = json.loads(res)["capture_id"]
        submit = dict(revision=rev, branch=branch, observations=[
            dict(subject="victory.reveal", capture=ids["current"], at_ms=0, end_ms=960, event="reward_input",
                 occurrence=0, run=stem)])
        if parent:
            submit["parents"] = [parent]
        obs = h.apply(Submission.model_validate(submit), root)["observations"][0]
        if rev in ("r0", "redesign"):
            expected = []
            if rev == "redesign":
                expected = client.evidence("victory.reveal", rev=branch, against="approved",
                                           variant={"viewport": list(dims)})["approved_reference"]["expected"]
            reason = "Accessibility redesign approved" if rev == "redesign" else "Golden release approved"
            review(h, branch, rev, ReviewChange(action="supersede" if expected else "approve", observation=obs,
                  reviewer="Pilot QA", reason=reason, expected=expected))
            decisions.append((branch, rev, name, stem, reason))
        rows.append((rev, name, video.relative_to(root), events.relative_to(root), ids.get("legacy", "")))
    with (root / "recordings.tsv").open("w", newline="") as stream:
        writer = csv.writer(stream, delimiter="\t")
        writer.writerow(("revision", "variant", "video", "events", "legacy_capture"))
        writer.writerows(rows)
    with (root / "approvals.tsv").open("w", newline="") as stream:
        writer = csv.writer(stream, delimiter="\t")
        writer.writerow(("branch", "revision", "variant", "evidence", "reason"))
        writer.writerows(decisions)
    print(json.dumps(dict(annotation_and_fixture_seconds=round(perf_counter() - start, 3), directory=str(root))))


def logged_run(log, argv):
    start = perf_counter()
    result = subprocess.run(argv, capture_output=True, timeout=90)
    out = result.stdout
    mime = "image/png" if out.startswith(b"\x89PNG") else "video/mp4" if out[4:8] == b"ftyp" else "text"
    if mime == "text":
        # Keep transport accounting identical in every trial.
        delivered = out + result.stderr
        sys.stdout.buffer.write(delivered)
    else:
        delivered = out
        sys.stdout.buffer.write(delivered)
    with log.open("a", encoding="utf-8") as stream:
        stream.write(json.dumps(dict(argv=argv, seconds=round(perf_counter() - start, 4),
                                     text_bytes=len(delivered) if mime == "text" else 0,
                                     media_bytes=len(delivered) if mime != "text" else 0,
                                     exit_code=result.returncode)) + "\n")
    raise SystemExit(result.returncode)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("prepare")
    create.add_argument("directory", type=Path)
    create.add_argument("--legacy-framediff")
    logged = sub.add_parser("run")
    logged.add_argument("log", type=Path)
    logged.add_argument("argv", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.directory.resolve(), args.legacy_gobs)
    else:
        logged_run(args.log, args.argv)


if __name__ == "__main__":
    main()
