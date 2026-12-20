"""Branch-scoped decisions, reference resolution and review queues over the portable journal."""

from collections import defaultdict
import json
from urllib.parse import urlencode

from .history_media import packed, variant_key
from .history_models import ReviewChange, Submission


class ReviewConflict(ValueError):
    def __init__(self, detail):
        self.detail = detail
        super().__init__(packed(detail))


def index_review_scope(conn, rec):
    """Freeze inheritance at fork/merge time, including branches sharing a commit."""
    project, rev, branch = rec["project"], rec["revision"], rec.get("branch") or ""
    if not branch and not rec["new_revision"]:
        return
    scopes = list(conn.execute(
        "SELECT sequence,branch FROM vh_review_scopes WHERE project=? AND rev=? ORDER BY sequence",
        (project, rev)))
    if any(r["branch"] == branch for r in scopes):
        return
    if scopes:
        # A new branch starts directly at an already published commit. Keep divergent
        # branch choices visible if the commit alone cannot distinguish the fork source.
        bases = [r["sequence"] for r in scopes]
    else:
        bases = []
        for parent in rec["revision_data"]["parents"]:
            options = list(conn.execute(
                "SELECT sequence,branch FROM vh_review_scopes WHERE project=? AND rev=? ORDER BY sequence",
                (project, parent)))
            same_branch = [r for r in options if r["branch"] == branch] if branch or not rec["revision_data"].get("git_ancestor") else []
            bases.extend(r["sequence"] for r in same_branch or options)
    # Fast-forwarding an existing branch can join two review histories even with
    # a single Git parent. Retain its own latest reachable choices as alternatives.
    if branch and bases:
        pending, visited = list(bases), set()
        while pending:
            idx = pending.pop()
            if idx in visited:
                continue
            visited.add(idx)
            source = conn.execute("SELECT branch,parents FROM vh_review_scopes WHERE sequence=?", (idx,)).fetchone()
            if source["branch"] == branch:
                if idx not in bases:
                    bases.append(idx)
            else:
                pending.extend(json.loads(source["parents"]))
    conn.execute("INSERT INTO vh_review_scopes VALUES (?,?,?,?,?)",
                 (rec["sequence"], project, branch, rev, packed(bases)))


def _reachable(scopes, roots):
    # Each edge permits only decisions already published when its child was created.
    limits = {}
    pending = list(roots)
    while pending:
        idx, branch, cutoff = pending.pop()
        scope = scopes[idx]
        branch = scope["branch"] or branch
        if cutoff <= limits.get((idx, branch), -1):
            continue
        limits[idx, branch] = cutoff
        parents = scope["parents"]
        if scope["git_gap"]:
            # A skipped Git commit can be shared by branches whose approvals
            # already diverged at the same source parent. Carry the reader's
            # branch through the gap, respecting each distinct merge parent.
            matching = {scopes[p]["rev"] for p in parents if scopes[p]["branch"] == branch}
            parents = [p for p in parents if scopes[p]["rev"] not in matching or scopes[p]["branch"] == branch]
        pending.extend((p, branch, cutoff if scopes[p]["branch"] == branch else min(cutoff, idx - 1)) for p in parents)
    return limits


