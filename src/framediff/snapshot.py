"""Zero-friction folder and file visual snapshot engine."""

from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import time
from typing import Any, Dict, List, Optional, Sequence
from uuid import uuid4

from .history import VisualHistory, ancestors, subjects_at
from .history_models import Mark, SubjectChange, Submission
from .media import probe_media
from .status import compute_status
from .store import LEGACY_CONFIG_FILENAMES, PRIMARY_CONFIG_FILENAME, migrate_legacy_config

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
VIDEO_EXTENSIONS = {".mp4", ".webm"}
SUPPORTED_EXTENSIONS = IMAGE_EXTENSIONS | VIDEO_EXTENSIONS

_EFFECT_TOKENS = {"effect", "effects", "glow", "vfx", "anim", "animation"}
_STATE_TOKENS = {"hover", "focus", "active", "pressed", "disabled", "state", "states", "button", "buttons"}
_TRANSITION_TOKENS = {"transition", "transitions", "route", "routes"}
_OVERLAY_TOKENS = {"overlay", "overlays", "modal", "modals", "dialog", "tooltip", "hud"}


def _humanize_stem(stem: str) -> str:
    cleaned = re.sub(r"[-_.\s]+", " ", stem).strip()
    if not cleaned:
        return stem
    return cleaned[0].upper() + cleaned[1:]


def infer_subject_meta(rel_path: Path) -> Dict[str, Any]:
    """Deterministically infer subject key, kind, flow, and label from a relative file path."""
    rel = Path(rel_path)
    no_ext = rel.with_suffix("")
    key = no_ext.as_posix().lstrip("./")
    if not key:
        key = rel.stem or "visual"

    parts = [p for p in no_ext.parts if p not in (".", "..", "")]
    flow = parts[0] if len(parts) > 1 else "General"
    label = _humanize_stem(rel.stem)

    tokens: set[str] = set()
    for part in parts:
        tokens.add(part.lower())
        for tok in re.split(r"[^a-zA-Z0-9]+", part.lower()):
            if tok:
                tokens.add(tok)

    if tokens & _EFFECT_TOKENS:
        kind = "effect"
    elif tokens & _STATE_TOKENS:
        kind = "state"
    elif tokens & _TRANSITION_TOKENS:
        kind = "transition"
    elif tokens & _OVERLAY_TOKENS:
        kind = "overlay"
    else:
        kind = "screen"

    return {
        "key": key,
        "kind": kind,
        "flow": flow,
        "label": label,
    }


