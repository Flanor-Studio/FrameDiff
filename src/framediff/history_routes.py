"""Loopback Inspector routes for visual history and review."""

import os
from pathlib import Path
from typing import Callable, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from .history import VisualHistory
from .history_annotations import AnnotationChange, annotations
from .history_models import AssignmentCorrection, SubjectChange, Submission
from .history_motion import compare_motion
from .history_pixel_models import PixelPolicy
from .history_pixels import compare_with_pixels, pixel_artifact
from .history_query import catalog_options, resolve
from .history_reader import DEFAULT_ITEMS, HistoryClient, HistoryQueryError
from .history_previews import MAX_BYTES, _make_artifact, artifact as query_artifact
from .history_review import ReviewChange, ReviewConflict, approved, decision, review, review_queue
from .service import generate_operation_id
from .status import approve_subjects, compute_status, retire_subject
from .store import load_project_config


class StatusApproveRequest(BaseModel):
    variant: dict | str | None = None
    subjects: Optional[list[str]] = None
    all: bool = False
    head: Optional[str] = None
    branch: Optional[str] = None
    reviewer: Optional[str] = None
    reason: str = "Approved via FrameDiff"
    project: Optional[str] = None


class StatusRetireRequest(BaseModel):
    subject: str
    head: Optional[str] = None
    branch: Optional[str] = None
    reason: str = "Removed"
    project: Optional[str] = None


class SnapshotRequest(BaseModel):
    path: Optional[str] = None
    web: bool = False
    url: Optional[str] = None
    rev: Optional[str] = None
    branch: Optional[str] = None
    retire_missing: bool = False


