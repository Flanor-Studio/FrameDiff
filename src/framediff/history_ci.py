"""Publish a producer's recording and report revision-scoped CI outcomes."""

from collections import Counter
import json
from pathlib import Path
import subprocess
import sqlite3

from .history import lookup, record_heads
from .history_authoring import load_events, map_events
from .history_compare import compare_revisions, review_scope
from .history_media import digest, variant_key
from .history_guard import publication_lease
from .history_models import Mark, Submission
from .history_pixels import compare_pixels, pixel_policy
from .history_query import permalink
from .history_review import BranchView, observation_review
from .media import build_frame_index, select_frame


def build_context(history, session, checkout):
    context = session.model_dump(include={"revision", "branch", "parents", "map_parent", "build"}, exclude_none=True)
    ancestors = None
    if checkout:
        from .history_cli import git_ancestors, git_build

        build, branch = git_build(checkout, history.store.base_dir)
        head = build["commit"]
        dirty = build.get("dirty_digest")
        rev = f"{head}-dirty-{dirty}" if dirty else head
        if context.get("revision", rev) != rev:
            raise ValueError("Declared revision differs from the measured producer checkout")
        context["revision"] = rev
        context["build"] = {**context.get("build", {}), **build}
        context.setdefault("parents", [head] if dirty else build["parents"])
        if branch:
            context.setdefault("branch", branch)
        def ancestors(indexed):
            return git_ancestors(checkout, build, Submission(**context), indexed)
    if not context.get("revision") or not context.get("branch"):
        raise ValueError("Supply the recorded revision and branch, or a producer checkout (detached HEAD needs a branch)")
    return context, ancestors


def import_clips(history, session, declaration, base):
    marks, inbox = [], []
    keys = {subject.key for subject in declaration.subjects}
    for clip in session.clips:
        declaration.check_variant(clip.variant)
        media = history.media.import_file(base / clip.file)
        events = load_events(clip, base)
        if events:
            source = history.media.path(media["sha256"])
            index = build_frame_index(source, history.media.cache) if media["mime"].startswith("video/") else None
            last = index.relative_ms_for_ordinal(len(index.frames) - 1) if index else 0
            observations, problems = map_events(declaration, clip, media, events, last)
            inbox.extend(problems)
            for mark in observations:
                if mark.end_ms is not None and select_frame(index, mark.at_ms).actual_ms >= mark.end_ms:
                    inbox.append(dict(reason="no_presented_frame_in_span", run=clip.run, media=media,
                                      markers=mark.provenance["markers"]))
                else:
                    marks.append(mark)
        if clip.subject in keys:
            marks.append(Mark(subject=clip.subject, file=media["sha256"], variant=clip.variant, run=clip.run,
                              method="producer", end_ms=media.get("duration_ms"),
                              provenance={"file": Path(clip.file).name}))
        elif clip.subject or not events:
            inbox.append(dict(reason="undeclared_subject" if clip.subject else "unassigned_recording",
                              subject=clip.subject, run=clip.run, media=media))
    return marks, inbox