def resolve_working_revision(
    root: Path,
    store,
    catalog,
    project_id: str,
    *,
    explicit_rev: Optional[str] = None,
    explicit_branch: Optional[str] = None,
) -> Dict[str, Any]:
    """Resolve a Git-aware or local working revision that chains cleanly onto the branch head."""
    from .history_cli import git, git_build

    root = Path(root).resolve()

    with catalog._get_connection() as conn:
        revisions = {
            r[0]: json.loads(r[1])
            for r in conn.execute("SELECT rev, data FROM vh_revisions WHERE project=?", (project_id,))
        }
        branch_refs = {
            r[0]: r[1]
            for r in conn.execute(
                "SELECT name, rev FROM vh_refs WHERE project=? AND kind='branch'", (project_id,)
            )
        }

    if explicit_rev:
        branch = explicit_branch
        if explicit_rev in revisions:
            existing = revisions[explicit_rev]
            return {
                "revision": explicit_rev,
                "parents": None,
                "map_parent": None,
                "branch": branch,
                "build": None,
                "git_checkout": None,
                "use_git_ancestors": False,
                "parent_rev": explicit_rev,
            }
        prev_head = branch_refs.get(branch) if branch else (next(reversed(revisions), None) if revisions else None)
        parents = [prev_head] if prev_head else []
        return {
            "revision": explicit_rev,
            "parents": parents,
            "map_parent": prev_head,
            "branch": branch,
            "build": None,
            "git_checkout": None,
            "use_git_ancestors": False,
            "parent_rev": prev_head,
        }

    has_git = False
    try:
        git(root, "rev-parse", "--verify", "HEAD")
        has_git = True
    except (FileNotFoundError, subprocess.CalledProcessError):
        has_git = False

    if not has_git:
        branch = explicit_branch or "local"
        prev_head = branch_refs.get(branch)
        rev = f"snap_{time.time_ns()}_{uuid4().hex[:8]}"
        parents = [prev_head] if prev_head else []
        return {
            "revision": rev,
            "parents": parents,
            "map_parent": prev_head,
            "branch": branch,
            "build": None,
            "git_checkout": None,
            "use_git_ancestors": False,
            "parent_rev": prev_head,
        }

    build, git_branch = git_build(root, store.base_dir)
    branch = explicit_branch or git_branch or "local"
    commit = build["commit"]
    dirty = build["dirty_digest"]
    candidate = f"{commit}-dirty-{dirty}" if dirty else commit
    prev_head = branch_refs.get(branch)

    if candidate in revisions:
        # Re-snapshotting on the same commit / working tree state: chain a new child snapshot
        parent_rev = prev_head or candidate
        rev = f"snap_{time.time_ns()}_{uuid4().hex[:8]}"
        return {
            "revision": rev,
            "parents": [parent_rev],
            "map_parent": parent_rev,
            "branch": branch,
            "build": build,
            "git_checkout": root,
            "use_git_ancestors": False,
            "parent_rev": parent_rev,
        }

    # Check whether prev_head is already a snapshot/dirty child of the exact same Git commit.
    # If so, chain onto prev_head so subject definitions and linear history stay intact.
    if prev_head and prev_head in revisions:
        prev_build = (revisions[prev_head].get("build") or {})
        if prev_build.get("commit") == commit and prev_head != commit:
            return {
                "revision": candidate,
                "parents": [prev_head],
                "map_parent": prev_head,
                "branch": branch,
                "build": build,
                "git_checkout": root,
                "use_git_ancestors": False,
                "parent_rev": prev_head,
            }

    parents = [commit] if dirty else list(build["parents"])
    map_parent = parents[0] if parents else None

    # If none of the Git parents are indexed yet, link to prev_head if it is on the same branch
    # and we don't have Git commits in common; otherwise let git_ancestors bridge indexed commits.
    use_git_ancestors = True
    if not any(p in revisions for p in parents) and prev_head and prev_head in revisions:
        # Check if prev_head is an indexed Git commit (git_ancestors will bridge it)
        prev_is_git_commit = bool(
            (revisions[prev_head].get("build") or {}).get("commit") == prev_head
            and not (revisions[prev_head].get("build") or {}).get("dirty_digest")
        )
        if not prev_is_git_commit:
            parents = [prev_head]
            map_parent = prev_head
            use_git_ancestors = False

    parent_rev = map_parent if (map_parent and map_parent in revisions) else prev_head
    return {
        "revision": candidate,
        "parents": parents,
        "map_parent": map_parent if len(parents) > 1 else None,
        "branch": branch,
        "build": build,
        "git_checkout": root,
        "use_git_ancestors": use_git_ancestors,
        "parent_rev": parent_rev,
    }


def _discover_media_files(target: Path) -> List[tuple[Path, Path]]:
    """Return sorted list of (absolute_path, relative_path_for_key) pairs."""
    target = target.resolve()
    if target.is_file():
        if target.suffix.lower() not in SUPPORTED_EXTENSIONS:
            raise ValueError(
                f"Unsupported file format '{target.suffix}'. Supported: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
            )
        return [(target, Path(target.name))]

    if not target.is_dir():
        raise ValueError(f"Snapshot path does not exist: {target}")

    found: List[tuple[Path, Path]] = []
    for directory, dirs, names in os.walk(target):
        dirs[:] = [name for name in dirs if not name.startswith(".") and name != "node_modules"]
        for name in names:
            if name.startswith(".") or Path(name).suffix.lower() not in SUPPORTED_EXTENSIONS:
                continue
            path = Path(directory) / name
            if not path.is_symlink() and path.is_file():
                found.append((path, path.relative_to(target)))
    return sorted(found)



