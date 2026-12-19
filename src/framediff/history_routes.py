"""Loopback Inspector routes for visual history and review."""

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response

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


def history_router(store, catalog, default_project):
    router = APIRouter(prefix="/api/v1/history")
    # Recover published records before offering the project selector.
    VisualHistory(store, catalog, default_project)

    def service(project):
        return VisualHistory(store, catalog, project or default_project)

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

    @router.get("/artifacts/{artifact_id}")
    def get_query_artifact(artifact_id: str, project: str | None = None):
        try:
            path, meta = query_artifact(service(project), artifact_id)
            return Response(path.read_bytes(), media_type=meta["mime"])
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
            return service(project).apply(Submission(revision=rev, subjects=[change]), store.base_dir)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.post("/assignment")
    def correct_assignment(change: AssignmentCorrection, project: str, rev: str):
        try:
            return service(project).apply(Submission(revision=rev, corrections=[change]), store.base_dir)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

    @router.get("/compare")
    def compare(subject: str, head: str, project: str | None = None, base: str | None = None,
                mode: str = "pair", variant: str | None = None, branch: str | None = None,
                crop: bool = False, head_observation: str | None = None, base_observation: str | None = None, regions: bool = False):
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
            return service(project).apply(Submission(revision=rev, policies=[policy]), store.base_dir)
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
            return review(service(project), branch, rev, change)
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
            history = service(project)
            rev = history.observation(change.observation)["revision"]
            return history.apply(Submission(revision=rev, annotation=change, submission="annotation:" + request_id),
                                 store.base_dir)["annotation"]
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
