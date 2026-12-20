"""Visual history publication and replay. One portable record is one map transaction."""

from collections import deque
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
import tempfile
from uuid import uuid4

from .contracts import CAPTURE_BUNDLE_VERSION
from .history_annotations import index_annotation, prepare_annotation
from .history_guard import publication_lease
from .history_media import OriginalMedia, digest, packed, publish_file, sync_dir
from .history_models import Submission
from .history_pixels import index_policies, prepare_policies
from .history_review import index_review, index_review_scope, prepare_review
from .media import compute_file_hash
from .publication import reindex_captures


def new_id(kind):
    return f"{kind}_{uuid4().hex}"


def now():
    return datetime.now(timezone.utc).isoformat()


def attach_git_build(revision, build):
    """Attach the first producer declaration to a source-only Git revision."""
    source = revision["build"]
    if any(key in build and build[key] != value for key, value in source.items()):
        raise ValueError(f"Build conflicts with recorded Git source for {revision['revision']}")
    return dict(revision, build={**source, **build}, git_ancestor=False)


def subjects_at(conn, project, rev):
    return {r["id"]: json.loads(r["data"]) for r in conn.execute(
        "SELECT id,data FROM vh_subjects WHERE project=? AND rev=? ORDER BY rowid", (project, rev))}


def lookup(subjects, name):
    if name in subjects:
        return subjects[name]
    matches = [s for s in subjects.values() if name == s["key"] or name in s["aliases"]]
    if len(matches) != 1:
        raise ValueError(f"Unknown or ambiguous visual subject {name!r}")
    return matches[0]


def change_subjects(subjects, changes, donors, project_id):
    updated = {}
    for change in changes:
        op = change.op
        if op == "ensure_screen":
            if not change.key or change.kind != "screen":
                raise ValueError("Automatic screens require a key and screen kind")
            if any(change.key in (s["id"], s["key"], *s["aliases"]) for s in subjects.values()):
                continue
            op = "create"
        if op == "declare":
            if not change.key or not change.kind:
                raise ValueError("A declaration requires a key and kind")
            matches = [item for item in subjects.values() if item["key"] == change.key]
            if matches:
                if matches[0]["retired"]:
                    raise ValueError(f"Declared key {change.key!r} is retired")
                change = change.model_copy(update={"subject": matches[0]["id"]})
                op = "relink"
            else:
                op = "create"
        if op == "adopt":
            if change.source_revision not in donors:
                raise ValueError("Adopt requires the source revision of another map parent")
            donor = lookup(donors[change.source_revision], change.subject)
            if donor["id"] in subjects:
                raise ValueError("Subject is already in the selected map")
            item = {**donor, "aliases": list(donor["aliases"])}
            if change.key:
                # A donor's key may already belong to an unrelated subject on this branch.
                item["key"] = change.key
            if change.aliases is not None:
                item["aliases"] = []
        elif op in ("create", "merge", "split"):
            if change.source_revision:
                raise ValueError("Source revision applies to adoption only")
            if change.subject:
                raise ValueError(f"{op} creates a new subject and accepts no existing subject ID")
            if not change.key or not change.kind:
                raise ValueError("Creating a subject requires key and kind")
            # Independent dirty snapshots of the same game share automatic screen identities.
            sid = ("sub_" + digest([project_id, change.key])[:32]
                   if change.op == "ensure_screen" else new_id("sub"))
            if sid in subjects:
                raise ValueError("Automatic screen key conflicts with an existing subject")
            item = dict(id=sid, key=change.key, label=change.key, kind=change.kind,
                        flow="", aliases=[], inside=[], predecessors=[], retired=False, status="authored")
            if op in ("merge", "split"):
                predecessors = [lookup(subjects, n)["id"] for n in (change.predecessors or [])]
                if len(set(predecessors)) != len(predecessors) or len(predecessors) < (2 if op == "merge" else 1):
                    raise ValueError(f"{op} requires explicit predecessors")
                for name in predecessors:
                    old = lookup(subjects, name)
                    old["retired"] = True
                    updated[old["id"]] = old
        else:
            if change.source_revision:
                raise ValueError("Source revision applies to adoption only")
            item = lookup(subjects, change.subject)
            if op == "rename" and not (change.key or change.label):
                raise ValueError("Rename requires a new key or label")
            if op == "alias" and not change.aliases:
                raise ValueError("Alias requires at least one address")
            if change.kind and change.kind != item["kind"]:
                raise ValueError("A subject's kind is immutable")
            if op == "retire":
                item["retired"] = True
        if change.key and change.key != item["key"]:
            item["aliases"].append(item["key"])
        for field in ("key", "label", "flow", "status"):
            value = getattr(change, field)
            if value is not None:
                item[field] = value
        item["aliases"] = sorted(set(item["aliases"] + (change.aliases or [])) - {item["key"]})
        for field in ("inside", "predecessors"):
            if getattr(change, field) is not None:
                endpoints = [lookup(subjects, n)["id"] for n in getattr(change, field)]
                if len(set(endpoints)) != len(endpoints) or item["id"] in endpoints:
                    raise ValueError(f"Duplicate or self-referencing subject {field}")
                item[field] = endpoints
        for field in ("source", "target"):
            if field in change.model_fields_set:
                value = getattr(change, field)
                item[field] = lookup(subjects, value)["id"] if value else None
        if item["kind"] == "transition" and bool(item.get("source")) != bool(item.get("target")):
            raise ValueError("Transitions require both endpoints")
        if item["kind"] != "transition" and (item.get("source") or item.get("target")):
            raise ValueError("Only transitions have source and target endpoints")
        subjects[item["id"]] = item
        updated[item["id"]] = item
    names = {}
    for item in subjects.values():
        for name in [item["id"], item["key"], *item["aliases"]]:
            if not name.strip() or name in names:
                raise ValueError(f"Duplicate or empty subject address {name!r}")
            names[name] = item["id"]
        for field in ("source", "target"):
            endpoint = item.get(field)
            if endpoint is not None and endpoint not in subjects:
                raise ValueError(f"Adopt or relink the missing subject {endpoint!r}")
        for relation in ("inside", "predecessors"):
            stack = list(item[relation])
            seen = set()
            while stack:
                parent = stack.pop()
                if parent == item["id"]:
                    raise ValueError(f"Cyclic subject relationship: {relation}")
                if parent not in seen:
                    seen.add(parent)
                    if parent not in subjects:
                        raise ValueError(f"Adopt or relink the missing subject {parent!r}")
                    stack.extend(subjects[parent][relation])
    return list(updated.values())