def publish_snapshot_items(
    root: Path,
    config,
    store,
    catalog,
    items: Sequence[Dict[str, Any]],
    *,
    rev: Optional[str] = None,
    branch: Optional[str] = None,
    retire_missing: bool = False,
    method: str = "snapshot",
    include_status: bool = True,
) -> Dict[str, Any]:
    """Publish a batch of prepared visual items into a single atomic VisualHistory revision."""
    if not items and not retire_missing:
        raise ValueError("No supported visual files found to snapshot.")

    history = VisualHistory(store, catalog, config.project_id)
    rev_info = resolve_working_revision(
        root,
        store,
        catalog,
        config.project_id,
        explicit_rev=rev,
        explicit_branch=branch,
    )

    parent_subjects: Dict[str, Dict[str, Any]] = {}
    if rev_info["parent_rev"]:
        with catalog._get_connection() as conn:
            parent_subjects = subjects_at(conn, config.project_id, rev_info["parent_rev"])

    by_key = {s["key"]: s for s in parent_subjects.values()}
    subject_changes: List[SubjectChange] = []
    marks: List[Mark] = []
    captured_summary: List[Dict[str, Any]] = []
    seen_keys: set[str] = set()

    for item in items:
        key = item["key"]
        if key in seen_keys:
            continue
        seen_keys.add(key)

        existing = by_key.get(key)
        if existing is None:
            subject_changes.append(
                SubjectChange(
                    op="create",
                    key=key,
                    kind=item["kind"],
                    label=item.get("label") or key,
                    flow=item.get("flow") or "",
                )
            )
            subject_ref = key
        else:
            if existing.get("retired"):
                # Cannot re-observe a retired subject directly; skip or create unique alias?
                # Raise a clear actionable error rather than corrupting identity.
                raise ValueError(f"Subject '{key}' was retired in an earlier revision.")
            subject_ref = existing["id"]

        file_path = item.get("file_path")
        capture_id = item.get("capture_id")
        is_video = bool(item.get("is_video"))
        variant = dict(item.get("variant") or {})
        provenance = item.get("provenance")

        if capture_id:
            duration_ms = item.get("duration_ms")
            marks.append(
                Mark(
                    subject=subject_ref,
                    capture=capture_id,
                    at_ms=0.0,
                    end_ms=float(duration_ms) if duration_ms else None,
                    variant=variant,
                    event=item.get("event"),
                    occurrence=item.get("occurrence"),
                    method=method,
                    provenance=provenance,
                )
            )
        elif is_video:
            duration_ms = item.get("duration_ms")
            if duration_ms is None:
                probe = probe_media(Path(file_path))
                duration_ms = probe.get("duration_ms")
            if not duration_ms or duration_ms <= 0:
                raise ValueError(f"Could not read video duration for {file_path}")
            marks.append(
                Mark(
                    subject=subject_ref,
                    file=str(Path(file_path).resolve()),
                    at_ms=0.0,
                    end_ms=float(duration_ms),
                    variant=variant,
                    event=item.get("event"),
                    occurrence=item.get("occurrence"),
                    method=method,
                    provenance=provenance,
                )
            )
        else:
            marks.append(
                Mark(
                    subject=subject_ref,
                    file=str(Path(file_path).resolve()),
                    variant=variant,
                    method=method,
                    provenance=provenance,
                )
            )

        captured_summary.append(
            {
                "key": key,
                "kind": existing["kind"] if existing else item["kind"],
                "label": existing["label"] if existing else (item.get("label") or key),
                "flow": existing.get("flow", "") if existing else (item.get("flow") or ""),
                "is_clip": is_video or bool(capture_id),
                "file": str(file_path) if file_path else None,
            }
        )

    retired_summary: List[Dict[str, Any]] = []
    if retire_missing and parent_subjects:
        for subj in sorted(parent_subjects.values(), key=lambda s: (s["key"], s["id"])):
            if not subj.get("retired") and subj["key"] not in seen_keys:
                subject_changes.append(SubjectChange(op="retire", subject=subj["id"]))
                retired_summary.append({"subject": subj["id"], "key": subj["key"]})

    sub_kwargs: Dict[str, Any] = {
        "revision": rev_info["revision"],
        "subjects": subject_changes,
        "observations": marks,
    }
    if rev_info["parents"] is not None:
        sub_kwargs["parents"] = rev_info["parents"]
    if rev_info["map_parent"] is not None:
        sub_kwargs["map_parent"] = rev_info["map_parent"]
    if rev_info["branch"] is not None:
        sub_kwargs["branch"] = rev_info["branch"]
    if rev_info["build"] is not None:
        sub_kwargs["build"] = rev_info["build"]

    submission = Submission(**sub_kwargs)

    ancestors_fn = None
    if rev_info["use_git_ancestors"] and rev_info["git_checkout"] and rev_info["build"]:
        from .history_cli import git_ancestors

        checkout = rev_info["git_checkout"]
        build = rev_info["build"]

        def ancestors_fn(indexed):
            return git_ancestors(checkout, build, submission, indexed)

    media_paths = [Path(mark.file).parent for mark in marks if mark.file]
    base = Path(os.path.commonpath(media_paths)) if media_paths else root
    receipt = history.apply(submission, base, git_ancestors=ancestors_fn)
    status_data = compute_status(history, head=rev_info["revision"], branch=rev_info["branch"]) if include_status else None
    return {
        "revision": rev_info["revision"],
        "branch": rev_info["branch"],
        "record": receipt["record"],
        "captured": captured_summary,
        "retired": retired_summary,
        "status": status_data,
    }


