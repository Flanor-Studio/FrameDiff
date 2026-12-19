"""Shared project, revision, variant and evidence resolution for CLI and Inspector."""

from collections import defaultdict
import json
from urllib.parse import urlencode

from .history import ancestors, lookup, record_heads, subjects_at
from .history_media import variant_key
from .history_review import BranchView, observation_review


def catalog_options(catalog):
    with catalog._get_connection() as conn:
        conn.execute("BEGIN")
        projects = []
        for p in conn.execute("SELECT * FROM vh_projects ORDER BY project"):
            revs = [r[0] for r in conn.execute(
                "SELECT rev FROM vh_revisions WHERE project=? ORDER BY rowid DESC", (p["project"],))]
            refs = [dict(r) for r in conn.execute("SELECT name,kind,rev FROM vh_refs WHERE project=?", (p["project"],))]
            variants = [r[0] for r in conn.execute(
                "SELECT DISTINCT variant FROM vh_observations WHERE project=? ORDER BY variant", (p["project"],))]
            projects.append(dict(name=p["project"], id=p["id"], revisions=revs, refs=refs, variants=variants,
                                 heads=record_heads(conn, p["project"])))
        return projects


def permalink(project_id, rev, subject, obs=None):
    params = dict(project=project_id, rev=rev, subject=subject)
    if obs:
        params["obs"] = obs
    return "#/map?" + urlencode(params)


def resolve(history, revision=None, variant=None, subject=None, branch=None):
    p = history.project
    if variant is not None:
        raw = json.loads(variant) if isinstance(variant, str) else variant
        if not isinstance(raw, dict):
            raise ValueError("Variant must be a JSON object")
        variant = variant_key(raw)
    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        revisions = {r["rev"]: json.loads(r["data"]) for r in conn.execute(
            "SELECT * FROM vh_revisions WHERE project=? ORDER BY rowid", (p,))}
        if not revisions and revision is None and subject is None:
            return dict(project=p, revision=None, subjects=[])
        ref = conn.execute("SELECT rev,kind FROM vh_refs WHERE project=? AND name=?", (p, revision)).fetchone()
        rev = ref[0] if ref else revision or next(reversed(revisions), None)
        if rev not in revisions:
            raise ValueError(f"Unknown revision {rev!r} in project {p!r}")
        lineage = ancestors(revisions, [rev])
        subjects = subjects_at(conn, p, rev)
        selected = lookup(subjects, subject) if subject else None
        branch = branch or (revision if ref and ref["kind"] == "branch" else None)
        review = BranchView(conn, p, branch, rev) if selected and branch else None
        counts = defaultdict(int)
        if selected:
            from .history_reader import effective_rows
            source = ((row[0], None, None, 1) for row in
                      effective_rows(conn, p, rev, selected["id"], lineage))
            # A correction is scoped to the map revision, independently of an observation's original subject.
            corrections = {r["observation"]: r["reason"] for r in conn.execute(
                "SELECT observation,reason FROM vh_assignments WHERE project=? AND rev=? AND subject=?",
                (p, rev, selected["id"]))}
        else:
            # One representative per subject, revision and variant is sufficient for map coverage and change.
            source = conn.execute("""WITH groups AS (
                SELECT max(o.rowid) AS position,a.subject AS corrected_subject,a.reason,count(*) AS copies
                FROM vh_observations o LEFT JOIN vh_assignments a
                  ON a.observation=o.id AND a.project=o.project AND a.rev=?
                WHERE o.project=? GROUP BY coalesce(a.subject,o.subject),o.rev,o.variant
                ) SELECT o.data,g.corrected_subject,g.reason,g.copies FROM groups g
                JOIN vh_observations o ON o.rowid=g.position ORDER BY g.position DESC""", (rev, p))
        by_subject = defaultdict(list)
        for data, corrected, reason, copies in source:
            obs = json.loads(data)
            if selected and obs["id"] in corrections:
                corrected, reason = selected["id"], corrections[obs["id"]]
            effective = corrected or obs["subject"]
            if corrected:
                obs["assignment"] = dict(subject=effective, revision=rev, reason=reason)
            by_subject[effective].append(obs)
            if obs["revision"] in lineage:
                counts[effective] += copies
        decisions = defaultdict(list)
        for r in conn.execute("""SELECT d.observation,d.data FROM vh_decisions d JOIN vh_observations o
                ON o.id=d.observation WHERE o.project=? ORDER BY d.rowid""", (p,)):
            decision = json.loads(r["data"])
            if decision["revision"] in lineage:
                decisions[r["observation"]].append(decision)
        project_id = conn.execute("SELECT id FROM vh_projects WHERE project=?", (p,)).fetchone()[0]
        rows = []
        parent_ids = {s for parent in revisions[rev]["parents"] for s in subjects_at(conn, p, parent)}
        for item in ([selected] if selected else subjects.values()):
            observations = by_subject[item["id"]]
            history_items = [o for o in observations if o["revision"] in lineage]
            history_items.sort(key=lambda o: lineage[o["revision"]])
            references = {}
            for o in history_items:
                scoped = [d for d in decisions[o["id"]] if d.get("subject", o["subject"]) == item["id"]]
                o["review"] = min(reversed(scoped), key=lambda d: lineage[d["revision"]], default=None)
                o["address"] = permalink(project_id, rev, item["id"], o["id"])
                if review:
                    key = o["variant_key"]
                    if key not in references:
                        references[key] = review.reference(item["id"], key)
                    o["branch_review"] = observation_review(review, item["id"], o, references[key])
            relevant = [o for o in history_items if variant is None or o["variant_key"] == variant]
            obs = next(iter(relevant), None)
            match = "exact" if obs and obs["revision"] == rev else "ancestor" if obs else None
            if not obs and history_items:
                obs, match = history_items[0], "alternate_variant"
            ever_observed = bool(observations)
            if selected and not ever_observed:
                ever_observed = conn.execute("""SELECT 1 FROM vh_observations o
                    LEFT JOIN vh_assignments a ON a.observation=o.id AND a.project=o.project AND a.rev=?
                    WHERE o.project=? AND coalesce(a.subject,o.subject)=? LIMIT 1""", (rev, p, item["id"])).fetchone()
            coverage = "missing" if ever_observed else "never_observed"
            if match == "exact":
                coverage = "observed"
            if item["retired"]:
                coverage = "retired"
            change = "added" if item["id"] not in parent_ids and not item["retired"] else None
            if match == "exact":
                previous = next((o for o in relevant if o["revision"] != rev and
                                 o["variant_key"] == obs["variant_key"]), None)
                if previous:
                    change = "unchanged" if previous["visual_digest"] == obs["visual_digest"] else "changed"

            row = dict(**item, project=p, project_id=project_id, revision=rev, coverage=coverage, change=change,
                       match=match, observation=obs, count=counts[item["id"]],
                       address=permalink(project_id, rev, item["id"], obs["id"] if obs else None))
            if selected:
                row["history"] = history_items
                return row
            rows.append(row)
        return dict(project=p, project_id=project_id, revision=rev, revision_data=revisions[rev], subjects=rows)