class BranchView:
    def __init__(self, conn, project, branch, revision=None, head=None):
        from .history import ancestors, subjects_at

        if head is None:
            head_row = conn.execute("SELECT rev FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
                                    (project, branch)).fetchone()
            if not head_row:
                raise ValueError(f"Unknown review branch {branch!r}")
            self.head = head_row[0]
        else:
            self.head = head
        self.revision = revision or self.head
        self.project, self.branch = project, branch
        self.project_id = conn.execute("SELECT id FROM vh_projects WHERE project=?", (project,)).fetchone()[0]
        graph = {r["rev"]: json.loads(r["data"]) for r in conn.execute(
            "SELECT rev,data FROM vh_revisions WHERE project=?", (project,))}
        if self.revision not in graph or self.revision not in ancestors(graph, [self.head]):
            raise ValueError("Review revision is outside the branch ancestry")
        self.lineage = ancestors(graph, [self.revision])
        self.subjects = subjects_at(conn, project, self.revision)
        scopes = {}
        for row in conn.execute("SELECT * FROM vh_review_scopes WHERE project=?", (project,)):
            scopes[row["sequence"]] = dict(rev=row["rev"], branch=row["branch"], parents=json.loads(row["parents"]),
                                           git_gap=not row["branch"] and "git_ancestor" in graph[row["rev"]])
        head_scope = next((idx for idx, scope in scopes.items()
                           if scope["rev"] == self.head and scope["branch"] == branch), None)
        if head_scope is None:
            raise ValueError(f"Branch {branch!r} has no review scope at revision {self.head!r}")
        last = conn.execute("SELECT coalesce(max(sequence),0) FROM vh_records").fetchone()[0]
        paths = _reachable(scopes, [(head_scope, branch, last)])
        if self.revision != self.head:
            paths = _reachable(scopes, [(idx, name, cutoff) for (idx, name), cutoff in paths.items()
                                        if scopes[idx]["rev"] == self.revision])
        visible = {}
        for (idx, _), cutoff in paths.items():
            visible[idx] = max(visible.get(idx, -1), cutoff)
        self.by_subject = defaultdict(list)
        self.latest = {}
        self.by_id = {}
        for row in conn.execute("SELECT scope,sequence,data FROM vh_branch_reviews WHERE project=? ORDER BY sequence",
                                (project,)):
            if row["sequence"] <= visible.get(row["scope"], -1):
                d = json.loads(row["data"])
                self.by_subject[d["subject"], d["variant_key"]].append(d)
                self.latest[d["subject"], d["variant_key"], d["observation"]] = d
                self.by_id[d["id"]] = d

    def reference(self, subject, variant):
        entries = self.by_subject[subject, variant]
        changes = [d for d in entries if d["action"] != "request_changes"]
        replaced = {previous for d in changes for previous in d["expected"]}
        heads = sorted((d for d in changes if d["id"] not in replaced), key=lambda d: d["id"])
        status = "unapproved"
        if len(heads) > 1:
            status = "conflict"
        elif heads:
            status = "withdrawn" if heads[0]["action"] == "withdraw" else "approved"
        params = dict(project=self.project_id, branch=self.branch, subject=subject, variant=variant)
        return dict(project=self.project, project_id=self.project_id, branch=self.branch, revision=self.revision,
                    subject=subject, variant_key=variant, status=status, expected=[d["id"] for d in heads],
                    reference=heads[0] if status == "approved" else None, alternatives=heads,
                    address="/api/v1/history/approved?" + urlencode(params))


def approved(history, branch, subject, variant, revision=None):
    from .history import lookup

    raw = json.loads(variant) if isinstance(variant, str) else variant
    if not isinstance(raw, dict):
        raise ValueError("Approved reference requires an exact JSON variant object")
    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        view = BranchView(conn, history.project, branch, revision)
        return view.reference(lookup(view.subjects, subject)["id"], variant_key(raw))


def _validate_action(change, current):
    if sorted(change.expected) != current["expected"]:
        raise ReviewConflict(dict(code="reference_conflict", expected=sorted(change.expected),
                                  actual=current["expected"], alternatives=current["alternatives"],
                                  observation=change.observation))
    if change.action == "approve" and current["status"] not in ("unapproved", "withdrawn"):
        raise ValueError("Use supersede to replace an approved reference or resolve a merge")
    if change.action == "supersede" and current["status"] not in ("approved", "conflict"):
        raise ValueError("Supersede requires an approved reference or conflicting decisions")
    if change.action == "withdraw":
        if current["status"] not in ("approved", "conflict") or not any(
            d["observation"] == change.observation for d in current["alternatives"]
        ):
            raise ValueError("Withdraw must name an approved observation or a conflicting alternative")


def prepare_review(conn, project, branch, revision, change, created, media):
    from .history import lookup, new_id

    view = BranchView(conn, project, branch)
    if view.head != revision:
        raise ReviewConflict(dict(code="branch_head_conflict", expected_revision=revision, actual_revision=view.head,
                                  expected=sorted(change.expected), observation=change.observation))
    declared = lookup(view.subjects, change.subject)["id"] if change.subject else None
    # Withdrawal targets the immutable approval, even after its media is lost
    # or the observation is subsequently reassigned to a different subject.
    withdrawn = None
    if change.action == "withdraw":
        for identifier in change.expected:
            candidate = view.by_id.get(identifier)
            if candidate and candidate["observation"] == change.observation:
                if declared is None or candidate["subject"] == declared:
                    withdrawn = candidate
                    break
    if withdrawn:
        subject, variant, artifact = withdrawn["subject"], withdrawn["variant_key"], withdrawn["artifact"]
    else:
        row = conn.execute("""SELECT o.rev, o.blob, o.variant, o.subject AS original, coalesce(a.subject,o.subject) AS subject
            FROM vh_observations o LEFT JOIN vh_assignments a ON a.project=o.project AND a.rev=? AND a.observation=o.id
            WHERE o.project=? AND o.id=?""", (revision, project, change.observation)).fetchone()
        if not row or row["rev"] not in view.lineage or row["subject"] not in view.subjects:
            raise ValueError("Unknown review observation in branch ancestry")
        expected_subject = declared or row["original"]
        if row["subject"] != expected_subject:
            raise ReviewConflict(dict(code="assignment_conflict", observation=change.observation,
                                      expected_subject=expected_subject, actual_subject=row["subject"]))
        subject, variant, artifact = row["subject"], row["variant"], row["blob"]
    current = view.reference(subject, variant)
    _validate_action(change, current)
    if change.action in ("approve", "supersede"):
        media.verified_path(artifact)
    decision_id = new_id("decision")
    address = f"/api/v1/history/decisions/{decision_id}?" + urlencode(dict(project=view.project_id))
    return dict(change.model_dump(), expected=current["expected"], id=decision_id, project=project,
                project_id=view.project_id, revision=revision, branch=branch, subject=subject,
                variant_key=variant, artifact=artifact, created_at=created, address=address)


