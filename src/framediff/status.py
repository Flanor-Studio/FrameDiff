"""Unified Git-like visual status, approval, retirement, and live sync fingerprint engine."""

from __future__ import annotations

from collections import Counter
import json
import os
import subprocess
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence
from urllib.parse import urlencode

from .history import VisualHistory, ancestors, lookup, subjects_at
from .history_compare import compare_revisions
from .history_media import variant_key
from .history_models import ReviewChange, SubjectChange, Submission
from .history_pixels import compare_pixels, pixel_policy
from .history_query import permalink
from .history_reader import HistoryQueryError, effective_rows, normalize_variant, revision_context
from .history_review import BranchView, observation_review, review as record_review

STATUS_BUCKETS = (
    "modified",
    "added",
    "removed",
    "missing",
    "attention",
    "within_tolerance",
    "unchanged",
)


def store_fingerprint(catalog, store) -> Dict[str, Any]:
    """Return a fast deterministic state fingerprint for SSE live sync & cache invalidation."""
    with catalog._get_connection() as conn:
        conn.execute("BEGIN")
        vh_seq = conn.execute("SELECT coalesce(max(sequence), 0) FROM vh_records").fetchone()[0]
        cap_count = conn.execute("SELECT count(*) FROM captures").fetchone()[0]
        op_seq = conn.execute("SELECT coalesce(max(rowid), 0) FROM operations").fetchone()[0]
    replay_path = Path(store.base_dir) / "replay.json"
    try:
        replay_mtime = replay_path.stat().st_mtime_ns if replay_path.is_file() else 0
    except FileNotFoundError:
        replay_mtime = 0
    state_version = f"{vh_seq}:{cap_count}:{op_seq}:{replay_mtime}"
    return {
        "state_version": state_version,
        "vh_sequence": vh_seq,
        "captures_count": cap_count,
        "operations_seq": op_seq,
        "replay_mtime_ns": replay_mtime,
    }


