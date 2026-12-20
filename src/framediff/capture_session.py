"""Shared protocol for user-initiated desktop acquisition.

The provider owns selection, its session and teardown. A successful clip supplies
one source timestamp per presented frame and a private staged media file. A
quick still supplies just a staged PNG. Publication belongs to the recorder.
"""

from dataclasses import dataclass
from pathlib import Path
import shutil
import subprocess
import sys
from typing import Protocol, TypedDict


@dataclass(frozen=True)
class Target:
    kind: str
    display: str | None = None
    window_id: int | None = None
    monitor: str | None = None


class SessionReport(TypedDict):
    cancelled: bool
    pts_ns: list[int]
    marks: list[dict]


class CaptureProvider(Protocol):
    name: str
    clock: str
    stream_file: str

    def capabilities(self, target: Target) -> dict: ...
    def acquire(self, stage: Path, target: Target, still: bool) -> SessionReport: ...


def ffmpeg_encoders():
    if not shutil.which("ffmpeg"):
        return set()
    proc = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True,
                          timeout=5, check=True)
    return {fields[1] for line in proc.stdout.splitlines() if len(fields := line.split()) >= 2
            and len(fields[0]) == 6 and fields[0].startswith("V") and fields[1] != "="}


class Marks:
    """Map console commands to the last measured frame on either desktop."""
    def __init__(self):
        self.marks = []
        self.opened = {}

    def command(self, line, count):
        words = line.split(maxsplit=1)
        if not words:
            return None
        op, subject = words[0], words[1] if len(words) == 2 else None
        if op == "cancel":
            return "cancel"
        if op == "stop":
            if self.opened:
                print("Close open intervals with end SUBJECT first", file=sys.stderr, flush=True)
                return None
            return "stop" if count else "cancel"
        if not count or not subject:
            print("Wait for the first frame and include a subject key", file=sys.stderr, flush=True)
            return None
        ordinal = count - 1
        if op in ("mark", "still"):
            self.marks.append(dict(subject=subject, frame=ordinal, still=(op == "still")))
        elif op == "begin":
            self.opened.setdefault(subject, ordinal)
        elif op == "end" and subject in self.opened and self.opened[subject] < ordinal:
            self.marks.append(dict(subject=subject, frame=self.opened.pop(subject), end=ordinal))
        else:
            print("Expected mark/begin/end/still SUBJECT, stop or cancel", file=sys.stderr, flush=True)
        return None
