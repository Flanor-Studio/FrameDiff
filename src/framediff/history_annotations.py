"""Portable notes on immutable observations."""

import json
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field



class AnnotationChange(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    observation: str = Field(min_length=1)
    action: Literal["note", "reply", "resolve", "mute", "unmute"] = "note"
    thread: str | None = None
    author: str = Field(min_length=1, max_length=120)
    text: str = Field(default="", max_length=8000)
    region: tuple[int, int, int, int] | None = None
    frame: int | None = Field(default=None, ge=0)
    baseline: str | None = None
    fingerprint: str | None = None


def annotations(history, observation):
    history.observation(observation)
    with history.catalog._get_connection() as conn:
        return [json.loads(row[0]) for row in conn.execute(
            """SELECT data FROM vh_annotations WHERE project=? AND observation=?
               AND json_extract(data,'$.action') IN ('note','reply','resolve') ORDER BY sequence""",
            (history.project, observation))]


def recurrence(conn, project, rev, subject, baseline, candidate):
    from .history_compare import _scope
    from .history_media import digest
    from .history_pixels import pixel_policy

    if (candidate.get("end_ms") is not None or _scope(baseline) != _scope(candidate) or
            baseline["visual_digest"] == candidate["visual_digest"] or
            any(baseline.get(key) != candidate.get(key) for key in ("event", "occurrence"))):
        return None
    policy = pixel_policy(conn, project, rev, subject, candidate["variant_key"])
    # shortcut: matches exact observed frame pairs, widen only after testing moving backgrounds.
    return digest(["recurrence-v1", subject, _scope(candidate), candidate.get("event"), candidate.get("occurrence"),
                   policy["id"] if policy else None, baseline["visual_digest"], candidate["visual_digest"]])


def active_mute(conn, project, fingerprint):
    row = conn.execute("""SELECT data FROM vh_annotations WHERE project=?
                          AND json_extract(data,'$.fingerprint')=?
                          ORDER BY json_extract(data,'$.created_at') DESC,id DESC LIMIT 1""",
                       (project, fingerprint)).fetchone()
    state = json.loads(row[0]) if row else None
    return state if state and state["action"] == "mute" else None


def prepare_annotation(conn, project, rev, change, created):
    from .history import new_id

    row = conn.execute("SELECT rev,blob,data FROM vh_observations WHERE project=? AND id=?",
                       (project, change.observation)).fetchone()
    if not row or row["rev"] != rev:
        raise ValueError("Select an available observation at its own revision")
    if change.action in ("mute", "unmute"):
        baseline = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                                (project, change.baseline)).fetchone()
        candidate = json.loads(row["data"])
        corrected = conn.execute("SELECT subject FROM vh_assignments WHERE project=? AND rev=? AND observation=?",
                                 (project, rev, change.observation)).fetchone()
        subject = corrected[0] if corrected else candidate["subject"]
        current = recurrence(conn, project, rev, subject, json.loads(baseline[0]), candidate) if baseline else None
        if current is None or change.fingerprint != current:
            raise ValueError("Comparison changed. Reload before updating its mute.")
    return dict(**change.model_dump(), id=new_id("annotation"), original=row["blob"], created_at=created)


def index_annotation(conn, rec):
    from .history_media import packed

    data = rec["annotation"]
    fields = AnnotationChange.model_validate({k: v for k, v in data.items() if k not in ("id", "original", "created_at")})
    project = rec["project"]
    available = conn.execute("SELECT rev,blob,data FROM vh_observations WHERE project=? AND id=?",
                             (project, fields.observation)).fetchone()
    if available:
        if available["rev"] != rec["revision"] or available["blob"] != data["original"]:
            raise ValueError("Annotation does not match the original observation")
        obs = json.loads(available["data"])
        if fields.region:
            x, y, w, h = fields.region
            if min(x, y) < 0 or min(w, h) < 1 or x + w > obs["media"]["width"] or y + h > obs["media"]["height"]:
                raise ValueError("Annotation is outside the native frame")
        if fields.frame is not None:
            first = obs.get("frame", {}).get("identity", {}).get("ordinal", 0)
            if not first <= fields.frame <= obs.get("last_frame", first):
                raise ValueError("Annotation frame is outside the observation")
    elif not conn.execute("SELECT 1 FROM vh_unavailable WHERE project=? AND id=? AND blob=?",
                           (project, fields.observation, data["original"])).fetchone():
        raise ValueError("Annotation refers to unknown evidence")
    if fields.action in ("mute", "unmute"):
        if fields.thread or fields.region or fields.frame is not None or not fields.text or not fields.fingerprint:
            raise ValueError("A recurrence update requires a comparison and reason")
        if not conn.execute("""SELECT 1 FROM vh_observations WHERE project=? AND id=?
                           UNION ALL SELECT 1 FROM vh_unavailable WHERE project=? AND id=?""",
                            (project, fields.baseline, project, fields.baseline)).fetchone():
            raise ValueError("Unknown recurrence baseline")
    elif fields.baseline or fields.fingerprint:
        raise ValueError("Evidence notes use one observation")
    elif fields.action == "note":
        if fields.thread is not None or not fields.text:
            raise ValueError("A new note requires text and has no parent")
    else:
        row = conn.execute("SELECT data FROM vh_annotations WHERE project=? AND observation=? AND id=?",
                           (project, fields.observation, fields.thread)).fetchone()
        if not row or json.loads(row[0])["action"] != "note" or fields.region or fields.frame is not None:
            raise ValueError("Select a note on this observation. Replies and resolutions use its anchor.")
        if fields.action == "reply" and not fields.text:
            raise ValueError("A reply requires text")
    conn.execute("INSERT INTO vh_annotations VALUES (?,?,?,?,?)",
                 (data["id"], project, fields.observation, rec["sequence"], packed(data)))