def _compact_obs(project_id: str, view_rev: Optional[str], subject_id: str, obs: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not obs:
        return None
    media = obs.get("media") or {}
    frame = obs.get("frame")
    at_ms = obs.get("at_ms")
    if at_ms is None and frame:
        at_ms = frame.get("actual_ms")
    end_ms = obs.get("end_ms")
    obs_id = obs["id"]
    query = urlencode({"project": project_id})
    return {
        "id": obs_id,
        "revision": obs["revision"],
        "variant": obs.get("variant") or {},
        "variant_key": obs.get("variant_key") or "{}",
        "is_clip": end_ms is not None,
        "frame_ordinal": frame["identity"]["ordinal"] if frame else 0,
        "start_ms": at_ms,
        "end_ms": end_ms,
        "width": media.get("width"),
        "height": media.get("height"),
        "mime": media.get("mime"),
        "event": obs.get("event"),
        "occurrence": obs.get("occurrence"),
        "visual_digest": obs.get("visual_digest"),
        "thumbnail_url": f"/api/v1/history/observations/{obs_id}/thumbnail?{query}",
        "media_url": f"/api/v1/history/observations/{obs_id}/media?{query}",
        "address": permalink(project_id, view_rev or obs["revision"], subject_id, obs_id),
    }


def _select_active_branch(conn, project: str, head_rev: str, requested_branch: Optional[str], ctx_branch: Optional[str]) -> Optional[str]:
    if requested_branch:
        row = conn.execute(
            "SELECT rev FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
            (project, requested_branch),
        ).fetchone()
        if row:
            return requested_branch
        raise ValueError(f"Unknown review branch {requested_branch!r}")
    if ctx_branch:
        return ctx_branch
    rows = conn.execute(
        "SELECT name FROM vh_refs WHERE project=? AND kind='branch' AND rev=? ORDER BY name",
        (project, head_rev),
    ).fetchall()
    names = [r[0] for r in rows]
    for preferred in ("main", "master", "local"):
        if preferred in names:
            return preferred
    return names[0] if names else None


def _branch_has_approvals(view: Optional[BranchView]) -> bool:
    if view is None:
        return False
    for subject_id, vkey in list(view.by_subject.keys()):
        ref = view.reference(subject_id, vkey)
        if ref["status"] in ("approved", "conflict"):
            return True
    return False


def _clip_metrics(history: VisualHistory, before: Optional[Dict[str, Any]], after: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    metrics: Dict[str, Any] = {}
    if after and after.get("end_ms") is not None:
        start_ms = after.get("at_ms") or 0
        end_ms = after["end_ms"]
        after_dur = round(float(end_ms) - float(start_ms), 1)
        metrics["start_ms"] = start_ms
        metrics["end_ms"] = end_ms
        metrics["duration_ms"] = after_dur
        if before and before.get("end_ms") is not None:
            b_start = before.get("at_ms") or 0
            b_end = before["end_ms"]
            before_dur = round(float(b_end) - float(b_start), 1)
            metrics["before_duration_ms"] = before_dur
            metrics["duration_delta_ms"] = round(after_dur - before_dur, 1)
            if after.get("event") and before.get("event") == after.get("event"):
                try:
                    from .history_motion import compare_motion

                    motion = compare_motion(
                        history,
                        before["id"],
                        after["id"],
                        event=after["event"],
                        occurrence=after.get("occurrence") or 0,
                        before_occurrence=before.get("occurrence") or 0,
                    )
                    if motion.get("onset_delta_ms") is not None:
                        metrics["onset_delta_ms"] = motion["onset_delta_ms"]
                    metrics["motion_status"] = motion.get("status")
                except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
                    metrics["motion_status"] = "unavailable"
                    metrics["motion_error"] = str(exc)
    return metrics


def _compare_url(
    project_id: str,
    head_rev: str,
    subject_id: str,
    *,
    obs_id: Optional[str],
    vkey: Optional[str],
    baseline_mode: str,
    against: Optional[str],
    active_branch: Optional[str],
) -> str:
    params: Dict[str, str] = {"project": project_id, "rev": head_rev, "subject": subject_id}
    if obs_id:
        params["obs"] = obs_id
    if vkey:
        params["variant"] = vkey
    if baseline_mode == "pair" and against:
        params["compare"] = "pair"
        params["against"] = against
    elif baseline_mode == "approved" and active_branch:
        params["compare"] = "approved"
        params["against"] = active_branch
        params["reviewBranch"] = active_branch
    else:
        params["compare"] = "previous"
    return "#/map?" + urlencode(params)


def compute_status(
    history: VisualHistory,
    *,
    head: Optional[str] = None,
    against: Optional[str] = None,
    variant: Any = None,
    branch: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute canonical Git-like visual status for CLI, HTTP API, MCP, and Inspector UI."""
    norm_variant = normalize_variant(variant)
    vkey_filter = variant_key(norm_variant) if norm_variant is not None else None
    fp = store_fingerprint(history.catalog, history.store)

    with history.catalog._get_connection() as conn:
        conn.execute("BEGIN")
        project = history.project
        proj_row = conn.execute("SELECT id FROM vh_projects WHERE project=?", (project,)).fetchone()
        if not proj_row:
            return _empty_status(project, branch, norm_variant, fp["state_version"])

        rev_count = conn.execute("SELECT count(*) FROM vh_revisions WHERE project=?", (project,)).fetchone()[0]
        if rev_count == 0:
            return _empty_status(project, branch, norm_variant, fp["state_version"], project_id=proj_row[0])

        selector = head
        if selector is None and branch:
            has_branch = conn.execute(
                "SELECT 1 FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
                (project, branch),
            ).fetchone()
            if has_branch:
                selector = branch

        project_id, head_rev, revisions, ctx_branch = revision_context(history, conn, selector)
        active_branch = _select_active_branch(conn, project, head_rev, branch, ctx_branch)

        branch_view: Optional[BranchView] = None
        if active_branch:
            branch_view = BranchView(conn, project, active_branch, revision=head_rev)

        baseline_rev: Optional[str] = None
        baseline_label: Optional[str] = None
        if against is not None:
            _, baseline_rev, _, _ = revision_context(history, conn, against)
            baseline_mode = "pair"
            baseline_label = against
        else:
            has_approvals = _branch_has_approvals(branch_view)
            baseline_rev = revisions[head_rev].get("map_parent")
            if has_approvals:
                baseline_mode = "approved"
                baseline_label = f"approved ({active_branch})"
            else:
                baseline_mode = "previous"
                baseline_label = baseline_rev or "initial"

        head_subjects = subjects_at(conn, project, head_rev)
        base_subjects = subjects_at(conn, project, baseline_rev) if baseline_rev else {}

        # Collect union of subjects at head and baseline, sorted deterministically by (key, id)
        union: Dict[str, Dict[str, Any]] = {}
        for sid, sdata in head_subjects.items():
            union[sid] = sdata
        for sid, sdata in base_subjects.items():
            if sid not in union:
                union[sid] = sdata

        ordered = sorted(union.values(), key=lambda s: (s["key"], s["id"]))
        head_lineage = ancestors(revisions, [head_rev])

        items: List[Dict[str, Any]] = []
        counts: Counter[str] = Counter()

        for subj in ordered:
            sid = subj["id"]
            head_subj = head_subjects.get(sid)
            base_subj = base_subjects.get(sid)
            is_retired_at_head = bool(head_subj and head_subj.get("retired"))
            was_active_in_base = bool(base_subj and not base_subj.get("retired"))

            # Determine if retired subject should be surfaced as "removed"
            if is_retired_at_head or head_subj is None:
                # Check whether this subject had an approved reference on the branch
                has_branch_ref = False
                ref_obs = None
                if branch_view is not None:
                    for (ref_sid, ref_vk) in list(branch_view.by_subject.keys()):
                        if ref_sid == sid and (vkey_filter is None or ref_vk == vkey_filter):
                            ref_info = branch_view.reference(ref_sid, ref_vk)
                            if ref_info["status"] == "approved" and ref_info["reference"]:
                                has_branch_ref = True
                                row = conn.execute(
                                    "SELECT data FROM vh_observations WHERE project=? AND id=?",
                                    (project, ref_info["reference"]["observation"]),
                                ).fetchone()
                                if row:
                                    ref_obs = json.loads(row[0])
                                break

                if baseline_mode == "pair":
                    if not was_active_in_base:
                        continue
                else:
                    # In default mode: show as removed if active in map_parent,
                    # OR had an approved reference on branch (when no map_parent),
                    # OR retired in head when head has no parent and had an observation.
                    if not was_active_in_base and not has_branch_ref:
                        if baseline_rev is not None:
                            continue
                        had_obs = next(effective_rows(conn, project, head_rev, sid, {head_rev: 0}, norm_variant, limit=1), None)
                        if not had_obs:
                            continue

                # Find the baseline observation for thumbnail/context if available
                if ref_obs is None and baseline_rev:
                    base_line = ancestors(revisions, [baseline_rev])
                    row = next(effective_rows(conn, project, baseline_rev, sid, base_line, norm_variant, limit=1), None)
                    if row:
                        ref_obs = json.loads(row[0])

                item_status = "removed"
                counts[item_status] += 1
                items.append(
                    {
                        "subject": sid,
                        "key": subj["key"],
                        "label": subj["label"],
                        "kind": subj["kind"],
                        "flow": subj.get("flow") or "",
                        "status": item_status,
                        "reason": "Subject was retired in this revision.",
                        "variant_key": ref_obs["variant_key"] if ref_obs else (vkey_filter or "{}"),
                        "approved": False,
                        "review_status": None,
                        "baseline_source": "approved" if has_branch_ref else baseline_mode,
                        "head": None,
                        "base": _compact_obs(project_id, baseline_rev, sid, ref_obs),
                        "metrics": {},
                        "address": permalink(project_id, head_rev, sid),
                        "compare_url": permalink(project_id, head_rev, sid),
                    }
                )
                continue

            # Active subject at head
            item = _classify_active_subject(
                history=history,
                conn=conn,
                project=project,
                project_id=project_id,
                subj=subj,
                head_rev=head_rev,
                revisions=revisions,
                head_lineage=head_lineage,
                baseline_mode=baseline_mode,
                baseline_rev=baseline_rev,
                against=against,
                active_branch=active_branch,
                branch_view=branch_view,
                norm_variant=norm_variant,
                vkey_filter=vkey_filter,
            )
            counts[item["status"]] += 1
            items.append(item)

        normalized_counts = {bucket: counts.get(bucket, 0) for bucket in STATUS_BUCKETS}
        groups = {bucket: [it for it in items if it["status"] == bucket] for bucket in STATUS_BUCKETS}
        actionable = (
            normalized_counts["modified"]
            + normalized_counts["added"]
            + normalized_counts["removed"]
            + normalized_counts["missing"]
            + normalized_counts["attention"]
        )

        return {
            "schema_version": 1,
            "project": project,
            "project_id": project_id,
            "revision": head_rev,
            "branch": active_branch,
            "baseline_mode": baseline_mode,
            "baseline": baseline_label,
            "baseline_revision": baseline_rev,
            "variant": norm_variant,
            "state_version": fp["state_version"],
            "counts": normalized_counts,
            "total": len(items),
            "checked": len(items),
            "clean": actionable == 0,
            "items": items,
            "groups": groups,
        }


def _empty_status(
    project: str,
    branch: Optional[str],
    norm_variant: Optional[Dict[str, Any]],
    state_version: str,
    *,
    project_id: Optional[str] = None,
) -> Dict[str, Any]:
    return {
        "schema_version": 1,
        "project": project,
        "project_id": project_id,
        "revision": None,
        "branch": branch,
        "baseline_mode": "none",
        "baseline": None,
        "baseline_revision": None,
        "variant": norm_variant,
        "state_version": state_version,
        "counts": {bucket: 0 for bucket in STATUS_BUCKETS},
        "total": 0,
        "checked": 0,
        "clean": True,
        "items": [],
        "groups": {bucket: [] for bucket in STATUS_BUCKETS},
    }


def _classify_active_subject(
    *,
    history: VisualHistory,
    conn,
    project: str,
    project_id: str,
    subj: Dict[str, Any],
    head_rev: str,
    revisions: Dict[str, Any],
    head_lineage: Dict[str, int],
    baseline_mode: str,
    baseline_rev: Optional[str],
    against: Optional[str],
    active_branch: Optional[str],
    branch_view: Optional[BranchView],
    norm_variant: Optional[Dict[str, Any]],
    vkey_filter: Optional[str],
) -> Dict[str, Any]:
    sid = subj["id"]

    # Choose comparison strategy
    used_mode = baseline_mode
    cmp_result: Optional[Dict[str, Any]] = None
    reason: Optional[str] = None

    try:
        if baseline_mode == "pair":
            cmp_result = compare_revisions(
                history,
                sid,
                head_rev,
                base=baseline_rev,
                mode="pair",
                variant=norm_variant,
                _conn=conn,
                _revisions=revisions,
            )
        elif baseline_mode == "approved" and active_branch and branch_view is not None:
            # First check if this subject has an approved/conflicting reference on the branch
            cmp_approved = compare_revisions(
                history,
                sid,
                head_rev,
                mode="approved",
                branch=active_branch,
                variant=norm_variant,
                _conn=conn,
                _revisions=revisions,
            )
            approved_ref = cmp_approved.get("approved_reference")
            if approved_ref and approved_ref.get("status") in ("approved", "conflict"):
                cmp_result = cmp_approved
                used_mode = "approved"
            else:
                # Fall back to previous ancestor comparison for unapproved subjects
                cmp_result = compare_revisions(
                    history,
                    sid,
                    head_rev,
                    mode="previous",
                    variant=norm_variant,
                    _conn=conn,
                    _revisions=revisions,
                )
                used_mode = "previous"
        else:
            cmp_result = compare_revisions(
                history,
                sid,
                head_rev,
                mode="previous",
                variant=norm_variant,
                _conn=conn,
                _revisions=revisions,
            )
            used_mode = "previous"
    except ValueError as exc:
        if str(exc).startswith("Select a variant"):
            return {
                "subject": sid,
                "key": subj["key"],
                "label": subj["label"],
                "kind": subj["kind"],
                "flow": subj.get("flow") or "",
                "status": "attention",
                "reason": str(exc),
                "variant_key": vkey_filter,
                "approved": False,
                "review_status": None,
                "baseline_source": used_mode,
                "head": None,
                "base": None,
                "metrics": {},
                "address": permalink(project_id, head_rev, sid),
                "compare_url": permalink(project_id, head_rev, sid),
            }
        raise

    raw_status = cmp_result["status"]
    reason = cmp_result.get("reason")
    after = (cmp_result.get("head") or {}).get("exact")
    before = (cmp_result.get("base") or {}).get("exact")
    vkey = cmp_result.get("variant_key") or (after["variant_key"] if after else (before["variant_key"] if before else vkey_filter))

    # Determine review status on active_branch if available
    approved_flag = False
    review_status: Optional[str] = None
    if branch_view is not None and after is not None and vkey is not None:
        ref = branch_view.reference(sid, vkey)
        rev_info = observation_review(branch_view, sid, after, ref)
        review_status = rev_info["status"]
        approved_flag = review_status == "approved"

    metrics: Dict[str, Any] = {}
    if raw_status == "unchanged":
        item_status = "unchanged"
    elif raw_status == "changed":
        item_status = "modified"
        if after and before and after.get("end_ms") is None and before.get("end_ms") is None:
            policy = pixel_policy(conn, project, head_rev, sid, after["variant_key"])
            pixels = compare_pixels(history, conn, head_rev, sid, before, after, regions=True)
            metrics = {
                "changed_pixels": pixels.get("changed_pixels"),
                "changed_ratio": pixels.get("changed_ratio"),
                "global_luminance_ssim": pixels.get("global_luminance_ssim"),
                "within_tolerance": pixels.get("within_tolerance"),
                "pixel_status": pixels.get("status"),
                "regions": (pixels.get("regions") or {}).get("items", [])[:5],
                "diff_url": (pixels.get("visuals") or {}).get("diff"),
            }
            if not policy and pixels.get("changed_pixels") == 0:
                item_status = "unchanged"
            elif policy and pixels.get("within_tolerance"):
                item_status = "within_tolerance"
                reason = "Within active pixel comparison policy."
            elif pixels.get("status") not in ("compared",):
                item_status = "attention"
                reason = pixels.get("reason") or reason
        elif after and after.get("end_ms") is not None:
            metrics = _clip_metrics(history, before, after)
    elif raw_status == "missing":
        if after is not None and before is None:
            item_status = "added"
            reason = None
            if after.get("end_ms") is not None:
                metrics = _clip_metrics(history, None, after)
        else:
            item_status = "missing"
            if after is None:
                reason = "No observation recorded at this revision."
    elif raw_status in ("conflict", "incompatible"):
        item_status = "attention"
    else:
        item_status = "attention"

    head_obs_id = after["id"] if after else None
    base_rev_for_obs = before["revision"] if before else baseline_rev
    address = permalink(project_id, head_rev, sid, head_obs_id)
    cmp_url = _compare_url(
        project_id,
        head_rev,
        sid,
        obs_id=head_obs_id,
        vkey=vkey,
        baseline_mode=used_mode,
        against=against,
        active_branch=active_branch,
    )

    return {
        "subject": sid,
        "key": subj["key"],
        "label": subj["label"],
        "kind": subj["kind"],
        "flow": subj.get("flow") or "",
        "status": item_status,
        "reason": reason,
        "variant_key": vkey,
        "approved": approved_flag,
        "review_status": review_status,
        "baseline_source": used_mode if before else None,
        "head": _compact_obs(project_id, head_rev, sid, after),
        "base": _compact_obs(project_id, base_rev_for_obs, sid, before),
        "metrics": metrics,
        "address": address,
        "compare_url": cmp_url,
    }


def _ensure_branch_at_head(history: VisualHistory, branch: str, head_rev: str) -> str:
    """Ensure a branch ref exists at head_rev so branch-scoped approvals persist cleanly."""
    target_branch = branch
    if target_branch == head_rev:
        target_branch = "local" if head_rev != "local" else "main"

    with history.catalog._get_connection() as conn:
        while True:
            row = conn.execute(
                "SELECT rev FROM vh_refs WHERE project=? AND name=? AND kind='branch'",
                (history.project, target_branch),
            ).fetchone()
            if row:
                if row["rev"] == head_rev:
                    return target_branch
                revisions = {
                    r[0]: json.loads(r[1])
                    for r in conn.execute("SELECT rev, data FROM vh_revisions WHERE project=?", (history.project,))
                }
                if row["rev"] not in ancestors(revisions, [head_rev]):
                    return target_branch
                break
            if not conn.execute("SELECT 1 FROM vh_refs WHERE project=? AND name=?",
                                (history.project, target_branch)).fetchone():
                break
            target_branch = f"branch-{target_branch}"

    history.apply(Submission(revision=head_rev, branch=target_branch), history.store.base_dir)
    return target_branch


def approve_subjects(
    history: VisualHistory,
    *,
    subjects: Optional[Sequence[str]] = None,
    approve_all: bool = False,
    head: Optional[str] = None,
    branch: Optional[str] = None,
    variant: Any = None,
    reviewer: Optional[str] = None,
    reason: str = "Approved via FrameDiff",
) -> Dict[str, Any]:
    """Approve added, modified, or within_tolerance visuals as the active branch baseline."""
    if not approve_all and not subjects:
        raise ValueError("Specify subject keys/IDs to approve, or pass --all")

    reviewer_name = (reviewer or os.environ.get("USER") or os.environ.get("USERNAME") or "local").strip() or "local"
    reason_text = (reason or "Approved via FrameDiff").strip() or "Approved via FrameDiff"

    current_status = compute_status(history, head=head, branch=branch, variant=variant)
    head_rev = current_status["revision"]
    if not head_rev:
        raise ValueError("No indexed visual history to approve.")

    target_branch = branch or current_status["branch"] or "local"

    if approve_all:
        targets = [
            item
            for item in current_status["items"]
            if item["status"] in ("added", "modified", "within_tolerance") and item.get("head")
        ]
    else:
        wanted = list(subjects or [])
        targets = []
        by_key = {item["key"]: item for item in current_status["items"]}
        by_id = {item["subject"]: item for item in current_status["items"]}
        for name in wanted:
            match = by_key.get(name) or by_id.get(name)
            if not match:
                raise ValueError(f"Unknown subject {name!r} at revision {head_rev}")
            if not match.get("head"):
                if (match.get("reason") or "").startswith("Select a variant"):
                    raise ValueError(match["reason"])
                raise ValueError(f"Subject {name!r} has no observation at revision {head_rev} to approve")
            targets.append(match)

    if targets:
        target_branch = _ensure_branch_at_head(history, target_branch, head_rev)
    approved_decisions: List[Dict[str, Any]] = []
    skipped: List[str] = []

    for item in targets:
        obs_id = item["head"]["id"]
        sid = item["subject"]
        vkey = item["head"]["variant_key"]
        with history.catalog._get_connection() as conn:
            conn.execute("BEGIN")
            view = BranchView(conn, history.project, target_branch)
            current_ref = view.reference(sid, vkey)

        if current_ref["status"] == "approved" and current_ref["reference"]["observation"] == obs_id:
            skipped.append(item["key"])
            continue

        action = "supersede" if current_ref["status"] in ("approved", "conflict") else "approve"
        change = ReviewChange(
            action=action,
            observation=obs_id,
            subject=sid,
            reviewer=reviewer_name,
            reason=reason_text,
            expected=current_ref["expected"],
        )
        decision_rec = record_review(history, target_branch, head_rev, change)
        approved_decisions.append(
            {
                "subject": sid,
                "key": item["key"],
                "observation": obs_id,
                "action": action,
                "decision_id": decision_rec["id"],
            }
        )

    refreshed = compute_status(history, head=head_rev, branch=target_branch, variant=variant)
    return {
        "revision": head_rev,
        "branch": target_branch,
        "reviewer": reviewer_name,
        "reason": reason_text,
        "approved": approved_decisions,
        "skipped": skipped,
        "status": refreshed,
    }


def retire_subject(
    history: VisualHistory,
    subject_key: str,
    *,
    head: Optional[str] = None,
    branch: Optional[str] = None,
    reason: str = "Removed",
) -> Dict[str, Any]:
    """Retire a subject at head revision so deleted visuals appear under Removed."""
    current_status = compute_status(history, head=head, branch=branch)
    head_rev = current_status["revision"]
    if not head_rev:
        raise ValueError("No indexed visual history to retire from.")

    with history.catalog._get_connection() as conn:
        subjects = subjects_at(conn, history.project, head_rev)
        target = lookup(subjects, subject_key)

    receipt = history.apply(
        Submission(
            revision=head_rev,
            subjects=[SubjectChange(op="retire", subject=target["id"])],
        ),
        history.store.base_dir,
    )
    refreshed = compute_status(history, head=head_rev, branch=branch or current_status["branch"])
    return {
        "revision": head_rev,
        "branch": refreshed["branch"],
        "retired": {"subject": target["id"], "key": target["key"], "reason": reason},
        "record": receipt["record"],
        "status": refreshed,
    }