def history_router(store, catalog, default_project, *, on_change: Optional[Callable[[], None]] = None):
    router = APIRouter(prefix="/api/v1/history")
    # Recover published records before offering the project selector.
    VisualHistory(store, catalog, default_project)

    def _notify():
        if on_change is not None:
            on_change()

    def service(project, *, recover=False):
        return VisualHistory(store, catalog, project or default_project, recover=recover)

    def query(project, method, *args, **kwargs):
        try:
            reader = HistoryClient.from_history(service(project))
            return getattr(reader, method)(*args, **kwargs)
        except HistoryQueryError as exc:
            status = 404 if exc.code.endswith("_not_found") else 409 if exc.code == "stale_cursor" else 400
            raise HTTPException(status, {"code": exc.code, "message": str(exc)}) from exc

    @router.get("/query/map")
    def query_map(project: str | None = None, rev: str | None = None, flow: str | None = None,
                  variant: str | None = None, limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "map", rev=rev, flow=flow, variant=variant, limit=limit, cursor=cursor)

    @router.get("/query/find")
    def find(text: str, project: str | None = None):
        reader = HistoryClient.from_history(service(project))
        try:
            return reader.find(text, limit=10)["items"]
        except HistoryQueryError as exc:
            if exc.code in ("project_not_found", "invalid_query"):
                return []
            raise HTTPException(400, str(exc)) from exc

    @router.get("/query/search")
    def query_search(text: str, project: str | None = None, rev: str | None = None, flow: str | None = None,
                     limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "search", text, rev=rev, flow=flow, limit=limit, cursor=cursor)

    @router.get("/query/neighbors")
    def query_neighbors(subject: str, project: str | None = None, rev: str | None = None,
                        limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "neighbors", subject, rev=rev, limit=limit, cursor=cursor)

    @router.get("/query/timeline")
    def query_timeline(subject: str, project: str | None = None, rev: str | None = None, variant: str | None = None,
                       event: str | None = None, limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "history", subject, rev=rev, variant=variant, event=event, limit=limit, cursor=cursor)

    @router.get("/query/changes")
    def query_changes(head: str, base: str, project: str | None = None, flow: str | None = None,
                      variant: str | None = None, limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "changes", head=head, base=base, flow=flow, variant=variant, limit=limit, cursor=cursor)

    @router.get("/query/diff")
    def query_diff(head: str | None = None, project: str | None = None, variant: str | None = None,
                   limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "diff", head=head, variant=variant, limit=limit, cursor=cursor)

    @router.get("/query/evidence")
    def query_evidence(subject: str, project: str | None = None, rev: str | None = None, variant: str | None = None,
                       branch: str | None = None, against: str | None = None, format: str = "metadata",
                       observation: str | None = None, event: str | None = None, frame: int | None = None,
                       offset_ms: float = 0, max_bytes: int = MAX_BYTES, max_size: int = 720, items: int = 6):
        return query(project, "evidence", subject, rev=rev, variant=variant, branch=branch, against=against,
                     format=format, observation=observation, event=event, frame=frame, offset_ms=offset_ms,
                     max_bytes=max_bytes, max_size=max_size, items=items)

    @router.get("/query/review-items")
    def query_review_items(branch: str, project: str | None = None, rev: str | None = None,
                           variant: str | None = None, text: str | None = None,
                           record: str | None = None, observation: str | None = None,
                           limit: int = DEFAULT_ITEMS, cursor: str | None = None):
        return query(project, "review_items", branch=branch, rev=rev, variant=variant, text=text,
                     record=record, observation=observation, limit=limit, cursor=cursor)

    @router.head("/artifacts/{artifact_id}", include_in_schema=False)
    @router.get("/artifacts/{artifact_id}")
    def get_query_artifact(artifact_id: str, project: str | None = None):
        try:
            path, meta = query_artifact(service(project), artifact_id)
            return FileResponse(path, media_type=meta["mime"])
        except (HistoryQueryError, OSError) as exc:
            raise HTTPException(404, {"code": "artifact_not_found", "message": str(exc)}) from exc

    @router.get("/projects")
    def projects():
        service(default_project)
        return catalog_options(catalog)

    @router.get("/map")
    def visual_map(project: str | None = None, rev: str | None = None, variant: str | None = None,
                   subject: str | None = None, branch: str | None = None):
        try:
            return resolve(service(project), rev, variant, subject, branch)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/inbox")
    def inbox(project: str | None = None):
        history = service(project)
        with catalog._get_connection() as conn:
            rows = conn.execute("""SELECT capture_id, scenario, created_at FROM captures c
                WHERE c.project_id=? AND NOT EXISTS (
                    SELECT 1 FROM vh_observations o WHERE o.project=c.project_id AND o.capture=c.capture_id
                ) ORDER BY created_at DESC""", (history.project,))
            return [dict(row) for row in rows]

    @router.post("/subject")
    def edit(change: SubjectChange, project: str, rev: str):
        try:
            res = service(project, recover=True).apply(Submission(revision=rev, subjects=[change]), store.base_dir)
            _notify()
            return res
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/assignment")
    def correct_assignment(change: AssignmentCorrection, project: str, rev: str):
        try:
            res = service(project, recover=True).apply(Submission(revision=rev, corrections=[change]), store.base_dir)
            _notify()
            return res
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/compare")
    def compare(subject: str, head: str, project: str | None = None, base: str | None = None,
                mode: str = "pair", variant: str | None = None, branch: str | None = None,
                crop: bool | None = None, head_observation: str | None = None, base_observation: str | None = None, regions: bool = False):
        try:
            return compare_with_pixels(service(project), subject, head, base=base, mode=mode,
                                       variant=variant, branch=branch, crop=crop, head_observation=head_observation,
                                       base_observation=base_observation, regions=regions)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/motion")
    def motion(before: str, after: str, project: str | None = None, event: str | None = None,
               occurrence: int = 0, before_anchor_ms: float | None = None, after_anchor_ms: float | None = None,
               manual_label: str | None = None, max_gap_ms: float | None = None, trajectory: bool = False):
        try:
            return compare_motion(service(project), before, after, event=event, occurrence=occurrence,
                                  before_anchor_ms=before_anchor_ms, after_anchor_ms=after_anchor_ms,
                                  manual_label=manual_label, max_gap_ms=max_gap_ms, trajectory=trajectory)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/policy")
    def save_policy(policy: PixelPolicy, project: str, rev: str):
        try:
            res = service(project, recover=True).apply(Submission(revision=rev, policies=[policy]), store.base_dir)
            _notify()
            return res
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/pixels/{artifact}")
    def comparison_image(artifact: str, project: str | None = None):
        try:
            path = pixel_artifact(service(project), artifact)
            if not path.is_file():
                raise ValueError("Comparison image is unavailable")
            return FileResponse(path, media_type="image/png")
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @router.get("/approved")
    def approved_reference(branch: str, subject: str, variant: str, project: str | None = None,
                           rev: str | None = None):
        try:
            return approved(service(project), branch, subject, variant, rev)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/review-queue")
    def queue(branch: str, project: str | None = None, rev: str | None = None):
        try:
            return review_queue(service(project), branch, rev)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/review")
    def submit_review(change: ReviewChange, branch: str, rev: str, project: str | None = None):
        try:
            res = review(service(project, recover=True), branch, rev, change)
            _notify()
            return res
        except ReviewConflict as exc:
            raise HTTPException(409, exc.detail) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/decisions/{decision_id}")
    def review_decision(decision_id: str, project: str | None = None):
        try:
            return decision(service(project), decision_id)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @router.get("/observations/{observation_id}")
    def observation(observation_id: str, project: str | None = None):
        try:
            return service(project).observation(observation_id)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @router.get("/annotations")
    def notes(observation: str, project: str | None = None):
        try:
            return annotations(service(project), observation)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    @router.post("/annotations")
    def add_note(change: AnnotationChange, request_id: str, project: str | None = None):
        if not 1 <= len(request_id) <= 120:
            raise HTTPException(400, "Invalid annotation request ID")
        try:
            history = service(project, recover=True)
            rev = history.observation(change.observation)["revision"]
            res = history.apply(Submission(revision=rev, annotation=change, submission="annotation:" + request_id),
                                store.base_dir)["annotation"]
            _notify()
            return res
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/observations/{observation_id}/thumbnail")
    def thumbnail(observation_id: str, project: str | None = None):
        try:
            history = service(project)
            obs = history.observation(observation_id)
            item = _make_artifact(history, history.project, obs, "preview", None, 0, 240, 1, MAX_BYTES)
            path, meta = query_artifact(history, item["id"])
            return Response(path.read_bytes(), media_type=meta["mime"],
                            headers={"Cache-Control": "private, max-age=3600"})
        except (ValueError, OSError) as exc:
            raise HTTPException(404, str(exc)) from exc

    @router.head("/observations/{observation_id}/media", include_in_schema=False)
    @router.get("/observations/{observation_id}/media")
    def media(observation_id: str, project: str | None = None, frame: int | None = None, crop: bool = False):
        try:
            history = service(project)
            obs = history.observation(observation_id)
            if frame is not None:
                path, mime = history.media.frame(obs, frame, crop)
            else:
                path, mime = history.media.verified_path(obs["media"]["sha256"]), obs["media"]["mime"]
            if not path.is_file():
                raise ValueError("Original media is unavailable")
            return FileResponse(path, media_type=mime)
        except ValueError as exc:
            raise HTTPException(404, str(exc)) from exc

    return router