def index_review(conn, rec, causal_decisions=None):
    d = rec["review"]
    project, branch, rev = rec["project"], rec["branch"], rec["revision"]
    if (d["project"], d["project_id"], d["branch"], d["revision"]) != (project, rec["project_id"], branch, rev):
        raise ValueError("Review record disagrees with its project, branch or revision")
    view = BranchView(conn, project, branch, revision=rev, head=rev if rec.get("_imported") else None)
    if d["subject"] not in view.subjects:
        raise ValueError("Review refers to an unknown subject")
    change = ReviewChange.model_validate({k: d[k] for k in ReviewChange.model_fields})
    if causal_decisions is not None:
        key = (d["subject"], d["variant_key"])
        view.by_subject[key] = [item for item in view.by_subject[key] if item["id"] in causal_decisions]
    state = view.reference(d["subject"], d["variant_key"])
    _validate_action(change, state)
    observed = conn.execute("""SELECT o.blob, o.rev, o.variant, coalesce(a.subject,o.subject) AS subject
        FROM vh_observations o LEFT JOIN vh_assignments a ON a.project=o.project AND a.rev=? AND a.observation=o.id
        WHERE o.project=? AND o.id=?""", (rev, project, d["observation"])).fetchone()
    if change.action == "withdraw":
        if not any(h["observation"] == d["observation"] and h["artifact"] == d["artifact"]
                   for h in state["alternatives"]):
            raise ValueError("Withdrawal disagrees with the approved artifact")
    elif observed:
        if (observed["rev"] not in view.lineage or (observed["blob"], observed["variant"], observed["subject"]) !=
                (d["artifact"], d["variant_key"], d["subject"])):
            raise ValueError("Review disagrees with its observation")
    elif not conn.execute("SELECT 1 FROM vh_unavailable WHERE project=? AND id=? AND blob=?",
                          (project, d["observation"], d["artifact"])).fetchone():
        raise ValueError("Review refers to an unknown artifact")
    scope = conn.execute("SELECT sequence FROM vh_review_scopes WHERE project=? AND branch=? AND rev=?",
                         (project, branch, rev)).fetchone()[0]
    conn.execute("INSERT INTO vh_branch_reviews VALUES (?,?,?,?,?)",
                 (d["id"], project, scope, rec["sequence"], packed(d)))


def review(history, branch, revision, change: ReviewChange):
    return history.apply(Submission(revision=revision, branch=branch, review=change), history.store.base_dir)["review"]


def decision(history, decision_id):
    with history.catalog._get_connection() as conn:
        row = conn.execute("SELECT data FROM vh_branch_reviews WHERE project=? AND id=?",
                           (history.project, decision_id)).fetchone()
        if not row:
            raise ValueError("Unknown branch review decision")
        return json.loads(row[0])


def observation_review(view, subject, observation, current):
    latest = view.latest.get((subject, observation["variant_key"], observation["id"]))
    status = "pending"
    if current["status"] == "conflict":
        status = "conflict"
    elif latest and latest["action"] == "request_changes":
        status = "request_changes"
    elif current["reference"] and current["reference"]["observation"] == observation["id"]:
        status = "approved"
    elif latest:
        status = "withdrawn" if latest["action"] == "withdraw" else "superseded"
    return dict(branch=view.branch, status=status, decision=latest)


def review_queue(history, branch, revision=None):
    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        view = BranchView(conn, history.project, branch, revision)
        items, references = [], {}
        for row in conn.execute("""SELECT o.rev,o.variant,o.data,coalesce(a.subject,o.subject) AS subject
            FROM vh_observations o LEFT JOIN vh_assignments a ON a.observation=o.id AND a.project=o.project AND a.rev=?
            WHERE o.project=? ORDER BY o.rowid DESC""", (view.revision, history.project)):
            subject, variant = row["subject"], row["variant"]
            if row["rev"] not in view.lineage or subject not in view.subjects:
                continue
            scope = (subject, variant)
            if scope not in references:
                references[scope] = view.reference(subject, variant)
            current = references[scope]
            obs = json.loads(row["data"])
            items.append(dict(subject=subject, key=view.subjects[subject]["key"], observation=obs,
                              approved=current, **observation_review(view, subject, obs, current)))
        items.sort(key=lambda i: view.lineage[i["observation"]["revision"]])
        return dict(project=history.project, project_id=view.project_id, branch=branch,
                    revision=view.revision, items=items)
