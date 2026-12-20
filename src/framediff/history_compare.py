"""Compare immutable observations across the project's recorded revision graph."""

from contextlib import nullcontext
from graphlib import TopologicalSorter
import json

from .history import ancestors
from .history_media import variant_key
from .history_query import permalink
from .history_reader import effective_rows, find_subject, HistoryQueryError, revision_context


def _revision(conn, project, revisions, selector):
    refs = {row[0] for row in conn.execute("SELECT rev FROM vh_refs WHERE project=? AND name=?", (project, selector))}
    if len(refs) > 1:
        raise ValueError(f"Reference {selector!r} names multiple revisions")
    revision = next(iter(refs), selector)
    if revision not in revisions:
        raise ValueError(f"Unknown revision or reference {selector!r}")
    return revision


def _merge_bases(revisions, left, right):
    common = ancestors(revisions, [left]).keys() & ancestors(revisions, [right]).keys()
    # All parents of a common ancestor are themselves common. Remove non-maximal bases.
    older = {p for r in common for p in revisions.get(r, {}).get("parents", [])}
    return sorted(common - older)


def _observations(conn, project, revision, subject, lineage, project_id):
    rows = effective_rows(conn, project, revision, subject, lineage)
    found = []
    for row in rows:
        observation = json.loads(row[0])
        observation["address"] = permalink(project_id, revision, subject, observation["id"])
        found.append(observation)
    return found


def _closest_variants(observations, lineage):
    if not observations:
        return set()
    nearest = lineage[observations[0]["revision"]]
    return {o["variant_key"] for o in observations if lineage[o["revision"]] == nearest}


def _endpoint(revision, observations=(), lineage=None, variant=None, exact_id=None):
    relevant = [o for o in observations if variant is None or o["variant_key"] == variant]
    exact = next((o for o in relevant if o["revision"] == revision and (exact_id is None or o["id"] == exact_id)), None)
    inherited = [o for o in relevant if o["revision"] != revision]
    nearest = []
    if inherited:
        distance = lineage[inherited[0]["revision"]]
        by_revision = {}
        for observation in inherited:
            if lineage[observation["revision"]] != distance:
                break
            by_revision.setdefault(observation["revision"], observation)
        nearest = list(by_revision.values())
    return dict(revision=revision, exact=exact, nearest_ancestor=nearest[0] if len(nearest) == 1 else None,
                nearest_ancestors=nearest)


def _scope(obs):
    media = obs["media"]
    return (media["width"], media["height"], obs["variant_key"], obs.get("region"), "end_ms" in obs)


def review_scope(obs):
    return _scope(obs), obs.get("event"), obs.get("occurrence")