def snapshot_path(
    root: Path,
    config,
    store,
    catalog,
    path: Optional[Path] = None,
    *,
    rev: Optional[str] = None,
    branch: Optional[str] = None,
    retire_missing: bool = False,
) -> Dict[str, Any]:
    """Snapshot a single visual file or recursive folder of PNG/JPG/WebP/MP4/WebM files."""
    resolved_root = Path(root).resolve()

    # Safe legacy config migration on snapshot as well
    if not (resolved_root / PRIMARY_CONFIG_FILENAME).is_file() and any(
        (resolved_root / name).is_file() for name in LEGACY_CONFIG_FILENAMES
    ):
        migrate_legacy_config(resolved_root)

    if path is not None:
        target = Path(path)
        if not target.is_absolute():
            # Prefer cwd-relative if it exists, else project-root-relative
            cwd_candidate = (Path.cwd() / target).resolve()
            root_candidate = (resolved_root / target).resolve()
            target = cwd_candidate if cwd_candidate.exists() else root_candidate
    else:
        source_dir = config.capture.source_dir if config.capture and config.capture.source_dir else "visual-captures"
        target = (resolved_root / source_dir).resolve()
        if not target.exists():
            raise ValueError(
                f"Capture directory '{source_dir}' does not exist under {resolved_root}. "
                f"Pass a folder/file path (`framediff snapshot PATH`) or add files to `{source_dir}/`."
            )

    media_files = _discover_media_files(target)
    if not media_files and not retire_missing:
        raise ValueError(
            f"No supported visual files ({', '.join(sorted(SUPPORTED_EXTENSIONS))}) found in {target}"
        )

    items: List[Dict[str, Any]] = []
    for abs_path, rel_path in media_files:
        meta = infer_subject_meta(rel_path)
        is_video = abs_path.suffix.lower() in VIDEO_EXTENSIONS
        items.append(
            {
                **meta,
                "file_path": abs_path,
                "is_video": is_video,
                "provenance": {"provider": "snapshot", "source": rel_path.as_posix()},
            }
        )

    return publish_snapshot_items(
        resolved_root,
        config,
        store,
        catalog,
        items,
        rev=rev,
        branch=branch,
        retire_missing=retire_missing,
        method="snapshot",
    )