def summarize(history, receipt, context, policy, inbox, *, full=False):
    revision, branch = receipt["revision"], context["branch"]
    outcomes, pending, seen = [], 0, []
    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        evaluated_heads = record_heads(conn, history.project)
        view = BranchView(conn, history.project, branch, revision)
        subjects = view.subjects
        data = conn.execute("SELECT data FROM vh_revisions WHERE project=? AND rev=?",
                            (history.project, revision)).fetchone()
        parent = json.loads(data[0]).get("map_parent")
        known_parent = conn.execute("SELECT 1 FROM vh_revisions WHERE project=? AND rev=?",
                                    (history.project, parent)).fetchone()
        for observation_id in receipt["observations"]:
            row = conn.execute("""SELECT o.data,coalesce(a.subject,o.subject) FROM vh_observations o
                LEFT JOIN vh_assignments a ON a.project=o.project AND a.rev=? AND a.observation=o.id
                WHERE o.project=? AND o.id=?""", (revision, history.project, observation_id)).fetchone()
            if not row:
                return dict(schema_version=1, status="recording_failure", reason="A published CI original is unavailable", exit_code=2,
                            record=receipt["record"], project=receipt["project"], revision=revision, branch=branch)
            obs, sid = json.loads(row[0]), row[1]
            variant = obs["variant"]
            seen.append((sid, json.loads(obs["variant_key"])))
            reference = view.reference(sid, obs["variant_key"])
            ref = reference["reference"]
            review = observation_review(view, sid, obs, reference)["status"]
            baseline_id = ref["observation"] if ref else None
            prior = None
            if review == "approved":
                state = "approved_change"
            elif review in ("conflict", "request_changes"):
                state = "review_conflict" if review == "conflict" else "request_changes"
            elif ref:
                previous = conn.execute("SELECT data FROM vh_observations WHERE project=? AND id=?",
                                        (history.project, ref["observation"])).fetchone()
                prior = json.loads(previous[0]) if previous else None
                if not prior or review_scope(prior) != review_scope(obs):
                    state = "needs_reference"
                else:
                    state = "unchanged" if history.media.same_visual(prior, obs) else "visual_change"
            elif known_parent:
                comparison = compare_revisions(history, sid, revision, base=parent, variant=variant,
                                               head_observation=observation_id, _conn=conn)
                state = {"changed": "visual_change", "unchanged": "unchanged"}.get(comparison["status"], "needs_reference")
                base = comparison.get("base", {}).get("exact")
                baseline_id = base["id"] if base else None
                prior = base
            else:
                state = "needs_reference"
            if (state == "visual_change" and prior and obs.get("end_ms") is None
                    and prior.get("end_ms") is None and pixel_policy(conn, history.project, revision, sid, obs["variant_key"])):
                pixels = compare_pixels(history, conn, revision, sid, prior, obs, diagnostics=False)
                if pixels.get("within_tolerance"):
                    state = "unchanged"
            if state != "approved_change" and not (state == "unchanged" and ref and review == "pending"):
                pending += 1
            item = dict(subject=subjects[sid]["key"], observation=observation_id, status=state,
                        link=permalink(receipt["project"], revision, sid, observation_id))
            if full:
                item.update(variant=variant, baseline=baseline_id, baseline_decision=ref["id"] if ref else None,
                            reference_status=reference["status"], reference_alternatives=reference["expected"],
                            decision_status=review)
            outcomes.append(item)
    missing = []
    for requirement in policy.required:
        sid = lookup(subjects, requirement.subject)["id"]
        expected = json.loads(variant_key(requirement.variant))
        if not any(k == sid and all(v.get(d) == value for d, value in expected.items()) for k, v in seen):
            missing.append(requirement.model_dump())
    blocked = bool(missing or (policy.fail_unmapped and inbox) or (policy.require_review and pending))
    return dict(schema_version=1, project=receipt["project"], revision=revision, branch=branch, record=receipt["record"],
                counts={**Counter(o["status"] for o in outcomes), "unmapped_evidence": len(inbox)},
                observations=outcomes if full else outcomes[:30], observations_total=len(outcomes), missing_coverage=missing,
                policy=policy.model_dump(), **(dict(evaluated_heads=evaluated_heads) if full else {}),
                pending_review=pending, exit_code=int(blocked), status="policy_failed" if blocked else "published")


def ci(history, session, declaration, base, checkout=None, *, full=False):
    if session.recording_error or not session.clips:
        return dict(schema_version=1, status="recording_failure", reason=session.recording_error or "No recordings supplied", exit_code=2)
    try:
        context, ancestors = build_context(history, session, checkout)
        with publication_lease(history.media.root):
            marks, inbox = import_clips(history, session, declaration, base)
            key = session.submission or "ci-" + digest([context, session.model_dump(), declaration.model_dump(exclude={"policy"}),
                                                       [m.model_dump() for m in marks], inbox])
            sub = Submission(**context, submission=key, subjects=declaration.changes(), observations=marks, inbox=inbox)
            receipt = history.apply(sub, history.media.blobs, git_ancestors=ancestors)
        return summarize(history, receipt, context, declaration.policy, inbox, full=full)
    except (OSError, ValueError, RuntimeError, sqlite3.Error, subprocess.SubprocessError) as exc:
        return dict(schema_version=1, status="recording_failure", reason=str(exc), exit_code=2)


def submission(history, conn, record_id):
    row = conn.execute("SELECT sequence FROM vh_records WHERE project=? AND id=?",
                       (history.project, record_id)).fetchone()
    if not row:
        raise ValueError("Unknown publication record")
    rec = history._read_record(row["sequence"])
    return rec