def status_router(
    root: Path,
    store,
    catalog,
    default_project: str,
    *,
    queue_job,
    on_change: Optional[Callable[[], None]] = None,
):
    """Unified Git-like status, approval, retirement, and snapshot API routes."""
    router = APIRouter(prefix="/api/v1")

    def service(project: Optional[str], *, recover=False):
        return VisualHistory(store, catalog, project or default_project, recover=recover)

    def _notify():
        if on_change is not None:
            on_change()

    @router.get("/status")
    def get_status(
        project: Optional[str] = None,
        head: Optional[str] = None,
        against: Optional[str] = None,
        variant: Optional[str] = None,
        branch: Optional[str] = None,
    ):
        try:
            return compute_status(
                service(project),
                head=head,
                against=against,
                variant=variant,
                branch=branch,
            )
        except HistoryQueryError as exc:
            code = 404 if exc.code.endswith("_not_found") else 400
            raise HTTPException(code, {"code": exc.code, "message": str(exc)}) from exc
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/status/approve")
    def post_status_approve(req: StatusApproveRequest):
        try:
            res = approve_subjects(
                service(req.project, recover=True),
                subjects=req.subjects,
                approve_all=req.all,
                variant=req.variant,
                head=req.head,
                branch=req.branch,
                reviewer=req.reviewer,
                reason=req.reason,
            )
            _notify()
            return {"ok": True, **res}
        except ReviewConflict as exc:
            raise HTTPException(409, exc.detail) from exc
        except (HistoryQueryError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/status/retire")
    def post_status_retire(req: StatusRetireRequest):
        try:
            res = retire_subject(
                service(req.project, recover=True),
                req.subject,
                head=req.head,
                branch=req.branch,
                reason=req.reason,
            )
            _notify()
            return {"ok": True, **res}
        except (HistoryQueryError, ValueError) as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/snapshot", status_code=202)
    def post_snapshot(req: SnapshotRequest):
        cfg = load_project_config(root)
        use_web = bool(req.web or (req.path is None and cfg.capture and cfg.capture.mode == "web"))
        if not use_web and req.path is None and not (cfg.capture and cfg.capture.source_dir):
            raise HTTPException(
                400,
                "No capture source configured in framediff.json. Configure capture.source_dir or web steps first.",
            )
        snapshot_target: Optional[Path] = None
        if use_web:
            from .web_capture import validate_web_capture_config
            try:
                validate_web_capture_config(cfg.capture, base_url_override=req.url)
            except ValueError as exc:
                raise HTTPException(400, str(exc)) from exc
        else:
            project_root = Path(root).resolve()
            source = req.path if req.path is not None else cfg.capture.source_dir
            snapshot_target = (project_root / source).resolve()
            if not snapshot_target.is_relative_to(project_root):
                raise HTTPException(403, "Snapshot path must stay inside the project root")

        def _run_snapshot():
            from .snapshot import snapshot_path
            from .web_capture import capture_web

            op_id = generate_operation_id("snapshot")
            catalog.record_operation_start(
                op_id,
                "snapshot",
                caller="ui",
                owner_pid=os.getpid(),
                project_id=cfg.project_id,
                inputs=req.model_dump(exclude_none=True),
            )
            try:
                if use_web:
                    result = capture_web(
                        root,
                        cfg,
                        store,
                        catalog,
                        base_url=req.url,
                        rev=req.rev,
                        branch=req.branch,
                        retire_missing=req.retire_missing,
                    )
                else:
                    result = snapshot_path(
                        root,
                        cfg,
                        store,
                        catalog,
                        path=snapshot_target,
                        rev=req.rev,
                        branch=req.branch,
                        retire_missing=req.retire_missing,
                    )
                catalog.record_operation_end(
                    op_id,
                    outputs={
                        "revision": result.get("revision"),
                        "captured": len(result.get("captured") or []),
                        "retired": len(result.get("retired") or []),
                    },
                )
                _notify()
                return result
            except Exception as exc:
                catalog.record_operation_end(op_id, status="failed", error=str(exc))
                raise

        return queue_job("snapshot", req, _run_snapshot)

    return router