def producer_details(manifest):
    """Copy build and variant declarations without duplicating per-frame or runtime telemetry."""
    fields = ("capture_id", "project_id", "created_at", "schema_version", "bundle_version",
              "scenario", "seed", "source", "producer_version", "build", "build_version",
              "build_identity", "commit", "parents", "dirty_digest", "content_digest", "staged_view",
              "resolution", "time_sync", "time_model")
    dimensions = ("scale", "locale", "language", "platform", "renderer", "input_mode", "reduced_motion",
                  "reduced_effects")
    values = manifest.model_dump(include={*fields, *dimensions, "metadata", "graphics_settings", "variant"},
                                 exclude_unset=True, exclude_none=True)
    details = {k: values[k] for k in fields if k in values}
    metadata = values.get("metadata") or {}
    for key in ("provider", "target", "engine", "browser", "producer_version", "build_identity"):
        if key in metadata:
            details.setdefault("metadata", {})[key] = metadata[key]
    variant = {k: v for group in (metadata, values.get("graphics_settings") or {}, values)
               for k, v in group.items() if k in dimensions}
    if "language" in variant:
        details["language"] = variant["language"]
        variant.setdefault("locale", variant.pop("language"))
    declared = values.get("variant")
    if isinstance(declared, dict):
        variant.update(declared)
    if variant:
        details["variant"] = variant
    return details, variant


def record_heads(conn, project):
    return [r[0] for r in conn.execute("SELECT id FROM vh_record_tips WHERE project=? ORDER BY id", (project,))]


def validate_record(rec):
    if not isinstance(rec, dict) or rec.get("schema_version") not in (1, 2, 3, 4, 5, 6) or "_imported" in rec:
        raise ValueError("Unsupported history record")
    if type(rec.get("sequence")) is not int or rec["sequence"] < 1:
        raise ValueError("Invalid record sequence")
    if rec["schema_version"] >= 2 and digest({k: v for k, v in rec.items() if k != "checksum"}) != rec.get("checksum"):
        raise ValueError("History checksum mismatch")
    return rec


