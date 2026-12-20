"""Bounded, read-only visual history queries for Python, CLI and HTTP."""

import base64
import math
from contextlib import contextmanager
import json
from pathlib import Path
import re
from urllib.parse import urlencode

from .history import VisualHistory, ancestors, lookup
from .history_media import digest, packed, variant_key
from .history_query import permalink
from .history_review import BranchView
from .store import ArtifactStore, find_project_root, load_project_config
from .catalog import Catalog


DEFAULT_ITEMS = 24
MAX_ITEMS = 100


class HistoryQueryError(ValueError):
    """A stable error from the public history query interface."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def normalize_variant(variant):
    if isinstance(variant, str):
        try:
            variant = json.loads(variant)
        except ValueError as exc:
            raise HistoryQueryError("invalid_variant", "Variant must be an exact JSON object") from exc
    if variant is not None:
        if not isinstance(variant, dict):
            raise HistoryQueryError("invalid_variant", "Variant must be an exact JSON object")
        try:
            packed(variant)
        except (ValueError, TypeError) as exc:
            raise HistoryQueryError("invalid_variant", "Variant must contain valid JSON values") from exc
    return variant


def revision_context(history, conn, selector=None):
    project = history.project
    row = conn.execute("SELECT id FROM vh_projects WHERE project=?", (project,)).fetchone()
    if not row:
        raise HistoryQueryError("project_not_found", f"No indexed visual history for {project!r}")
    ref = conn.execute("SELECT rev,kind FROM vh_refs WHERE project=? AND name=?", (project, selector)).fetchall()
    revisions = {row["rev"]: json.loads(row["data"]) for row in conn.execute(
        "SELECT rev,data FROM vh_revisions WHERE project=? ORDER BY rowid", (project,))}
    if len({r["rev"] for r in ref}) > 1:
        raise HistoryQueryError("ambiguous_revision", f"Reference {selector!r} names multiple revisions")
    revision = ref[0]["rev"] if ref else selector or next(reversed(revisions), None)
    if revision not in revisions:
        raise HistoryQueryError("revision_not_found", f"Unknown revision {revision!r}")
    branch = next((selector for row in ref if row["kind"] == "branch"), None)
    return row["id"], revision, revisions, branch


def find_subject(conn, project, rev, subject):
    by_id = conn.execute("SELECT data FROM vh_subjects WHERE project=? AND rev=? AND id=?",
                         (project, rev, subject)).fetchone()
    if by_id:
        return json.loads(by_id[0])
    rows = {r["id"]: json.loads(r["data"]) for r in conn.execute("""SELECT id,data FROM vh_subjects
        WHERE project=? AND rev=? AND (key=? OR EXISTS (
            SELECT 1 FROM json_each(data,'$.aliases') WHERE value=?))""", (project, rev, subject, subject))}
    try:
        return lookup(rows, subject)
    except ValueError as exc:
        raise HistoryQueryError("ambiguous_subject" if rows else "subject_not_found", str(exc)) from exc


def compact_observation(project_id, rev, subject, obs):
    capture = obs["media"]
    frame = obs.get("frame")
    return {
        "id": obs["id"], "subject": subject, "original_subject": obs["subject"], "revision": obs["revision"],
        "variant": obs["variant"], "variant_key": obs["variant_key"], "run": obs.get("run"),
        "event": obs.get("event"), "occurrence": obs.get("occurrence"), "clock": obs.get("clock"),
        "coordinate_space": obs["coordinate_space"], "region": obs.get("region"),
        "start_ms": frame["actual_ms"] if frame else None, "end_ms": obs.get("end_ms"),
        "frame": frame["identity"] if frame else None,
        "uncertainty_ms": obs.get("uncertainty_ms"), "visual_digest": obs["visual_digest"],
        "original": dict(capture, url="/api/v1/history/observations/" + obs["id"] + "/media?" +
                         urlencode({"project": project_id})),
        "address": permalink(project_id, rev, subject, obs["id"]),
    }


def effective_rows(conn, project, revision, subject, lineage, variant=None, after=None, limit=None,
                   event=None):
    """Use the subject and correction indexes, then rank within the selected ancestry."""
    key = variant_key(variant) if variant is not None else None
    event_filter = "AND json_extract(o.data,'$.event')=:event" if event is not None else ""
    query = f"""WITH effective AS (
        SELECT o.rowid AS position,o.id,o.rev,o.data,o.variant FROM vh_observations o
        WHERE o.project=:project AND o.subject=:subject {event_filter} AND NOT EXISTS (
            SELECT 1 FROM vh_assignments a WHERE a.project=:project AND a.rev=:revision
                AND a.observation=o.id)
        UNION ALL SELECT o.rowid,o.id,o.rev,o.data,o.variant FROM vh_assignments a
        JOIN vh_observations o ON o.id=a.observation AND o.project=a.project
        WHERE a.project=:project AND a.rev=:revision AND a.subject=:subject {event_filter})
        SELECT e.data,CAST(l.value AS INTEGER) AS distance,e.position FROM effective e
        JOIN json_each(:lineage) l ON l.key=e.rev
        WHERE (:key IS NULL OR e.variant=:key)
          AND (CAST(l.value AS INTEGER),-e.position) > (:distance,:position)
        ORDER BY distance,e.position DESC LIMIT :limit"""
    return conn.execute(query, dict(project=project, revision=revision, subject=subject,
                                   lineage=json.dumps(lineage), key=key, event=event,
                                   distance=after[0] if after else -1, position=after[1] if after else 0,
                                   limit=limit if limit is not None else -1))


class Page:
    def __init__(self, conn, project, scope, limit, cursor):
        if not isinstance(limit, int) or isinstance(limit, bool) or not 1 <= limit <= MAX_ITEMS:
            raise HistoryQueryError("limit_exceeded", f"Item limit must be between 1 and {MAX_ITEMS}")
        generation = conn.execute("SELECT max(sequence) FROM vh_records WHERE project=?", (project,)).fetchone()[0]
        query_kind = scope[0]
        self.scope = digest([project, scope, generation])
        self.limit, self.after = limit, None
        if cursor is not None:
            try:
                if len(cursor) > 2048:
                    raise ValueError("cursor length")
                scope, after = json.loads(base64.b64decode(cursor, altchars=b"-_", validate=True))
                if not isinstance(after, list) or len(after) != 2:
                    raise ValueError("cursor positions")
            except (TypeError, ValueError) as exc:
                raise HistoryQueryError("invalid_cursor", "Invalid history cursor") from exc
            if scope != self.scope:
                raise HistoryQueryError("stale_cursor", "The query or project has changed. Start a new page.")
            match query_kind:
                case "subjects":
                    valid_position = ((type(after[0]) is int and abs(after[0]) <= 2**53
                                       or type(after[0]) is float and math.isfinite(after[0]))
                                      and isinstance(after[1], str))
                case "history":
                    valid_position = all(type(value) is int and -2**63 <= value < 2**63 for value in after)
                case "review-items":
                    valid_position = type(after[0]) is int and 0 <= after[0] < 2**63 and after[1] == ""
                case _:
                    valid_position = all(isinstance(value, str) for value in after)
            if not valid_position:
                raise HistoryQueryError("invalid_cursor", "Invalid history cursor position")
            self.after = after

    def pack(self, rows):
        next_cursor = None
        if len(rows) > self.limit:
            cursor_body = json.dumps([self.scope, rows[self.limit - 1][0]], separators=(",", ":"))
            next_cursor = base64.urlsafe_b64encode(cursor_body.encode()).decode()
        return dict(items=[item for _, item in rows[:self.limit]], next_cursor=next_cursor, limit=self.limit)


def _note_matches(conn, project, rev, lineage, query, branch=None):
    notes = conn.execute("""SELECT d.data, 'branch' AS kind FROM vh_branch_note_search f
        JOIN vh_branch_reviews d ON d.rowid=f.rowid WHERE vh_branch_note_search MATCH ? AND f.project=?
        UNION ALL SELECT d.data, 'legacy' AS kind FROM vh_note_search f JOIN vh_decisions d ON d.rowid=f.rowid
        JOIN vh_observations o ON o.id=d.observation WHERE vh_note_search MATCH ? AND o.project=?""",
                         (query, project, query, project))
    view = None
    if branch:
        try:
            view = BranchView(conn, project, branch, rev)
        except Exception:
            view = None
    matches = {}
    for row in notes:
        note = json.loads(row[0])
        kind = row[1]
        if kind == "branch":
            if view is None or note["id"] not in view.by_id:
                continue
        else:
            if note["revision"] not in lineage:
                continue
        subject = note.get("subject")
        if not subject:
            original = conn.execute("SELECT subject FROM vh_observations WHERE id=?", (note["observation"],)).fetchone()
            subject = original[0] if original else None
        if subject and subject not in matches:
            matches[subject] = {k: note.get(k) for k in ("id", "reason", "revision", "branch", "address")}
    return matches


class HistoryClient:
    """Open a project and query the same evidence used by the Inspector and CLI."""

    def __init__(self, project_dir=None, *, project=None):
        root = find_project_root(Path(project_dir) if project_dir else None)
        config = load_project_config(root)
        path = Path(config.artifact_dir)
        store = ArtifactStore((root / path).resolve())
        self._history = VisualHistory(store, Catalog(store.base_dir / "catalog.db"), project or config.project_id)

    @classmethod
    def from_history(cls, history):
        client = cls.__new__(cls)
        client._history = history
        return client

    @contextmanager
    def _read(self, rev=None):
        with self._history.catalog._get_connection() as conn:
            conn.execute("BEGIN")
            yield conn, revision_context(self._history, conn, rev)

    def map(self, *, rev=None, flow=None, variant=None, limit=DEFAULT_ITEMS, cursor=None):
        return self._subjects(rev, flow, variant, None, None, limit, cursor)

    def search(self, text, *, rev=None, flow=None, limit=DEFAULT_ITEMS, cursor=None):
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= 160:
            raise HistoryQueryError("invalid_query", "Provide 1 to 160 characters to search")
        tokens = re.findall(r"[^\W_]+", text, flags=re.UNICODE)
        if not tokens:
            raise HistoryQueryError("invalid_query", "Provide at least one searchable word")
        return self._subjects(rev, flow, None, text.strip(), tokens, limit, cursor)

    def find(self, text, *, rev=None, flow=None, limit=DEFAULT_ITEMS, cursor=None):
        result = self.search(text, rev=rev, flow=flow, limit=limit, cursor=cursor)
        result["items"] = [{key: item[key] for key in ("id", "key", "label", "address")}
                           for item in result["items"]]
        return result

    def _subjects(self, rev, flow, variant, text, tokens, limit, cursor):
        variant = normalize_variant(variant)
        project = self._history.project
        with self._read(rev) as (conn, (pid, revision, revisions, branch)):
            page = Page(conn, project, ["subjects", revision, flow, variant, text], limit, cursor)
            lineage = ancestors(revisions, [revision])
            ranks, notes = {}, {}
            if tokens:
                query = " AND ".join(f'"{word}"*' for word in tokens)
                for row in conn.execute("""SELECT subject,bm25(vh_subject_search) FROM vh_subject_search
                    WHERE vh_subject_search MATCH ? AND project=? AND revision=?""", (query, project, revision)):
                    ranks[row[0]] = row[1]
                notes = _note_matches(conn, project, revision, lineage, query, branch=branch)
            rows = []
            for row in conn.execute("""SELECT data FROM vh_subjects WHERE project=? AND rev=?
                AND (? IS NULL OR json_extract(data,'$.flow')=?) ORDER BY key,id""", (project, revision, flow, flow)):
                item = json.loads(row[0])
                sid = item["id"]
                if tokens and sid not in ranks and sid not in notes and text not in [sid, item["key"], *item["aliases"]]:
                    continue
                rank = -1e6 if text in [sid, item["key"], *item["aliases"]] else ranks.get(sid, 0.0)
                rows.append(([rank, item["key"]], item))
            rows.sort(key=lambda entry: entry[0])
            selected = [(key, item) for key, item in rows if page.after is None or key > page.after][:limit + 1]
            for _, item in selected:
                sid = item["id"]
                item["address"] = permalink(pid, revision, sid)
                if tokens:
                    item["matched"] = "subject" if sid in ranks or text in [sid, item["key"], *item["aliases"]] else "review_note"
                    item["review_note"] = notes.get(sid)
                    continue
                observation = next(effective_rows(conn, project, revision, sid, {revision: 0}, variant, limit=1), None)
                item["coverage"] = ("retired" if item["retired"] else "observed" if observation else "missing")
                item["observation"] = (
                    compact_observation(pid, revision, sid, json.loads(observation[0])) if observation else None
                )
            return dict(schema_version=1, project_id=pid, revision=revision, **page.pack(selected))

    def neighbors(self, subject, *, rev=None, limit=DEFAULT_ITEMS, cursor=None):
        project = self._history.project
        with self._read(rev) as (conn, (pid, revision, _, _)):
            item = find_subject(conn, project, revision, subject)
            sid = item["id"]
            page = Page(conn, project, ["neighbors", revision, sid], limit, cursor)
            rows = []
            for r in conn.execute("""SELECT subject,relation,endpoint FROM vh_links WHERE project=? AND rev=?
                    AND subject=? UNION SELECT subject,relation,endpoint FROM vh_links WHERE project=? AND rev=?
                    AND endpoint=?""", (project, revision, sid, project, revision, sid)):
                for direction, current, other in (("outgoing", r[0], r[2]), ("incoming", r[2], r[0])):
                    if current == sid:
                        relation = direction + ":" + r[1]
                        key = [relation, other]
                        if page.after is None or key > page.after:
                            rows.append((key, (direction, r[1], other)))
            entries = []
            for key, (direction, relation, other) in sorted(rows)[:limit + 1]:
                node = find_subject(conn, project, revision, other)
                entries.append((key, dict(direction=direction, relation=relation, subject=node,
                                           address=permalink(pid, revision, other))))
            return dict(schema_version=1, project_id=pid, revision=revision, subject=item, **page.pack(entries))

    def history(self, subject, *, rev=None, variant=None, event=None, limit=DEFAULT_ITEMS, cursor=None):
        project = self._history.project
        variant = normalize_variant(variant)
        with self._read(rev) as (conn, (pid, revision, revisions, branch)):
            item = find_subject(conn, project, revision, subject)
            sid = item["id"]
            page = Page(conn, project, ["history", revision, sid, variant, event], limit, cursor)
            lineage = ancestors(revisions, [revision])
            entries = []
            for row in effective_rows(conn, project, revision, sid, lineage, variant, page.after, limit + 1, event):
                observation = json.loads(row[0])
                value = compact_observation(pid, revision, sid, observation)
                value["match"] = "exact" if not row["distance"] else "ancestor"
                value["build"] = revisions[observation["revision"]].get("build")
                entries.append(([row["distance"], -row["position"]], value))
            return dict(schema_version=1, project_id=pid, revision=revision, subject=item, branch=branch,
                        **page.pack(entries))

    def changes(self, *, head, base, flow=None, variant=None, limit=DEFAULT_ITEMS, cursor=None):
        from .history_compare import compare_revisions

        variant = normalize_variant(variant)
        with self._read(head) as (conn, context):
            pid, revision, revisions, _ = context
            _, base_revision, _, _ = revision_context(self._history, conn, base)
            project = self._history.project
            page = Page(conn, project, ["changes", revision, base_revision, flow, variant], limit, cursor)
            rows = conn.execute("""WITH selected AS (
                SELECT id,key,data,0 AS precedence FROM vh_subjects WHERE project=? AND rev=?
                UNION ALL SELECT b.id,b.key,b.data,1 FROM vh_subjects b WHERE b.project=? AND b.rev=?
                AND NOT EXISTS (SELECT 1 FROM vh_subjects h WHERE h.project=b.project AND h.rev=? AND h.id=b.id)
                ) SELECT id,key FROM selected WHERE (? IS NULL OR json_extract(data,'$.flow')=?)
                AND (key,id)>(?,?) ORDER BY key,id LIMIT ?""",
                (project, revision, project, base_revision, revision, flow, flow, *(page.after or ["", ""]), limit + 1))
            candidates = [(r["key"], r["id"]) for r in rows]
            items = []
            for key, sid in candidates:
                try:
                    cmp = compare_revisions(self._history, sid, revision, base=base_revision, variant=variant,
                                            _conn=conn, _revisions=revisions)
                except ValueError as exc:
                    if not str(exc).startswith("Select a variant"):
                        raise
                    cmp = dict(status="variant_required", reason=str(exc))
                items.append(([key, sid], dict(subject=sid, key=key, status=cmp["status"], reason=cmp.get("reason"),
                                               head=_compact_endpoint(pid, sid, cmp.get("head")),
                                               base=_compact_endpoint(pid, sid, cmp.get("base")),
                                               first_observed_change=cmp.get("first_observed_change"),
                                               address=permalink(pid, revision, sid))))
            return dict(schema_version=1, project_id=pid, revision=revision, base_revision=base_revision,
                        **page.pack(items))

    def diff(self, *, head=None, variant=None, limit=DEFAULT_ITEMS, cursor=None, compact=False):
        from .history_compare import compare_revisions

        variant = normalize_variant(variant)
        key = variant_key(variant) if variant is not None else None
        project = self._history.project
        with self._read(head) as (conn, (pid, revision, revisions, _)):
            page = Page(conn, project, ["diff", revision, key], limit, cursor)
            candidates = conn.execute("""SELECT s.id,o.variant,json_extract(s.data,'$.label') AS label
                FROM vh_observations o LEFT JOIN vh_assignments a
                    ON a.project=o.project AND a.rev=o.rev AND a.observation=o.id
                JOIN vh_subjects s ON s.project=o.project AND s.rev=o.rev AND s.id=coalesce(a.subject,o.subject)
                WHERE o.project=? AND o.rev=? AND (? IS NULL OR o.variant=?)
                    AND (s.id,o.variant)>(?,?)
                GROUP BY s.id,o.variant ORDER BY s.id,o.variant LIMIT ?""",
                (project, revision, key, key, *(page.after or ["", ""]), limit + 1)).fetchall()
            missing = conn.execute("""SELECT count(*) FROM vh_subjects s WHERE s.project=? AND s.rev=?
                AND NOT json_extract(s.data,'$.retired') AND s.id NOT IN (
                    SELECT coalesce(a.subject,o.subject) FROM vh_observations o LEFT JOIN vh_assignments a
                    ON a.project=o.project AND a.rev=o.rev AND a.observation=o.id
                    WHERE o.project=? AND o.rev=? AND (? IS NULL OR o.variant=?))""",
                (project, revision, project, revision, key, key)).fetchone()[0]
            result = page.pack([([row["id"], row["variant"]], row) for row in candidates])
            items = []
            for sid, candidate_variant, label in result["items"]:
                comparison = compare_revisions(self._history, sid, revision, mode="previous", variant=candidate_variant,
                                               _conn=conn, _revisions=revisions)
                if comparison["status"] == "unchanged":
                    continue
                baseline, candidate = comparison["base"]["exact"], comparison["head"]["exact"]
                address = candidate["address"] + "&" + urlencode(dict(
                    compare="previous", variant=candidate_variant, pixelView="diff"))
                items.append(dict(
                    subject=sid, label=label, status=comparison["status"], reason=comparison.get("reason"),
                    baseline=compact_observation(pid, baseline["revision"], sid, baseline) if baseline else None,
                    candidate=compact_observation(pid, revision, sid, candidate), address=address))
            if compact:
                items = [{key: item[key] for key in ("subject", "label", "status", "address")} for item in items]
            return dict(schema_version=1, project_id=pid, revision=revision, **dict(
                result, items=items, missing_coverage=missing, checked=len(result["items"])))

    def review_items(self, *, branch, rev=None, variant=None, text=None, record=None, observation=None,
                     limit=DEFAULT_ITEMS, cursor=None):
        """Page exact observations at a branch revision before loading comparison media."""
        from .history_compare import review_scope
        from .history_ci import submission
        from .history_annotations import active_mute, recurrence
        from .history_review import BranchView, observation_review

        variant = normalize_variant(variant)
        key = variant_key(variant) if variant is not None else None
        project = self._history.project
        with self._read(rev or branch) as (conn, (pid, revision, _, _)):
            try:
                view = BranchView(conn, project, branch, revision)
            except ValueError as exc:
                raise HistoryQueryError("invalid_review_scope", str(exc)) from exc
            observation_ids = None
            if record:
                try:
                    published = submission(self._history, conn, record)
                except ValueError as exc:
                    raise HistoryQueryError("submission_not_found", str(exc)) from exc
                if published["branch"] != branch or published["revision"] != revision:
                    raise HistoryQueryError("invalid_review_scope", "Publication belongs to another branch or revision")
                observation_ids = packed([item["id"] for item in published["observations"]])
            page = Page(conn, project, ["review-items", branch, revision, key, text, record, observation], limit, cursor)
            rows = conn.execute("""SELECT o.rowid AS position,o.data,s.id,s.key,
                    json_extract(s.data,'$.label') AS label, json_extract(s.data,'$.flow') AS flow
                FROM vh_observations o LEFT JOIN vh_assignments a
                    ON a.project=o.project AND a.rev=o.rev AND a.observation=o.id
                JOIN vh_subjects s ON s.project=o.project AND s.rev=o.rev AND s.id=coalesce(a.subject,o.subject)
                WHERE o.project=? AND o.rev=? AND (? IS NULL OR o.variant=?)
                    AND (? IS NULL OR instr(lower(s.key || ' ' || coalesce(json_extract(s.data,'$.label'),'')),lower(?))>0)
                    AND (? IS NULL OR o.id IN (SELECT value FROM json_each(?)))
                    AND (? IS NULL OR o.id=?)
                    AND o.rowid>?
                ORDER BY o.rowid LIMIT ?""", (project, revision, key, key, text, text,
                                              observation_ids, observation_ids, observation, observation,
                                              page.after[0] if page.after else 0, limit + 1))
            items = []
            for row in rows:
                obs = json.loads(row["data"])
                subject = row["id"]
                reference = view.reference(subject, obs["variant_key"])
                approved = reference["reference"]
                baseline = None
                if approved:
                    saved = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                                         (project, approved["observation"])).fetchone()
                    if saved:
                        baseline = json.loads(saved[0])
                raw = "missing_reference"
                if reference["status"] == "conflict":
                    raw = "reference_conflict"
                elif baseline:
                    if review_scope(obs) != review_scope(baseline):
                        raw = "incompatible"
                    else:
                        raw = "unchanged" if self._history.media.same_visual(obs, baseline) else "changed"
                state = observation_review(view, subject, obs, reference)
                fingerprint = recurrence(conn, project, revision, subject, baseline, obs) if raw == "changed" else None
                items.append(([row["position"], ""], dict(
                    subject=subject, key=row["key"], label=row["label"], flow=row["flow"],
                    observation=compact_observation(pid, revision, subject, obs), comparison=raw,
                    baseline=compact_observation(pid, baseline["revision"], baseline["subject"], baseline) if baseline else None,
                    baseline_decision=approved["id"] if approved else None, fingerprint=fingerprint,
                    approval_gate="satisfied" if state["status"] == "approved" or (
                        state["status"] == "pending" and raw == "unchanged") else "pending",
                    mute=active_mute(conn, project, fingerprint) if fingerprint else None, **state)))
            return dict(schema_version=1, project_id=pid, branch=branch, revision=revision, record=record, **page.pack(items))

    def evidence(self, subject, **options):
        from .history_previews import evidence
        return evidence(self._history, subject, **options)

    def artifact_bytes(self, artifact_id, *, max_bytes=4_000_000):
        from .history_previews import artifact
        path, meta = artifact(self._history, artifact_id)
        if path.stat().st_size > max_bytes:
            raise HistoryQueryError("limit_exceeded", "Artifact exceeds the requested byte limit")
        return path.read_bytes()

    def display(self, artifact_id):
        """Return an IPython rich-display image from a bounded artifact."""
        from IPython.display import Image
        from .history_previews import artifact
        _, meta = artifact(self._history, artifact_id)
        if meta["mime"] != "image/png":
            raise HistoryQueryError("invalid_format", "The artifact is not a displayable PNG")
        return Image(data=self.artifact_bytes(artifact_id), format="png")


def _compact_endpoint(pid, subject, endpoint):
    if not endpoint:
        return None
    revision = endpoint["revision"]
    return dict(revision=revision, exact=compact_observation(pid, revision, subject, endpoint["exact"]) if endpoint["exact"] else None,
                nearest_ancestors=[compact_observation(pid, revision, subject, o) for o in endpoint["nearest_ancestors"]])