def _first_changes(history, conn, project, project_id, subject, revisions, head, baseline):
    """Return earliest changed samples under DAG ancestry, preserving incomparable branch results."""
    base = baseline["revision"]
    lineage = ancestors(revisions, [head])
    if base not in lineage:
        return []
    graph = {r: revisions.get(r, {}).get("parents", []) for r in lineage}
    # Subject corrections are revision scoped. Read each historical sample as assigned at that commit.
    scope = _scope(baseline)
    rows = conn.execute("""SELECT o.rev,o.data,o.rowid AS position FROM vh_observations o
               WHERE o.project=:project AND o.variant=:variant AND o.subject=:subject
               AND NOT EXISTS (SELECT 1 FROM vh_assignments a WHERE a.project=o.project AND a.rev=o.rev
                   AND a.observation=o.id AND a.subject<>:subject)
               UNION ALL SELECT o.rev,o.data,o.rowid FROM vh_assignments a
               JOIN vh_observations o ON o.id=a.observation AND o.project=a.project AND o.rev=a.rev
               WHERE a.project=:project AND a.subject=:subject AND o.variant=:variant AND o.subject<>:subject
               ORDER BY position""", dict(project=project, variant=baseline["variant_key"], subject=subject))
    latest = {rev: json.loads(data) for rev, data, _ in rows if rev in lineage}
    samples = {rev: sample for rev, sample in latest.items() if _scope(sample) == scope}
    # Only revisions on a path from the baseline to the candidate can establish the range.
    # Track each frontier once, even through long stretches without evidence.
    reachable = {base}
    has_change = set()
    samples[base] = baseline
    first = []
    order = {rev: i for i, rev in enumerate(TopologicalSorter(graph).static_order())}
    for rev in order:
        parents = graph[rev]
        if rev == base or not reachable.intersection(parents):
            continue
        reachable.add(rev)
        if has_change.intersection(parents):
            has_change.add(rev)
            continue
        sample = samples.get(rev)
        if sample is None or history.media.same_visual(sample, baseline):
            continue
        gaps, predecessors = set(), set()
        pending = list(parents)
        while pending:
            parent = pending.pop()
            if parent not in reachable or parent in gaps:
                continue
            if parent in samples:
                predecessors.add(parent)
            else:
                gaps.add(parent)
                pending.extend(graph[parent])
        first.append(dict(revision=rev, observation=sample["id"],
                          address=permalink(project_id, rev, subject, sample["id"]),
                          previous_revision=next(iter(predecessors)) if len(predecessors) == 1 else None,
                          previous_revisions=sorted(predecessors, key=order.get),
                          unobserved_revisions=sorted(gaps, key=order.get)))
        has_change.add(rev)
    return first