class VisualHistory:
    def __init__(self, store, catalog, project, *, recover=True):
        self.store, self.catalog, self.project = store, catalog, project
        self.media = OriginalMedia(store)
        self.records = self.media.root / "records"
        if self.records.is_symlink():
            raise ValueError("Record directory must be inside the artifact store")
        self.records.mkdir(exist_ok=True)
        if recover:
            with self.catalog.capture_index_rebuild() as conn:
                self._recover(conn)
        with self.catalog._get_connection() as conn:
            row = conn.execute("SELECT project FROM vh_projects WHERE id=?", (project,)).fetchone()
            if row:
                self.project = row[0]

    def _index(self, conn, rec, missing=()):
        p, rev = rec["project"], rec["revision"]
        parents = rec["record_parents"]
        heads = record_heads(conn, p)
        divergent = sorted(parents) != heads
        if divergent and not rec.get("_imported"):
            raise ValueError("Invalid history record parent")
        if divergent and (not parents or len(set(parents)) != len(parents) or any(
            not conn.execute("SELECT 1 FROM vh_records WHERE id=? AND project=?", (parent, p)).fetchone()
            for parent in parents
        )):
            raise ValueError("Unknown or invalid imported record parent")
        project = conn.execute("SELECT id FROM vh_projects WHERE project=?", (p,)).fetchone()
        if project is None:
            conn.execute("INSERT INTO vh_projects VALUES (?,?)", (p, rec["project_id"]))
        elif project[0] != rec["project_id"]:
            raise ValueError("Conflicting immutable project identity")
        new_revision = rec["new_revision"]
        if new_revision and rec.get("_imported"):
            new_revision = not conn.execute("SELECT 1 FROM vh_revisions WHERE project=? AND rev=?", (p, rev)).fetchone()
        if new_revision:
            revision = rec["revision_data"]
            if revision["revision"] != rev or (revision["map_parent"] and revision["map_parent"] not in revision["parents"]):
                raise ValueError("Invalid source revision or map parent")
            conn.execute("INSERT INTO vh_revisions VALUES (?,?,?)", (p, rev, packed(rec["revision_data"])))
            parent = rec["revision_data"]["map_parent"]
            if parent:
                conn.execute("""INSERT INTO vh_subjects SELECT project,?,id,key,data FROM vh_subjects
                    WHERE project=? AND rev=?""", (rev, p, parent))
                conn.execute("""INSERT INTO vh_links SELECT project,?,subject,relation,endpoint FROM vh_links
                    WHERE project=? AND rev=?""", (rev, p, parent))
                conn.execute("""INSERT INTO vh_assignments SELECT project,?,observation,subject,reason
                    FROM vh_assignments WHERE project=? AND rev=?""", (rev, p, parent))
        else:
            revision = conn.execute("SELECT data FROM vh_revisions WHERE project=? AND rev=?", (p, rev)).fetchone()
            existing = json.loads(revision[0]) if revision else {}
            if existing.get("git_ancestor") and not rec["revision_data"].get("git_ancestor"):
                existing = attach_git_build(existing, rec["revision_data"]["build"])
                conn.execute("UPDATE vh_revisions SET data=? WHERE project=? AND rev=?", (packed(existing), p, rev))
            if existing != rec["revision_data"]:
                raise ValueError("Conflicting or unknown revision in history record")
        if rec.get("review"):
            previous = conn.execute("SELECT rev FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
                                    (p, rec["branch"])).fetchone()
            if not previous:
                raise ValueError(f"Unknown review branch {rec['branch']!r}")
            if previous[0] != rev and not rec.get("_imported"):
                raise ValueError("Review record must target the current branch head")
        index_review_scope(conn, rec)
        for kind in ("branch", "release"):
            if rec.get(kind):
                existing_ref = conn.execute("SELECT kind, rev FROM vh_refs WHERE project=? AND name=?",
                                            (p, rec[kind])).fetchone()
                if existing_ref and (existing_ref[0] != kind or kind == "release" and existing_ref[1] != rev):
                    raise ValueError(f"Conflicting {kind} reference {rec[kind]}")
                should_update = True
                if kind == "branch":
                    if rec.get("review"):
                        should_update = False
                    elif rec.get("_imported") and existing_ref:
                        revisions_graph = {r[0]: json.loads(r[1]) for r in conn.execute(
                            "SELECT rev, data FROM vh_revisions WHERE project=?", (p,))}
                        should_update = existing_ref[1] in ancestors(revisions_graph, [rev])
                if should_update:
                    conn.execute("INSERT OR REPLACE INTO vh_refs VALUES (?,?,?,?)", (p, rec[kind], kind, rev))
        for s in rec["subjects"]:
            conn.execute("""INSERT INTO vh_subjects VALUES (?,?,?,?,?) ON CONFLICT(project,rev,id)
                DO UPDATE SET key=excluded.key,data=excluded.data""", (p, rev, s["id"], s["key"], packed(s)))
            conn.execute("DELETE FROM vh_links WHERE project=? AND rev=? AND subject=?", (p, rev, s["id"]))
            for field in ("inside", "source", "target", "predecessors"):
                endpoints = s.get(field) or []
                for endpoint in endpoints if isinstance(endpoints, list) else [endpoints]:
                    conn.execute("INSERT INTO vh_links VALUES (?,?,?,?,?)", (p, rev, s["id"], field, endpoint))
        if rec["subjects"] and conn.execute("""SELECT 1 FROM vh_links l WHERE l.project=? AND l.rev=?
                AND NOT EXISTS (SELECT 1 FROM vh_subjects s WHERE s.project=l.project AND s.rev=l.rev
                    AND s.id=l.endpoint) LIMIT 1""", (p, rev)).fetchone():
            raise ValueError("Relationship references an unknown subject")
        index_policies(conn, p, rev, rec.get("policies", []))
        for obs in rec["observations"]:
            blob = obs["media"]["sha256"]
            if obs["revision"] != rev or not conn.execute(
                "SELECT 1 FROM vh_subjects WHERE project=? AND rev=? AND id=?", (p, rev, obs["subject"])
            ).fetchone():
                raise ValueError("Observation references an unknown revision or subject")
            if blob in missing:
                conn.execute("INSERT INTO vh_unavailable VALUES (?,?,?)", (obs["id"], p, blob))
            else:
                conn.execute("INSERT INTO vh_observations VALUES (?,?,?,?,?,?,?,?)",
                             (obs["id"], p, rev, obs["subject"], obs["variant_key"], blob,
                              obs.get("capture"), packed(obs)))
        for entry in [*rec["decisions"], *rec.get("corrections", [])]:
            if not conn.execute("""SELECT 1 FROM vh_observations WHERE project=? AND id=?
                    UNION ALL SELECT 1 FROM vh_unavailable WHERE project=? AND id=?""",
                    (p, entry["observation"], p, entry["observation"])).fetchone():
                raise ValueError("History record refers to an unknown observation")
        for decision in rec["decisions"]:
            conn.execute("INSERT INTO vh_decisions VALUES (?,?,?)",
                         (decision["id"], decision["observation"], packed(decision)))
        for correction in rec.get("corrections", []):
            if not conn.execute("SELECT 1 FROM vh_subjects WHERE project=? AND rev=? AND id=?",
                                (p, rev, correction["subject"])).fetchone():
                raise ValueError("Correction refers to an unknown subject")
            conn.execute("""INSERT INTO vh_assignments VALUES (?,?,?,?,?)
                ON CONFLICT(project,rev,observation) DO UPDATE SET subject=excluded.subject,reason=excluded.reason""",
                (p, rev, correction["observation"], correction["subject"], correction["reason"]))
        if rec.get("review"):
            allowed = None
            if divergent or rec.get("_imported"):
                # Replay the compare-and-swap against decisions the author could
                # see. Both choices then appear in the local reference resolver.
                allowed = {r[0] for r in conn.execute("""WITH RECURSIVE chain(id) AS (
                    SELECT value FROM json_each(?) UNION SELECT e.parent FROM vh_record_edges e JOIN chain ON e.child=chain.id
                ) SELECT b.id FROM chain JOIN vh_records r ON r.id=chain.id
                JOIN vh_branch_reviews b ON b.sequence=r.sequence""", (packed(parents),))}
            index_review(conn, rec, allowed)
        if rec.get("annotation"):
            index_annotation(conn, rec)
        conn.executemany("INSERT INTO vh_record_edges VALUES (?,?)", ((rec["id"], parent) for parent in parents))
        conn.execute("INSERT INTO vh_records VALUES (?,?,?,?,?)",
                     (rec["id"], rec["sequence"], p, rec["submission"], rec["fingerprint"]))

    def _read_record(self, sequence, *, original=False):
        path = self.records / f"{sequence:016d}.json"
        if path.is_symlink():
            raise ValueError("Invalid history record path")
        rec = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(rec, dict) or rec.get("sequence") != sequence:
            raise ValueError(f"Misplaced history record {path.name}")
        if "imported_record" in rec:
            if rec.get("envelope_version") != 1 or digest({k: v for k, v in rec.items() if k != "checksum"}) != rec.get("checksum"):
                raise ValueError("Imported envelope checksum mismatch")
            source = validate_record(rec["imported_record"])
            return source if original else dict(source, sequence=sequence, _imported=True)
        return validate_record(rec)

    def _recover(self, conn):
        if conn.execute("SELECT 1 FROM sqlite_master WHERE name='vh_pending_dag_rebuild'").fetchone():
            # Replace the linear record edges guessed by the v5->v6 migration with the journal's real DAG.
            conn.execute("DROP TABLE vh_pending_dag_rebuild")
            return self._rebuild(conn)
        last = conn.execute("SELECT coalesce(max(sequence),0) FROM vh_records").fetchone()[0]
        if last and not (self.records / f"{last:016d}.json").is_file():
            raise ValueError("Portable history is missing its indexed head")
        # A 0.5 catalog already indexes these records but predates scoped reviews.
        if last and not conn.execute("SELECT 1 FROM vh_review_scopes LIMIT 1").fetchone():
            for sequence in range(1, last + 1):
                index_review_scope(conn, self._read_record(sequence))
        issues, verified = set(), set()
        # Sequence allocation and publication both hold the same SQLite writer lock.
        while True:
            path = self.records / f"{last + 1:016d}.json"
            if not path.is_file():
                break
            rec = self._read_record(last + 1)
            try:
                for obs in [*rec["observations"], *rec.get("inbox", [])]:
                    sha = obs["media"]["sha256"]
                    if sha not in verified:
                        blob = self.media.path(sha)
                        if not blob.is_file() or compute_file_hash(blob) != sha:
                            issues.add(sha)
                        verified.add(sha)
                self._index(conn, rec, issues)
            except (KeyError, TypeError, sqlite3.IntegrityError) as exc:
                raise ValueError(f"Invalid history record {path.name}: {exc}") from exc
            last += 1
        if any(path.stem.isascii() and path.stem.isdecimal() and int(path.stem) > last
               for path in self.records.glob("[0-9]*.json")):
            raise ValueError("Gap in the portable record sequence")
        return {"records": last, "missing_or_corrupt_objects": sorted(issues)}

    def rebuild(self):
        with self.catalog.capture_index_rebuild() as conn:
            return self._rebuild(conn)

    def _rebuild(self, conn):
        head = conn.execute("SELECT coalesce(max(sequence),0) FROM vh_records").fetchone()[0]
        for table in ("record_edges", "records", "projects", "revisions", "refs", "links", "subjects", "observations",
                      "decisions", "assignments", "unavailable", "branch_reviews", "review_scopes", "pixel_policies", "annotations"):
            conn.execute(f"DELETE FROM vh_{table}")
        result = self._recover(conn)
        if result["records"] < head:
            raise ValueError("Gap in the portable record sequence")
        result["unavailable_observations"] = [r[0] for r in conn.execute("SELECT id FROM vh_unavailable ORDER BY id")]
        return result

    def migrate(self):
        report = reindex_captures(self.store, self.catalog)
        with self.catalog._get_connection() as conn:
            assigned = {r[0] for r in conn.execute("SELECT DISTINCT capture FROM vh_observations")}
            review_revisions = conn.execute("SELECT COUNT(*) FROM review_revisions").fetchone()[0]
        result = dict(imported=report["reindexed_captures"], partial=report["skipped_incomplete"],
                      unreadable=report["skipped_invalid"], preserved_reviews=report["preserved_reviews"],
                      preserved_review_revisions=review_revisions, preserved_operations=report["preserved_operations"],
                      unassigned=[c for c in report["reindexed_captures"] if c not in assigned])
        with tempfile.TemporaryDirectory(dir=self.media.root) as stage:
            path = Path(stage) / "report"
            with path.open("w", encoding="utf-8") as stream:
                json.dump(result, stream, indent=2)
                stream.flush()
                os.fsync(stream.fileno())
            path.replace(self.media.root / "migration-report.json")
            sync_dir(self.media.root)
        return result

    def apply(self, submission: Submission, base: Path, *, git_ancestors=None):
        with publication_lease(self.media.root):
            return self._apply(submission, base, git_ancestors=git_ancestors)

    def _apply(self, submission, base, *, git_ancestors):
        prepared, files = [], {}
        for mark in submission.observations:
            expected, manifest = None, None
            if mark.capture:
                published = self.catalog.get_capture(mark.capture)
                video = self.catalog.get_artifact(mark.capture + "_video")
                if not published or not video or published.project_id != self.project:
                    raise ValueError(f"Unknown published capture in project: {mark.capture}")
                manifest = self.store.load_manifest(mark.capture)
                if not manifest or manifest.project_id != published.project_id:
                    raise ValueError(f"Missing or mismatched capture manifest: {mark.capture}")
                directory = self.store.get_capture_dir(mark.capture)
                if (published.bundle_version or 0) >= CAPTURE_BUNDLE_VERSION:
                    completion = self.store.load_completion(mark.capture)
                    hashes = completion.get("files") if isinstance(completion, dict) else None
                    if not isinstance(hashes, dict) or hashes.get("manifest.json") != compute_file_hash(directory / "manifest.json"):
                        raise ValueError("Capture manifest no longer matches its published hash")
                details, variant = producer_details(manifest)
                mark = mark.model_copy(update={"variant": {**variant, **mark.variant}})
                source = directory / "video.mp4"
                expected = video.content_hash
            else:
                source = (base / mark.file).resolve()
                if not source.is_relative_to(base.resolve()):
                    raise ValueError("Marked media must be inside the submission directory")
            if source not in files:
                files[source] = self.media.import_file(source, expected)
            elif expected and files[source]["sha256"] != expected:
                raise ValueError("Capture no longer matches its published hash")
            data = self.media.mark(mark, files[source])
            if manifest:
                data["producer_manifest"] = details
                if "created_at" in details:
                    data.setdefault("captured_at", details["created_at"])
            prepared.append(data)
        for entry in submission.inbox:
            media = entry.get("media")
            if not isinstance(media, dict) or not isinstance(media.get("sha256"), str) or not entry.get("reason"):
                raise ValueError("Inbox evidence requires a reason and an original media digest")
            self.media.verified_path(media["sha256"])
        inputs = submission.model_dump()
        for obs in inputs["observations"]:
            if obs["provenance"] is None:
                obs.pop("provenance")
        for change in inputs["subjects"]:
            if change["source_revision"] is None:
                change.pop("source_revision")
        # Keep the fingerprint for submissions accepted before correction records existed.
        for key in ("corrections", "policies", "review", "inbox", "annotation"):
            if not inputs[key]:
                inputs.pop(key)
        fingerprint = digest([inputs, [m["media"]["sha256"] for m in prepared]])
        with self.catalog.capture_index_rebuild() as conn:
            self._recover(conn)
            # Reimporting a missing original restores every observation that referenced it.
            if files and any(conn.execute("SELECT 1 FROM vh_unavailable WHERE blob=? LIMIT 1",
                                          (media["sha256"],)).fetchone() for media in files.values()):
                self._rebuild(conn)
            if submission.submission:
                prior = conn.execute("SELECT * FROM vh_records WHERE project=? AND submission=?",
                                     (self.project, submission.submission)).fetchone()
                if prior:
                    if prior["fingerprint"] != fingerprint:
                        raise ValueError("Submission key already used for different content")
                    return self.receipt(self._read_record(prior["sequence"]))
            records = []
            if git_ancestors:
                indexed = {r[0] for r in conn.execute("SELECT rev FROM vh_revisions WHERE project=?", (self.project,))}
                for ancestor in git_ancestors(indexed):
                    rec = self._prepare_record(conn, ancestor, [], digest(ancestor.model_dump()))
                    rec["revision_data"]["git_ancestor"] = True
                    rec["schema_version"] = 4
                    self._stage_record(conn, rec, records)
            rec = self._prepare_record(conn, submission, prepared, fingerprint)
            self._stage_record(conn, rec, records)
            # Validate the entire change before publishing. An interrupted publication
            # can leave a replayable prefix of branchless ancestors; the ref moves last.
            with tempfile.TemporaryDirectory(dir=self.records) as stage:
                for entry in records:
                    temp = Path(stage) / f"{entry['sequence']:016d}.json"
                    temp.write_text(packed(entry), encoding="utf-8")
                    publish_file(temp, self.records / temp.name, immutable=True)
        return self.receipt(rec)

    def _stage_record(self, conn, rec, records):
        rec["checksum"] = digest(rec)
        self._index(conn, rec)
        records.append(rec)

    @staticmethod
    def receipt(rec):
        return dict(record=rec["id"], project=rec["project_id"], revision=rec["revision"],
                    subjects=[s["id"] for s in rec["subjects"]], observations=[o["id"] for o in rec["observations"]],
                    **({"review": rec["review"]} if rec.get("review") else {}),
                    **({"annotation": rec["annotation"]} if rec.get("annotation") else {}))

    def _prepare_record(self, conn, sub, prepared, fingerprint):
        p, rev = self.project, sub.revision
        revisions = {r["rev"]: json.loads(r["data"]) for r in conn.execute(
            "SELECT * FROM vh_revisions WHERE project=?", (p,))}
        refs = {r["name"]: r for r in conn.execute("SELECT * FROM vh_refs WHERE project=?", (p,))}
        if rev in refs or sub.branch == rev or sub.release == rev or (sub.branch and sub.branch == sub.release):
            raise ValueError("Revision and reference names must be distinct")
        for kind, name in (("branch", sub.branch), ("release", sub.release)):
            if name in revisions or (name in refs and (refs[name]["kind"] != kind or
                    (kind == "release" and refs[name]["rev"] != rev))):
                raise ValueError(f"Conflicting {kind} reference {name}")
        created = now()
        review = annotation = None
        if sub.annotation:
            if any((sub.branch, sub.release, sub.parents, sub.map_parent, sub.build, sub.subjects, sub.observations,
                    sub.corrections, sub.policies, sub.decisions, sub.inbox, sub.review)):
                raise ValueError("Publish an evidence annotation separately from other changes")
            annotation = prepare_annotation(conn, p, rev, sub.annotation, created)
        if sub.review:
            if not sub.branch or any((sub.release, sub.parents, sub.map_parent, sub.build, sub.subjects,
                                      sub.observations, sub.corrections, sub.policies, sub.decisions, sub.inbox)):
                raise ValueError("Publish a branch review separately from map, evidence and reference changes")
            review = prepare_review(conn, p, sub.branch, rev, sub.review, created, self.media)
        new_revision = rev not in revisions
        parents = sub.parents or []
        if len(set(parents)) != len(parents) or rev in parents:
            raise ValueError("Revision parents must be distinct predecessors")
        if new_revision and rev in ancestors(revisions, parents):
            raise ValueError("Cyclic revision ancestry")
        if len(parents) > 1 and sub.map_parent is None:
            raise ValueError("Select map_parent explicitly for a merge revision")
        parent = sub.map_parent or next(iter(parents), None)
        if parent and parent not in parents:
            raise ValueError("map_parent must be a source parent")
        revision_data = dict(revision=rev, parents=parents, map_parent=parent, build=sub.build or {})
        if not new_revision:
            existing = revisions[rev]
            if existing.get("git_ancestor") and sub.build is not None:
                existing = attach_git_build(existing, sub.build)
                revision_data["build"] = existing["build"]
            for key in ("parents", "map_parent", "build"):
                if getattr(sub, key) is not None and revision_data[key] != existing[key]:
                    raise ValueError(f"Immutable revision {rev} has different {key}")
            revision_data = existing
        subjects = subjects_at(conn, p, parent if new_revision else rev)
        donors = {source: subjects_at(conn, p, source) for source in
                  {change.source_revision for change in sub.subjects if change.op == "adopt"}
                  if source in revision_data["parents"] and source != revision_data["map_parent"]}
        project = conn.execute("SELECT id FROM vh_projects WHERE project=?", (p,)).fetchone()
        project_id = project[0] if project else new_id("project")
        changed = change_subjects(subjects, sub.subjects, donors, project_id)
        policies = prepare_policies(sub.policies, subjects, rev)
        run = new_id("run")
        for obs in prepared:
            subject = lookup(subjects, obs["subject"])
            if subject["retired"]:
                raise ValueError("Cannot mark a retired subject")
            obs.update(id=new_id("obs"), subject=subject["id"], revision=rev, created_at=created)
            obs.setdefault("run", obs.get("capture") or run)
        lineage = ancestors(revisions, revision_data["parents"]) if sub.corrections or sub.decisions else {}
        lineage[rev] = 0
        assignments = {}
        corrections = []
        for correction in sub.corrections:
            dest = lookup(subjects, correction.subject)
            if dest["retired"] or correction.observation in assignments:
                raise ValueError("A correction requires one active destination per observation")
            found = conn.execute("SELECT rev FROM vh_observations WHERE project=? AND id=?",
                                 (p, correction.observation)).fetchone()
            if not found or found[0] not in lineage:
                raise ValueError("Unknown observation in the correction's revision ancestry")
            assignments[correction.observation] = dest["id"]
            corrections.append(dict(observation=correction.observation, subject=dest["id"], reason=correction.reason))
        decisions = []
        for decision in sub.decisions:
            found = conn.execute("""SELECT o.rev, o.variant, coalesce(a.subject,o.subject) AS subject
                FROM vh_observations o LEFT JOIN vh_assignments a
                ON a.project=o.project AND a.rev=? AND a.observation=o.id
                WHERE o.project=? AND o.id=?""", (parent if new_revision else rev, p, decision.observation)).fetchone()
            if not found or found["rev"] not in lineage:
                raise ValueError("Unknown observation in the decision's revision ancestry")
            subject = assignments.get(decision.observation, found["subject"])
            decisions.append(dict(**decision.model_dump(), id=new_id("decision"), revision=rev, created_at=created,
                                  subject=subject, variant_key=found["variant"]))
        parents_of_record = record_heads(conn, p)
        sequence = conn.execute("SELECT coalesce(max(sequence),0)+1 FROM vh_records").fetchone()[0]
        schema_version = 3 if review or policies else 2
        if revisions.get(rev, {}).get("git_ancestor"):
            schema_version = 4
        if sub.inbox or any("provenance" in o for o in prepared):
            schema_version = 5
        if annotation:
            schema_version = 6
        return dict(schema_version=schema_version, id=new_id("record"), sequence=sequence, project=p,
                    project_id=project_id, revision=rev,
                    record_parents=parents_of_record, created_at=created, new_revision=new_revision,
                    revision_data=revision_data, branch=sub.branch, release=sub.release, subjects=changed,
                    observations=prepared, decisions=decisions, corrections=corrections,
                    **({"review": review} if review else {}), **({"policies": policies} if policies else {}),
                    **({"inbox": sub.inbox} if sub.inbox else {}),
                    **({"annotation": annotation} if annotation else {}),
                    submission=sub.submission, fingerprint=fingerprint)

    def observation(self, observation_id):
        with self.catalog._get_connection() as conn:
            row = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                               (self.project, observation_id)).fetchone()
            if not row:
                raise ValueError("Unknown observation")
            return json.loads(row[0])


def ancestors(revisions, roots):
    result = {}
    queue = deque((r, 0) for r in roots)
    while queue:
        revision, distance = queue.popleft()
        if revision in result:
            continue
        result[revision] = distance
        queue.extend((r, distance + 1) for r in revisions.get(revision, {}).get("parents", []))
    return result
