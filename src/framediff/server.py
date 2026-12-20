"""FastAPI application for local FrameDiff Inspector.

Provides REST API, secure byte-range media serving, background derivations,
operation logging, and reviews persistence.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from threading import BoundedSemaphore, Lock
import json
import logging
import mimetypes
import os
from pathlib import Path
import re
import secrets
import time
from typing import Any, Dict, List, Literal, Optional, Tuple
import uuid

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from framediff import __version__
from framediff.catalog import Catalog
from framediff.contracts import ProjectConfig, SelectionError
from framediff.service import (
    compare_captures_service,
    crop_service,
    extract_audio_service,
    extract_clip_service,
    extract_frame_service,
    generate_operation_id,
    generate_review_id,
    get_capture_service,
    inspect_service,
    list_captures_service,
    overview_service,
    sync_captures_from_disk,
)
from framediff.store import ArtifactStore, find_config_file, find_project_root, load_project_config
from framediff.status import store_fingerprint

logger = logging.getLogger("framediff.server")

# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------

class FrameRequest(BaseModel):
    capture_id: str
    at_ms: float
    run_async: bool = False


class CropRequest(BaseModel):
    frame_ref: str
    rect: Tuple[int, int, int, int] = Field(description="[x, y, width, height]")
    run_async: bool = False


class ClipRequest(BaseModel):
    capture_id: str
    from_ms: int
    to_ms: int
    run_async: bool = False


class AudioRequest(BaseModel):
    capture_id: str
    from_ms: int
    to_ms: int
    run_async: bool = False


class CompareRequest(BaseModel):
    before_capture_id: str
    after_capture_id: str
    event_name: Optional[str] = None
    event_occurrence: int = 0
    at_ms: Optional[int] = None
    before_occurrence: Optional[int] = None
    after_occurrence: Optional[int] = None
    before_ms: Optional[int] = None
    after_ms: Optional[int] = None
    sim_tick: Optional[int] = None
    generate_clip: bool = True
    generate_diff: bool = True
    run_async: bool = False


class ReviewCreateRequest(BaseModel):
    review_id: Optional[str] = None
    target_type: str = Field(description="capture, artifact, or comparison")
    target_id: str
    reviewer: str
    decision: str = Field(description="accepted, needs_work, or inconclusive")
    observations: Optional[str] = None
    hypotheses: Optional[str] = None
    limitations: Optional[str] = None


# ---------------------------------------------------------------------------
# Background Job State
# ---------------------------------------------------------------------------

class ReplayCaptureRequest(BaseModel):
    view: str


class JobState:
    def __init__(self, job_id: str, name: str, inputs: Dict[str, Any]):
        self.job_id = job_id
        self.name = name
        self.inputs = inputs
        self.status = "queued"
        self.stage = "queued"
        self.error: Optional[str] = None
        self.error_details: Optional[Dict[str, Any]] = None
        self.result: Optional[Dict[str, Any]] = None
        self.created_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        self.finished_at: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "job_id": self.job_id,
            "name": self.name,
            "inputs": self.inputs,
            "status": self.status,
            "stage": self.stage,
            "error": self.error,
            "error_details": self.error_details,
            "result": self.result,
            "created_at": self.created_at,
            "finished_at": self.finished_at,
        }


def create_app(project_dir: Optional[Path] = None) -> FastAPI:
    """Create and configure the local FastAPI Inspector application."""
    root = find_project_root(project_dir)
    config = load_project_config(root)

    art_dir_path = Path(config.artifact_dir)
    if not art_dir_path.is_absolute():
        art_dir_path = (root / art_dir_path).resolve()

    store = ArtifactStore(base_dir=art_dir_path)
    db_path = art_dir_path / "catalog.db"
    catalog = Catalog(db_path)

    # Reconcile interrupted jobs from previous shutdown
    reconciled = catalog.reconcile_interrupted_operations()
    if reconciled > 0:
        logger.info("Reconciled %d interrupted operations from previous run", reconciled)

    # Pre-sync disk captures
    sync_captures_from_disk(store, catalog)

    app = FastAPI(
        title="FrameDiff inspector",
        description="Local evidence inspector for framediff captures",
        version=__version__,
    )

    # Session CSRF token
    session_csrf_token = secrets.token_urlsafe(32)

    # In-memory background jobs
    jobs: Dict[str, JobState] = {}
    executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="gobs_worker")
    job_slots = BoundedSemaphore(18)
    jobs_lock = Lock()

    # Live SSE sync listeners: set of (event_loop, asyncio.Event)
    sse_listeners: set[tuple[asyncio.AbstractEventLoop, asyncio.Event]] = set()
    sse_lock = Lock()

    def notify_state_changed() -> None:
        """Wake all connected SSE clients immediately after a local mutation."""
        with sse_lock:
            targets = list(sse_listeners)
        for loop, ev in targets:
            try:
                loop.call_soon_threadsafe(ev.set)
            except RuntimeError:
                pass

    # -----------------------------------------------------------------------
    # Security Middleware
    # -----------------------------------------------------------------------
    @app.middleware("http")
    async def security_middleware(request: Request, call_next):
        # 1. Host header validation: bind strictly to loopback
        host = request.headers.get("host", "")
        # Remove port if present
        host_name = host.split(":")[0].lower()
        if host_name not in ("127.0.0.1", "localhost", "testserver"):
            return JSONResponse(
                status_code=403,
                content={"ok": False, "error": f"Invalid Host header: {host}. Loopback only."},
            )

        # 2. CSRF / Origin validation for mutating requests
        if request.method in ("POST", "PUT", "DELETE", "PATCH"):
            # Check Origin / Referer
            origin = request.headers.get("origin")
            referer = request.headers.get("referer")
            if origin:
                if not (origin.startswith("http://127.0.0.1") or origin.startswith("http://localhost") or origin == "http://testserver"):
                    return JSONResponse(
                        status_code=403,
                        content={"ok": False, "error": f"Cross-origin mutation rejected: {origin}"},
                    )
            elif referer:
                if not (referer.startswith("http://127.0.0.1") or referer.startswith("http://localhost") or referer.startswith("http://testserver")):
                    return JSONResponse(
                        status_code=403,
                        content={"ok": False, "error": f"Cross-origin referer rejected: {referer}"},
                    )

            # Check X-CSRF-Token header
            token = request.headers.get("x-csrf-token")
            if token != session_csrf_token:
                return JSONResponse(
                    status_code=403,
                    content={"ok": False, "error": "Invalid or missing X-CSRF-Token header."},
                )

        response = await call_next(request)
        return response

    # -----------------------------------------------------------------------
    # API Routes
    # -----------------------------------------------------------------------

    from framediff.history_routes import history_router, status_router
    app.include_router(history_router(store, catalog, config.project_id, on_change=notify_state_changed))

    @app.get("/api/v1/session")
    def get_session():
        """Bootstrap endpoint providing CSRF token and active project context."""
        live_cfg = load_project_config(root)
        cfg_file = find_config_file(root)
        capture_summary = None
        if live_cfg.capture:
            capture_summary = {
                "mode": live_cfg.capture.mode,
                "source_dir": live_cfg.capture.source_dir,
                "base_url": live_cfg.capture.base_url,
                "steps_count": len(live_cfg.capture.steps),
                "config_path": str(cfg_file) if cfg_file else None,
            }
        return {
            "ok": True,
            "csrf_token": session_csrf_token,
            "project": {
                "root": str(root),
                "project_id": live_cfg.project_id,
                "artifact_dir": str(art_dir_path),
                "asset_roots": live_cfg.asset_roots,
                "config_path": str(cfg_file) if cfg_file else None,
                "capture": capture_summary,
            },
        }

    @app.get("/api/v1/sync-state")
    def get_sync_state():
        """Return deterministic store state fingerprint for live CLI<->UI sync."""
        return {"ok": True, **store_fingerprint(catalog, store)}

    @app.get("/api/v1/events")
    async def stream_events(
        request: Request,
        poll_interval: float = Query(default=0.5, ge=0.05, le=5.0),
        max_events: Optional[int] = Query(default=None, ge=1, le=1000),
    ):
        """Server-Sent Events stream emitting state-changed when CLI or UI updates the store."""
        loop = asyncio.get_running_loop()
        wake_event = asyncio.Event()
        entry = (loop, wake_event)
        with sse_lock:
            sse_listeners.add(entry)

        async def event_generator():
            try:
                last_fp = store_fingerprint(catalog, store)
                yield f"event: hello\ndata: {json.dumps(last_fp)}\n\n"
                emitted = 1
                if max_events is not None and emitted >= max_events:
                    return

                last_keepalive = time.monotonic()
                while True:
                    if await request.is_disconnected():
                        break
                    wake_event.clear()
                    try:
                        await asyncio.wait_for(wake_event.wait(), timeout=poll_interval)
                    except asyncio.TimeoutError:
                        pass

                    if await request.is_disconnected():
                        break

                    current_fp = store_fingerprint(catalog, store)
                    if current_fp["state_version"] != last_fp["state_version"]:
                        last_fp = current_fp
                        last_keepalive = time.monotonic()
                        yield f"event: state-changed\ndata: {json.dumps(current_fp)}\n\n"
                        emitted += 1
                        if max_events is not None and emitted >= max_events:
                            return
                    elif time.monotonic() - last_keepalive >= 15.0:
                        last_keepalive = time.monotonic()
                        yield ": keepalive\n\n"
            except asyncio.CancelledError:
                return
            finally:
                with sse_lock:
                    sse_listeners.discard(entry)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/api/v1/replay")
    def get_replay():
        from framediff.replay import read_replay

        try:
            replay = read_replay(store)
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return {"ok": True, "data": replay}

    @app.get("/api/v1/captures")
    def list_captures(
        scenario: Optional[str] = None,
        review_status: Optional[Literal["unreviewed", "accepted", "needs_work", "inconclusive"]] = None,
        query: Optional[str] = None,
        sort_by: str = "created_at",
        sort_desc: bool = True,
        limit: int = Query(default=50, ge=1, le=200),
        offset: int = Query(default=0, ge=0),
    ):
        """List captures with metadata, filters, pagination, and real-time disk discovery."""
        res = list_captures_service(
            store=store,
            catalog=catalog,
            scenario=scenario,
            review_status=review_status,
            query=query,
            sort_by=sort_by,
            sort_desc=sort_desc,
            limit=limit,
            offset=offset,
        )
        return {"ok": True, **res}

    @app.get("/api/v1/captures/{capture_id}")
    def get_capture(capture_id: str):
        """Get capture manifest, video info, events, runtime snapshot, and artifacts."""
        detail = get_capture_service(store, catalog, capture_id)
        if not detail:
            raise HTTPException(status_code=404, detail=f"Capture '{capture_id}' not found.")
        return {"ok": True, "data": detail}

    @app.get("/api/v1/captures/{capture_id}/events")
    def get_capture_events(capture_id: str):
        """Get all events for a capture."""
        events = catalog.get_events(capture_id)
        return {"ok": True, "events": [e.model_dump() for e in events]}

    @app.get("/api/v1/captures/{capture_id}/runtime")
    def get_capture_runtime(capture_id: str):
        """Get recorded runtime snapshot."""
        runtime = store.load_runtime(capture_id)
        return {"ok": True, "runtime": runtime}

    @app.get("/api/v1/artifacts/{artifact_id}")
    def get_artifact(artifact_id: str):
        """Get artifact metadata record."""
        art = catalog.get_artifact(artifact_id)
        if not art:
            raise HTTPException(status_code=404, detail=f"Artifact '{artifact_id}' not found.")
        return {"ok": True, "artifact": art.model_dump()}

    # -----------------------------------------------------------------------
    # Byte-Range Media Streaming
    # -----------------------------------------------------------------------

    @app.get("/api/v1/media/{artifact_id}")
    def stream_media(artifact_id: str, request: Request):
        """Serve media with HTTP 206 partial content range requests and path confinement checks."""
        # 1. Resolve artifact path
        art = catalog.get_artifact(artifact_id)
        if art:
            media_path = Path(art.path).resolve()
        else:
            # Check if artifact_id is a capture video e.g. cap_0001_820703_video
            if artifact_id.endswith("_video"):
                cap_id = artifact_id[:-6]
                vid_path = store.get_video_path(cap_id)
                if vid_path and vid_path.is_file():
                    media_path = vid_path.resolve()
                else:
                    raise HTTPException(status_code=404, detail=f"Media not found for '{artifact_id}'")
            else:
                raise HTTPException(status_code=404, detail=f"Artifact '{artifact_id}' not found.")

        # 2. Strict Path Confinement Check: prevent traversal / symlink escape
        is_in_root = False
        try:
            media_path.relative_to(root.resolve())
            is_in_root = True
        except ValueError:
            pass

        is_in_artifacts = False
        try:
            media_path.relative_to(art_dir_path.resolve())
            is_in_artifacts = True
        except ValueError:
            pass

        if not (is_in_root or is_in_artifacts):
            logger.warning("Path traversal attempt blocked: %s", media_path)
            raise HTTPException(status_code=403, detail="Access denied: media path is outside project boundaries.")

        if not media_path.is_file():
            raise HTTPException(status_code=404, detail="Media file does not exist on disk.")

        file_size = media_path.stat().st_size
        mime_type, _ = mimetypes.guess_type(str(media_path))
        if not mime_type:
            if media_path.suffix == ".mp4":
                mime_type = "video/mp4"
            elif media_path.suffix == ".png":
                mime_type = "image/png"
            elif media_path.suffix == ".wav":
                mime_type = "audio/wav"
            else:
                mime_type = "application/octet-stream"

        # 3. Handle Range Header
        range_header = request.headers.get("range")
        if range_header:
            range_match = re.match(r"bytes=(\d+)-(\d*)", range_header.strip())
            if range_match:
                start_str, end_str = range_match.groups()
                start = int(start_str)
                end = int(end_str) if end_str else file_size - 1

                if start >= file_size or start > end:
                    return Response(
                        status_code=416,
                        headers={"Content-Range": f"bytes */{file_size}"},
                    )

                end = min(end, file_size - 1)
                chunk_size = (end - start) + 1

                def file_chunk_generator(path: Path, offset: int, length: int, chunk_bytes: int = 65536):
                    with open(path, "rb") as f:
                        f.seek(offset)
                        bytes_left = length
                        while bytes_left > 0:
                            read_len = min(chunk_bytes, bytes_left)
                            data = f.read(read_len)
                            if not data:
                                break
                            bytes_left -= len(data)
                            yield data

                headers = {
                    "Content-Range": f"bytes {start}-{end}/{file_size}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(chunk_size),
                    "Content-Type": mime_type,
                }
                return StreamingResponse(
                    file_chunk_generator(media_path, start, chunk_size),
                    status_code=206,
                    headers=headers,
                )

        # Full content response
        headers = {
            "Accept-Ranges": "bytes",
            "Content-Length": str(file_size),
            "Content-Type": mime_type,
        }
        return FileResponse(path=str(media_path), headers=headers, media_type=mime_type)

    # -----------------------------------------------------------------------
    # Derivations and Background Worker
    # -----------------------------------------------------------------------

    def queue_job(name, req, run):
        if not job_slots.acquire(blocking=False):
            raise HTTPException(status_code=429, detail="Inspector job queue is full")
        job_id = f"job_{uuid.uuid4().hex}"
        job = JobState(job_id, name, req.model_dump())
        try:
            with jobs_lock:
                if len(jobs) >= 128:
                    expired = next((key for key, value in jobs.items() if value.finished_at is not None), None)
                    if expired is not None:
                        del jobs[expired]
                jobs[job_id] = job
            executor.submit(run_job_task, job, run)
        except Exception:
            with jobs_lock:
                jobs.pop(job_id, None)
            job_slots.release()
            raise
        return {"ok": True, "job_id": job_id, "status": "queued"}

    def run_job_task(job: JobState, run):
        job.status = "running"
        job.stage = "executing"
        try:
            job.result = run()
            job.stage = "completed"
            job.status = "succeeded"
            notify_state_changed()
        except Exception as exc:
            logger.warning("Background job %s failed: %s", job.job_id, exc)
            job.error = str(exc)
            if isinstance(exc, SelectionError):
                job.error_details = exc.as_dict()
            job.stage = "error"
            job.status = "failed"
        finally:
            job.finished_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
            job_slots.release()

    def run_derivation(name, req, run):
        if req.run_async:
            return queue_job(name, req, run)
        try:
            return run()
        except SelectionError as exc:
            raise HTTPException(status_code=400, detail=exc.as_dict()) from exc
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    def artifact_result(result):
        artifact, operation = result
        return {"ok": True, "artifact": artifact.model_dump(), "operation": operation.model_dump()}

    @app.post("/api/v1/replay/capture", status_code=202)
    def recapture_replay_view(req: ReplayCaptureRequest):
        from framediff.replay import capture_replay, read_replay

        try:
            read_replay(store, req.view)
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        return queue_job(
            "replay_capture", req, lambda: capture_replay(root, config, store, catalog, req.view),
        )

    @app.post("/api/v1/derivations/frame")
    def derive_frame(req: FrameRequest):
        return run_derivation("extract_frame", req, lambda: artifact_result(
            extract_frame_service(store, catalog, req.capture_id, req.at_ms, caller="ui")
        ))

    @app.post("/api/v1/derivations/crop")
    def derive_crop(req: CropRequest):
        return run_derivation("crop_image", req, lambda: artifact_result(
            crop_service(store, catalog, req.frame_ref, req.rect, caller="ui")
        ))

    @app.post("/api/v1/derivations/clip")
    def derive_clip(req: ClipRequest):
        return run_derivation("extract_clip", req, lambda: artifact_result(
            extract_clip_service(store, catalog, req.capture_id, req.from_ms, req.to_ms, caller="ui")
        ))

    @app.post("/api/v1/derivations/audio")
    def derive_audio(req: AudioRequest):
        try:
            return artifact_result(extract_audio_service(store, catalog, req.capture_id, req.from_ms, req.to_ms, caller="ui"))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    @app.post("/api/v1/derivations/compare")
    def derive_compare(req: CompareRequest):
        def compare():
            artifacts, metadata, operation = compare_captures_service(
                store, catalog, caller="ui", **req.model_dump(exclude={"run_async"})
            )
            return {
                "ok": True, "artifacts": [artifact.model_dump() for artifact in artifacts],
                "metadata": metadata, "operation": operation.model_dump(),
            }
        return run_derivation("compare_captures", req, compare)

    @app.get("/api/v1/jobs/{job_id}")
    def get_job(job_id: str):
        """Query background job progress and status."""
        job = jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
        return {"ok": True, "job": job.to_dict()}

    app.include_router(
        status_router(
            root,
            store,
            catalog,
            config.project_id,
            queue_job=queue_job,
            on_change=notify_state_changed,
        )
    )

    # -----------------------------------------------------------------------
    # Activity and Operations
    # -----------------------------------------------------------------------

    @app.get("/api/v1/operations")
    def list_operations(
        capture_id: Optional[str] = None,
        limit: int = Query(default=100, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
    ):
        """List recorded operations from SQLite activity log."""
        ops = catalog.list_operations(limit=limit, offset=offset, capture_id=capture_id)
        return {"ok": True, "operations": [o.model_dump() for o in ops]}

    @app.get("/api/v1/operations/{op_id}")
    def get_operation(op_id: str):
        """Get single operation details."""
        op = catalog.get_operation(op_id)
        if not op:
            raise HTTPException(status_code=404, detail=f"Operation '{op_id}' not found.")
        return {"ok": True, "operation": op.model_dump()}

    # -----------------------------------------------------------------------
    # Reviews
    # -----------------------------------------------------------------------

    @app.get("/api/v1/reviews")
    def list_reviews(
        target_type: Optional[str] = None,
        target_id: Optional[str] = None,
    ):
        """List reviews matching target."""
        revs = catalog.list_reviews(target_type=target_type, target_id=target_id)
        return {"ok": True, "reviews": [r.model_dump() for r in revs]}

    @app.get("/api/v1/reviews/{review_id}")
    def get_review(review_id: str):
        """Get review record with revision history."""
        rev = catalog.get_review(review_id)
        if not rev:
            raise HTTPException(status_code=404, detail=f"Review '{review_id}' not found.")
        return {"ok": True, "review": rev.model_dump()}

    @app.post("/api/v1/reviews")
    def create_or_update_review(req: ReviewCreateRequest):
        """Explicitly save a review note and record revision."""
        review_id = req.review_id or generate_review_id(req.target_type, req.target_id)
        saved = catalog.save_review(
            review_id=review_id,
            target_type=req.target_type,
            target_id=req.target_id,
            reviewer=req.reviewer,
            decision=req.decision,
            observations=req.observations,
            hypotheses=req.hypotheses,
            limitations=req.limitations,
        )
        notify_state_changed()
        return {"ok": True, "review": saved.model_dump()}

    # -----------------------------------------------------------------------
    # Inspection and Assets
    # -----------------------------------------------------------------------

    @app.get("/api/v1/inspect")
    def inspect_endpoint(
        capture_id: Optional[str] = None,
        object_name: Optional[str] = None,
        scope: str = "recorded",
    ):
        """Inspect recorded, live, or source declaration state."""
        try:
            data, op_rec = inspect_service(
                root=root,
                config=config,
                store=store,
                capture_id=capture_id,
                object_name=object_name,
                scope=scope,
                caller="ui",
            )
            return {"ok": True, "data": data, "operation": op_rec.model_dump()}
        except Exception as e:
            raise HTTPException(status_code=400, detail=str(e))

    # -----------------------------------------------------------------------
    # UI Static Files Hosting
    # -----------------------------------------------------------------------

    ui_dist_dir = Path(__file__).resolve().parent / "ui_dist"
    if (ui_dist_dir / "index.html").is_file():
        # Mount assets subdirectory if present
        assets_dir = ui_dist_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}")
        def serve_ui(full_path: str):
            # If path matches a file in ui_dist, serve it
            target_file = ui_dist_dir / full_path
            if full_path and target_file.is_file():
                return FileResponse(target_file)
            # SPA fallback: return index.html for all client routes
            return FileResponse(ui_dist_dir / "index.html")
    else:
        # Development fallback when frontend is not yet built
        @app.get("/")
        def serve_fallback():
            return HTMLResponse(
                "<html><body><h1>FrameDiff inspector</h1><p>Frontend assets not yet compiled in ui_dist.</p></body></html>"
            )

    return app