def compare_revisions(history, subject, head, *, base=None, mode="pair", variant=None, branch=None,
                      head_observation=None, base_observation=None, _conn=None, _revisions=None):
    if mode not in ("pair", "merge_base", "approved", "previous"):
        raise ValueError("Unknown revision comparison mode")
    if mode == "approved" and not branch:
        raise ValueError("An approved comparison requires a reference branch")
    if base_observation and mode != "pair":
        raise ValueError("A pinned baseline requires an explicit revision pair")
    if isinstance(variant, str):
        variant = json.loads(variant)
    if variant is not None and not isinstance(variant, dict):
        raise ValueError("Variant must be a JSON object")
    project = history.project
    with nullcontext(_conn) if _conn else history.catalog._get_connection() as conn:
        if not _conn:
            conn.execute("BEGIN")
        if mode == "previous" and _revisions is None:
            project_id, head_rev, revisions, _ = revision_context(history, conn, head)
            base_rev = None
        else:
            revisions = _revisions or {r: json.loads(data) for r, data in conn.execute(
                "SELECT rev,data FROM vh_revisions WHERE project=?", (project,))}
            head_rev = head if mode == "previous" else _revision(conn, project, revisions, head)
            base_rev = _revision(conn, project, revisions, base) if mode in ("pair", "merge_base") else None
            project_id = conn.execute("SELECT id FROM vh_projects WHERE project=?", (project,)).fetchone()[0]
        try:
            subject_id = find_subject(conn, project, head_rev, subject)["id"]
        except HistoryQueryError as exc:
            if base_rev is None or exc.code != "subject_not_found":
                raise
            subject_id = find_subject(conn, project, base_rev, subject)["id"]
        head_line = ancestors(revisions, [head_rev])
        after = _observations(conn, project, head_rev, subject_id, head_line, project_id)
        pinned = next((o for o in after if o["id"] == head_observation and o["revision"] == head_rev), None)
        if head_observation and not pinned:
            raise ValueError("Candidate observation does not belong to the selected revision and subject")
        result = dict(schema_version=1, project=project, project_id=project_id, subject=subject_id, mode=mode,
                      first_observed_change=None, first_observed_changes=[], approved_reference=None,
                      merge_bases=[], base=_endpoint(None), head=_endpoint(head_rev))
        if mode == "merge_base":
            bases = _merge_bases(revisions, base_rev, head_rev)
            result["merge_bases"] = bases
            if len(bases) != 1 or bases[0] not in revisions:
                result.update(status="conflict" if len(bases) > 1 else "missing",
                              reason="Select an explicit recorded revision pair to compare these histories.")
                return result
            base_rev = bases[0]
        base_line = ancestors(revisions, [base_rev]) if base_rev else {}
        before = _observations(conn, project, base_rev, subject_id, base_line, project_id) if base_rev else []
        if base_observation and not any(o["id"] == base_observation and o["revision"] == base_rev for o in before):
            raise ValueError("Baseline observation does not belong to the selected revision and subject")
        review_view = None
        if mode == "approved":
            from .history_review import BranchView
            branch_tip = conn.execute("SELECT rev FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
                                      (project, branch)).fetchone()
            if not branch_tip:
                raise ValueError(f"Unknown review branch {branch!r}")
            review_revision = head_rev if head_rev in ancestors(revisions, [branch_tip[0]]) else branch_tip[0]
            review_view = BranchView(conn, project, branch, revision=review_revision)
        key = variant_key(variant) if variant is not None else None
        if pinned:
            if key is not None and key != pinned["variant_key"]:
                raise ValueError("Candidate observation does not match the requested variant")
            key = pinned["variant_key"]
        head_variants = {key} if pinned else _closest_variants(after, head_line)
        base_variants = _closest_variants(before, base_line)
        if key is None:
            options = (head_variants & base_variants) or head_variants or base_variants
            if not options and review_view:
                options = {k for sid, k in review_view.by_subject if sid == subject_id}
            if len(options) > 1:
                raise ValueError("Select a variant for this comparison: " + ", ".join(sorted(options)))
            key = next(iter(options), None)
        result["variant_key"] = key
        result["head"] = _endpoint(head_rev, after, head_line, key, head_observation)
        result["base"] = _endpoint(base_rev, before, base_line, key, base_observation)
        if mode == "previous":
            candidate = result["head"]["exact"]
            previous = result["head"]["nearest_ancestors"]
            if not candidate or not previous:
                result.update(status="missing", reason="The comparison needs a recorded candidate and an earlier observation of the same variant.")
                return result
            if len(previous) > 1:
                result["base"]["nearest_ancestors"] = previous
                result.update(status="conflict", reason="Multiple ancestors are equally close. Select a revision pair to compare.")
                return result
            baseline = previous[0]
            result["base"] = _endpoint(baseline["revision"], previous, variant=key)
        if review_view and key is not None:
            reference = review_view.reference(subject_id, key)
            result["approved_reference"] = reference
            if reference["status"] == "conflict":
                result.update(status="conflict", reason="Inherited approvals require an explicit resolution.")
                return result
            if reference["reference"]:
                row = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                                   (project, reference["reference"]["observation"])).fetchone()
                if row:
                    obs = json.loads(row[0])
                    obs["address"] = permalink(project_id, obs["revision"], subject_id, obs["id"])
                    result["base"] = _endpoint(obs["revision"], [obs], {obs["revision"]: 0}, key)
        if variant is None and len(base_variants) == len(head_variants) == 1 and head_variants != base_variants:
            # Preserve each side's nearest variant, including gaps in exact coverage.
            result["base"] = _endpoint(base_rev, before, base_line, next(iter(base_variants)))
        left, right = result["base"]["exact"], result["head"]["exact"]
        prior = left or result["base"]["nearest_ancestor"]
        if prior and mode != "previous":
            changes = _first_changes(history, conn, project, project_id, subject_id, revisions, head_rev, prior)
            result["first_observed_changes"] = changes
            result["first_observed_change"] = changes[0] if len(changes) == 1 else None
        if left is None or right is None:
            result.update(status="missing", reason="The comparison needs exact evidence on both sides.")
        elif _scope(left) != _scope(right):
            result.update(status="incompatible", reason="The evidence differs in viewport, variant, region or interval type.")
        else:
            result["status"] = "unchanged" if history.media.same_visual(left, right) else "changed"
        return result
