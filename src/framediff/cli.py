"""FrameDiff terminal commands and machine-readable responses."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import argparse
import json
import logging
import os
from pathlib import Path
import socket
import signal
import threading
import sys
from time import monotonic
from typing import Any, Dict, List, Optional, Tuple
import webbrowser

from argcomplete import autocomplete, shellcode

from framediff import __version__
from framediff.adapters import AdapterClient
from framediff.agent_skills import AGENTS, sync_skills
from framediff.catalog import Catalog
from framediff.completion import install_completion, login_shell
from framediff.contracts import (
    AdapterRequest,
    CaptureManifest,
    CommandResponse,
    ProjectConfig,
    SelectionError,
)
from framediff.formatters import Palette, format_refresh, format_skill_sync, use_color
from framediff.media import check_ffmpeg
from framediff.publication import (
    SidecarValidationError, audit_captures, publish_capture, publish_ingest, reindex_captures,
)
from framediff.service import (
    compare_captures_service,
    crop_service,
    extract_audio_service,
    extract_clip_service,
    extract_frame_service,
    extract_frames_service,
    generate_operation_id,
    inspect_service,
    overview_service,
)
from framediff.store import (
    ArtifactStore,
    find_project_root,
    load_project_config,
)

logger = logging.getLogger("framediff")


class TerminalLogFormatter(logging.Formatter):
    def __init__(self, *, verbose: bool, color: bool):
        super().__init__("%(asctime)s  %(name)s  %(message)s" if verbose else "%(message)s", datefmt="%H:%M:%S")
        self.palette = Palette(color)

    def format(self, record: logging.LogRecord) -> str:
        paint = self.palette.cyan
        if record.levelno >= logging.ERROR:
            paint = self.palette.red
        elif record.levelno >= logging.WARNING:
            paint = self.palette.yellow
        elif record.levelno < logging.INFO:
            paint = self.palette.dim
        label = {"INFO": "info", "WARNING": "warn", "ERROR": "error"}.get(record.levelname, record.levelname.lower())
        return f"{paint(label.ljust(5))}  {super().format(record)}"


def setup_logging(verbose: bool = False, quiet: bool = False) -> None:
    """Configure stderr logging."""
    level = logging.DEBUG if verbose else logging.WARNING if quiet else logging.INFO
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(TerminalLogFormatter(verbose=verbose, color=use_color(stream=sys.stderr)))
    root_logger = logging.getLogger()
    root_logger.setLevel(level)
    root_logger.handlers = [handler]


def print_response(response: CommandResponse, exit_code: int = 0, *, human: str | None = None) -> None:
    """Write the result to stdout and exit."""
    sys.stdout.write((response.model_dump_json(exclude_none=True) if human is None else human) + "\n")
    sys.stdout.flush()
    sys.exit(exit_code)


def get_environment(project_dir_arg: Optional[str] = None) -> Tuple[Path, ProjectConfig, ArtifactStore, Catalog]:
    """Resolve project directory, config, store, and catalog."""
    start_dir = Path(project_dir_arg).resolve() if project_dir_arg else Path.cwd()
    root = find_project_root(start_dir)
    config = load_project_config(root)

    art_dir_path = Path(config.artifact_dir)
    if not art_dir_path.is_absolute():
        art_dir_path = (root / art_dir_path).resolve()

    store = ArtifactStore(base_dir=art_dir_path)
    db_path = art_dir_path / "catalog.db"
    catalog = Catalog(db_path)
    return root, config, store, catalog


# ---------------------------------------------------------------------------
# Command Handlers
# ---------------------------------------------------------------------------

def handle_doctor(args: argparse.Namespace) -> None:
    """Run diagnostics on environment, FFmpeg, and adapter."""
    root, config, store, catalog = get_environment(args.project_dir)
    ffmpeg_info = check_ffmpeg()

    adapter_client = AdapterClient(config, project_dir=root)
    adapter_status: Dict[str, Any] = {
        "configured": adapter_client.has_adapter,
        "command": config.adapter_command,
        "capabilities": None,
        "supported": False,
    }

    warnings: List[str] = []
    if not ffmpeg_info.get("ffmpeg_available"):
        warnings.append("FFmpeg is not installed or not in PATH.")
    if not ffmpeg_info.get("ffprobe_available"):
        warnings.append("ffprobe is not installed or not in PATH.")

    if adapter_client.has_adapter:
        cap_resp = adapter_client.capabilities()
        if cap_resp.ok:
            adapter_status["supported"] = True
            adapter_status["capabilities"] = cap_resp.data
        else:
            warnings.append(f"Adapter capabilities check failed: {cap_resp.error}")
            adapter_status["error"] = cap_resp.error
    else:
        warnings.append("No project adapter configured.")

    data = {
        "project_root": str(root),
        "artifact_dir": str(store.base_dir),
        "ffmpeg": ffmpeg_info,
        "adapter": adapter_status,
        "asset_roots": config.asset_roots,
    }

    if args.audit:
        data["audit"] = audit_captures(store, catalog)
        data["recovered_operations"] = catalog.reconcile_interrupted_operations()

    ok = bool(ffmpeg_info.get("ffmpeg_available") and ffmpeg_info.get("ffprobe_available"))
    if args.audit:
        ok = ok and not (data["audit"]["invalid"] or data["audit"]["incomplete"] or
                         adapter_status["configured"] and not adapter_status["supported"])
    resp = CommandResponse(ok=ok, data=data, warnings=warnings)
    print_response(resp, exit_code=0 if ok else 1)


def _publish_command(args: argparse.Namespace, *, from_adapter: bool) -> None:
    root, config, store, catalog = get_environment(args.project_dir)
    command = "capture" if from_adapter else "ingest"
    manifest = CaptureManifest(
        capture_id=store.generate_capture_id(args.scenario),
        scenario=args.scenario, build=args.build,
        project_id=getattr(args, "project_id", None) or config.project_id,
    )
    if not getattr(args, "project_id", None):
        manifest.model_fields_set.discard("project_id")
    op_id = generate_operation_id(command)
    catalog.record_operation_start(
        op_id, command, capture_id=manifest.capture_id,
        inputs={"scenario": args.scenario, "build": args.build}, owner_pid=os.getpid(),
    )
    try:
        if from_adapter:
            adapter = AdapterClient(config, project_dir=root)
            if not adapter.has_adapter:
                raise ValueError("Cannot capture: No adapter configured in framediff.json.")
            directory, artifact, data = publish_capture(store, catalog, adapter, manifest)
        else:
            directory, artifact, _ = publish_ingest(
                store, catalog, Path(args.recording), manifest,
                manifest_path=Path(args.manifest) if args.manifest else None,
                events_path=Path(args.events) if args.events else None,
                runtime_path=Path(args.runtime) if args.runtime else None,
            )
            data = {"bundle_dir": str(directory)}
        catalog.record_operation_end(op_id, artifact_ids=[artifact.id], outputs={"bundle_dir": str(directory)})
        response = CommandResponse(capture_id=manifest.capture_id, artifacts=[artifact], data=data)
    except Exception as exc:
        catalog.record_operation_end(op_id, status="failed", error=str(exc))
        details = None
        if isinstance(exc, SidecarValidationError):
            details = {"code": "invalid_sidecar", "path": exc.path, "line": exc.line, "column": exc.column}
        print_response(CommandResponse(
            ok=False, capture_id=manifest.capture_id, error=str(exc), error_details=details,
        ), exit_code=1)
    print_response(response)


def handle_reindex(args: argparse.Namespace) -> None:
    _, _, store, catalog = get_environment(args.project_dir)
    from framediff.history import VisualHistory
    data = reindex_captures(store, catalog)
    data["visual_history"] = VisualHistory(store, catalog, "").rebuild()
    data["recovered_operations"] = catalog.reconcile_interrupted_operations()
    print_response(CommandResponse(data=data))


def handle_overview(args: argparse.Namespace) -> None:
    """Generate timestamped contact sheet overview and individual sample frames."""
    root, config, store, catalog = get_environment(args.project_dir)
    try:
        all_artifacts, _ = overview_service(
            store=store,
            catalog=catalog,
            capture_id=args.capture,
            num_frames=args.frames,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=args.capture, artifacts=all_artifacts)
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(
            ok=False, capture_id=args.capture, error=str(e),
            error_details=e.as_dict() if isinstance(e, SelectionError) else None,
        )
        print_response(resp, exit_code=1)


def handle_frame(args: argparse.Namespace) -> None:
    """Extract one or more frames at their exact presentation timestamps."""
    root, config, store, catalog = get_environment(args.project_dir)
    times = args.at_ms if isinstance(args.at_ms, list) else [args.at_ms]
    try:
        if len(times) == 1:
            art, _ = extract_frame_service(
                store=store,
                catalog=catalog,
                capture_id=args.capture,
                at_ms=times[0],
                caller="cli",
            )
            arts = [art]
        else:
            arts, _ = extract_frames_service(
                store=store,
                catalog=catalog,
                capture_id=args.capture,
                at_ms_list=times,
                caller="cli",
            )
        resp = CommandResponse(ok=True, capture_id=args.capture, artifacts=arts)
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(
            ok=False, capture_id=args.capture, error=str(e),
            error_details=e.as_dict() if isinstance(e, SelectionError) else None,
        )
        print_response(resp, exit_code=1)


def handle_crop(args: argparse.Namespace) -> None:
    """Crop an existing frame artifact or image file."""
    root, config, store, catalog = get_environment(args.project_dir)

    try:
        coords = [int(v.strip()) for v in args.rect.split(",")]
        if len(coords) != 4:
            raise ValueError()
        rect = (coords[0], coords[1], coords[2], coords[3])
    except Exception:
        resp = CommandResponse(
            ok=False,
            error=f"Invalid rect format '{args.rect}'. Expected 'x,y,width,height' integers.",
        )
        print_response(resp, exit_code=1)

    try:
        art, _ = crop_service(
            store=store,
            catalog=catalog,
            frame_ref=args.frame,
            rect=rect,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=art.capture_id, artifacts=[art])
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(ok=False, error=str(e))
        print_response(resp, exit_code=1)


def handle_clip(args: argparse.Namespace) -> None:
    """Extract a short video interval."""
    root, config, store, catalog = get_environment(args.project_dir)
    try:
        art, _ = extract_clip_service(
            store=store,
            catalog=catalog,
            capture_id=args.capture,
            from_ms=args.from_ms,
            to_ms=args.to_ms,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=args.capture, artifacts=[art])
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(ok=False, capture_id=args.capture, error=str(e))
        print_response(resp, exit_code=1)


def handle_audio(args: argparse.Namespace) -> None:
    """Extract an audio interval."""
    root, config, store, catalog = get_environment(args.project_dir)
    try:
        art, _ = extract_audio_service(
            store=store,
            catalog=catalog,
            capture_id=args.capture,
            from_ms=args.from_ms,
            to_ms=args.to_ms,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=args.capture, artifacts=[art])
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(ok=False, capture_id=args.capture, error=str(e))
        print_response(resp, exit_code=1)


def handle_inspect(args: argparse.Namespace) -> None:
    """Inspect runtime objects recorded in bundle or query actual live runtime or source declarations."""
    root, config, store, catalog = get_environment(args.project_dir)
    if args.capture and not (args.object or args.scope or args.live) and (
        args.rev or args.variant or not catalog.get_capture(args.capture)
    ):
        from framediff.history_reader import HistoryClient
        from framediff.quick import inspect_subject

        result = inspect_subject(HistoryClient(root), args.capture, args.rev, args.variant)
        print_response(CommandResponse(data=result))
    if args.rev or args.variant:
        raise ValueError("Use inspect SUBJECT --rev REV for visual history")

    scope = args.scope
    if not scope:
        if getattr(args, "live", False):
            scope = "live"
        elif args.capture:
            scope = "recorded"
        else:
            scope = "source"

    try:
        res, _ = inspect_service(
            root=root,
            config=config,
            store=store,
            capture_id=args.capture,
            object_name=args.object,
            scope=scope,
            caller="cli",
            catalog=catalog,
        )
        if "error" in res and not res.get("recorded", True):
            resp = CommandResponse(
                ok=False,
                capture_id=args.capture,
                error=res["error"],
                data={"recorded": False, "state_scope": "recorded_runtime"},
            )
            print_response(resp, exit_code=1)
        elif "error" in res and not res.get("supported", True):
            resp = CommandResponse(
                ok=False,
                error=res["error"],
                data={"supported": False, "state_scope": res.get("state_scope", scope)},
            )
            print_response(resp, exit_code=1)
        resp = CommandResponse(ok=True, capture_id=args.capture, data=res)
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(ok=False, capture_id=args.capture, error=str(e))
        print_response(resp, exit_code=1)


def handle_compare(args: argparse.Namespace) -> None:
    """Generate event-aligned or timestamp-aligned comparison evidence."""
    root, config, store, catalog = get_environment(args.project_dir)
    try:
        artifacts, meta, _ = compare_captures_service(
            store=store,
            catalog=catalog,
            before_capture_id=args.before,
            after_capture_id=args.after,
            event_name=args.event,
            at_ms=args.at_ms,
            sim_tick=args.sim_tick, event_occurrence=args.occurrence,
            before_occurrence=args.before_occurrence, after_occurrence=args.after_occurrence,
            before_ms=args.before_ms, after_ms=args.after_ms,
            generate_clip=not args.no_clip,
            generate_diff=not args.no_diff,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=args.after, artifacts=artifacts, data=meta)
        print_response(resp, exit_code=0)
    except Exception as e:
        resp = CommandResponse(
            ok=False, error=str(e), error_details=e.as_dict() if isinstance(e, SelectionError) else None,
        )
        print_response(resp, exit_code=1)


def is_port_in_use(port: int, host: str = "127.0.0.1") -> bool:
    """Check if a TCP port is in use."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        return s.connect_ex((host, port)) == 0


def find_available_port(start_port: int = 8484, host: str = "127.0.0.1") -> int:
    """Find next available loopback port."""
    port = start_port
    while port < start_port + 100:
        if not is_port_in_use(port, host):
            return port
        port += 1
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind((host, 0))
        return s.getsockname()[1]


def handle_ui(args: argparse.Namespace) -> None:
    """Start local browser Inspector."""
    try:
        import fastapi
        import uvicorn
        from framediff.server import create_app
    except ImportError:
        sys.stderr.write(
            "Error: UI dependencies not installed.\n"
            "Install them using:\n"
            "    pip install \"framediff[ui]\"\n"
            "or:\n"
            "    uv pip install -e \".[ui]\"\n"
        )
        sys.exit(1)

    project_arg = getattr(args, "project", None) or getattr(args, "project_dir", None)
    project_root = find_project_root(Path(project_arg).resolve() if project_arg else Path.cwd())

    host = "127.0.0.1"
    if args.port is not None:
        if is_port_in_use(args.port, host):
            sys.stderr.write(f"Error: Port {args.port} is already in use on {host}.\n")
            sys.exit(1)
        port = args.port
    else:
        port = find_available_port(8484, host)

    url = f"http://{host}:{port}/"
    sys.stdout.write(f"FrameDiff inspector running at {url}\n")
    sys.stdout.flush()

    if not getattr(args, "no_open", False):
        try:
            webbrowser.open(url)
        except Exception:
            pass

    app = create_app(project_root)
    server_config = uvicorn.Config(
        app,
        host=host,
        port=port,
        log_level="warning",
        access_log=False,
        timeout_graceful_shutdown=5,
    )
    server = uvicorn.Server(server_config)
    app.state.stop_event_streams = lambda: server.should_exit

    try:
        server.run()
    except KeyboardInterrupt:
        sys.stderr.write("\nShutting down FrameDiff inspector...\n")
        sys.exit(0)



def _sync_assets(root, config, catalog, adapter) -> int:
    if adapter.has_adapter:
        response = adapter.assets()
        if not response.ok or not response.supported:
            raise ValueError(response.error or "Asset adapter failed")
        assets = (response.data or {}).get("assets", [])
    else:
        assets = []
        for folder in config.asset_roots:
            for path in sorted((root / folder).rglob("*")):
                if path.is_file():
                    relative = path.relative_to(root).as_posix()
                    assets.append({
                        "id": relative, "path": relative, "type": path.suffix.lstrip("."),
                        "dependencies": [],
                        "metadata": {"filename": path.name, "size": path.stat().st_size},
                    })
    catalog.register_assets(assets)
    return len(assets)


def handle_assets(args: argparse.Namespace) -> None:
    """Handle asset indexing and full-text search."""
    root, config, _, catalog = get_environment(args.project_dir)
    if args.assets_subcommand == "search":
        results = catalog.search_assets(args.query, limit=args.limit)
        print_response(CommandResponse(data={"query": args.query, "count": len(results), "results": results}))
    adapter = AdapterClient(config, project_dir=root)
    print_response(CommandResponse(data={"indexed_count": _sync_assets(root, config, catalog, adapter)}))


def handle_refresh(args: argparse.Namespace) -> None:
    from framediff.replay import capture_replay, load_plan, record_journey
    from framediff.snapshot import infer_subject_meta, publish_snapshot_items

    started = monotonic()
    root, config, store, catalog = get_environment(args.project_dir)
    adapter = AdapterClient(config, project_dir=root)
    response = adapter.capabilities()
    if not response.ok or not response.supported:
        raise ValueError(response.error or "Adapter capabilities are required for refresh")
    capabilities = response.data or {}
    scenarios = capabilities.get("scenarios", [])
    if not isinstance(scenarios, list) or not all(isinstance(name, str) and name.strip() for name in scenarios):
        raise ValueError("Adapter scenarios must be a list of non-empty names")
    scenarios = list(dict.fromkeys(name for name in scenarios if name != "replay"))
    plan_path = root / "replay.json"
    has_replay = plan_path.is_file()
    only = list(dict.fromkeys(getattr(args, "only", None) or []))
    if only:
        valid_targets = set(scenarios) | ({"replay"} if has_replay else set())
        unknown = [name for name in only if name not in valid_targets]
        if unknown:
            raise ValueError(f"Unknown refresh target(s): {', '.join(unknown)}. Available: {', '.join(sorted(valid_targets))}")
        scenarios = [name for name in scenarios if name in only]
        has_replay = has_replay and ("replay" in only)
    plan = load_plan(plan_path) if has_replay else None
    if not scenarios and not has_replay:
        raise ValueError("Refresh requires a scenario list from the adapter or a replay.json plan")

    operations = capabilities.get("operations", [])
    total = len(scenarios) + has_replay + sum(op in operations for op in ("prepare", "assets", "finish_refresh"))
    current = 0
    stage_lock = threading.Lock()

    def stage(message: str, *values) -> None:
        nonlocal current
        with stage_lock:
            current += 1
            logger.info(f"[{current}/{total}] {message}", *values)

    if "prepare" in operations:
        stage("Prepare the project for capture")
        prepared = adapter.invoke(AdapterRequest(operation="prepare"), timeout=900)
        if not prepared.ok or not prepared.supported:
            raise ValueError(prepared.error or "Adapter preparation failed")

    cap_jobs = getattr(args, "jobs", None)
    if cap_jobs is None:
        adapter_parallel = capabilities.get("max_parallel")
        if isinstance(adapter_parallel, int) and adapter_parallel >= 1:
            cap_jobs = adapter_parallel
        else:
            cap_jobs = min(max(4, os.cpu_count() or 4), 24)
    cap_jobs = max(1, cap_jobs)

    # Order scenarios for execution so slow scenarios (if advertised by adapter) start first,
    # while keeping reported dict keys in declared order.
    priority = [s for s in capabilities.get("scenario_priority", []) if s in scenarios]
    exec_scenarios = list(dict.fromkeys([*priority, *scenarios]))
    total_captures = len(exec_scenarios) + (len(plan.journeys) if plan else 0)

    def _run_scenario(scenario: str) -> tuple[str, str | None, str | None]:
        stage("Capture %s", scenario)
        capture_id = store.generate_capture_id(scenario)
        manifest = CaptureManifest(capture_id=capture_id, scenario=scenario, project_id=config.project_id)
        try:
            publish_capture(store, catalog, adapter, manifest, timeout=900)
        except (RuntimeError, ValueError, OSError) as exc:
            logger.warning("Capture %s failed: %s", scenario, exc)
            return scenario, None, str(exc)
        return scenario, capture_id, None

    raw_captures: Dict[str, str] = {}
    raw_errors: Dict[str, str] = {}
    replay_result = None
    snapshot_result = None
    replay_items_count = 0
    indexed_assets = None

    def _index_replay_posters(replay_data: Dict[str, Any]) -> tuple[Dict[str, Any], int]:
        items = []
        for key, view in replay_data["views"].items():
            relative = Path(view["screen"]) / f"{key}.png"
            items.append({
                **infer_subject_meta(relative),
                "file_path": Path(view["poster_path"]),
                "provenance": {"provider": "replay", "source": relative.as_posix()},
            })
        return publish_snapshot_items(root, config, store, catalog, items, include_status=False), len(items)

    if total_captures > 1 and cap_jobs > 1:
        with ThreadPoolExecutor(max_workers=min(cap_jobs, total_captures + int("assets" in operations))) as pool:
            scenario_futs = [pool.submit(_run_scenario, scenario) for scenario in exec_scenarios]
            journey_futs = None
            if plan is not None:
                stage("Capture playable replay and index posters")
                journey_futs = {
                    name: pool.submit(record_journey, root, config, store, catalog, steps, name)
                    for name, steps in plan.journeys.items()
                }
            assets_fut = None
            if "assets" in operations:
                stage("Sync assets")
                assets_fut = pool.submit(_sync_assets, root, config, catalog, adapter)

            if journey_futs is not None:
                replay_result = capture_replay(
                    root, config, store, catalog, recorded=journey_futs, max_workers=cap_jobs,
                )
                # Index posters immediately while slower scenario captures (e.g. long motion tests) wrap up.
                snapshot_result, replay_items_count = _index_replay_posters(replay_result)
            for fut in scenario_futs:
                scenario, cap_id, err = fut.result()
                if err is not None:
                    raw_errors[scenario] = err
                elif cap_id is not None:
                    raw_captures[scenario] = cap_id
            if assets_fut is not None:
                indexed_assets = assets_fut.result()
    else:
        for scenario in exec_scenarios:
            _, cap_id, err = _run_scenario(scenario)
            if err is not None:
                raw_errors[scenario] = err
            elif cap_id is not None:
                raw_captures[scenario] = cap_id
        if "assets" in operations:
            stage("Sync assets")
            indexed_assets = _sync_assets(root, config, catalog, adapter)
        if has_replay:
            stage("Capture playable replay and index posters")
            replay_result = capture_replay(root, config, store, catalog, max_workers=cap_jobs)
            snapshot_result, replay_items_count = _index_replay_posters(replay_result)

    captures = {s: raw_captures[s] for s in scenarios if s in raw_captures}
    errors = {s: raw_errors[s] for s in scenarios if s in raw_errors}
    data: Dict[str, Any] = {"captures": captures, "failed_scenarios": errors}
    if indexed_assets is not None:
        data["indexed_assets"] = indexed_assets
    if replay_result is not None and snapshot_result is not None:
        data.update(build=replay_result["build"], journeys=len(replay_result["journeys"]),
                    replay_views=replay_items_count, revision=snapshot_result["revision"])

    error = "Some scenarios failed to capture" if errors else None
    if "finish_refresh" in operations:
        stage("Publish review reports")
        result = adapter.invoke(AdapterRequest(operation="finish_refresh", parameters=data), timeout=900)
        if not result.ok or not result.supported:
            error = result.error or "Refresh finalization failed"
        else:
            data["reports"] = result.data

    human = format_refresh(data, monotonic() - started, error) if sys.stdout.isatty() and not args.json else None
    print_response(CommandResponse(ok=error is None, data=data, error=error), int(error is not None), human=human)


# ---------------------------------------------------------------------------
# CLI Parser Setup
# ---------------------------------------------------------------------------

COMMAND_GROUPS = {
    "Capture and review": ("init", "refresh", "snapshot", "record", "status", "diff", "approve", "ui"),
    "Visual history": ("history", "changes", "verify", "search", "map", "neighbors", "evidence", "observe"),
    "Replay and media": ("replay", "capture", "ingest", "overview", "frame", "crop", "clip", "audio", "inspect", "compare", "assets"),
    "Tools and setup": ("doctor", "reindex", "mcp", "update", "completion", "help"),
}


class HelpFormatter(argparse.RawDescriptionHelpFormatter):
    def start_section(self, heading):
        super().start_section(Palette(use_color()).cyan(heading) if heading else heading)


class CommandMenu(argparse._SubParsersAction):
    def add_parser(self, name, **kwargs):
        if kwargs.get("help") == argparse.SUPPRESS:
            kwargs["help"] = kwargs.get("description")
        kwargs.setdefault("description", kwargs.get("help"))
        return super().add_parser(name, **kwargs)


class CLIParser(argparse.ArgumentParser):
    command_menu = None

    def __init__(self, *args, formatter_class=HelpFormatter, **kwargs):
        if sys.version_info >= (3, 14):
            kwargs.setdefault("color", False)
        super().__init__(*args, formatter_class=formatter_class, **kwargs)
        self.register("action", "parsers", CommandMenu)

    def format_help(self) -> str:
        if self.command_menu is None:
            return super().format_help()
        formatter = self._get_formatter()
        formatter.add_usage(self.usage, self._actions, self._mutually_exclusive_groups)
        formatter.add_text(self.description)
        # argparse exposes subcommand descriptions through its help actions.
        actions = {action.dest: action for action in self.command_menu._choices_actions}
        for heading, commands in COMMAND_GROUPS.items():
            formatter.start_section(heading)
            formatter.add_arguments(actions[command] for command in commands)
            formatter.end_section()
        formatter.start_section("Global options")
        formatter.add_arguments(action for action in self._actions if action.option_strings)
        formatter.end_section()
        formatter.add_text(self.epilog)
        return formatter.format_help()


def command_parser(parser: CLIParser, topic: list[str]) -> CLIParser:
    for name in topic:
        commands = next((action.choices for action in parser._actions
                         if isinstance(action, argparse._SubParsersAction)), {})
        if name not in commands:
            parser.error(f"unknown command {name!r}. Run '{parser.prog} --help' to see available commands.")
        parser = commands[name]
    return parser


def create_parser() -> CLIParser:
    parser = CLIParser(
        prog="framediff",
        description="Capture, compare, and review game or app visuals.",
        epilog="""Examples
  framediff refresh                Capture adapter scenarios and replay
  framediff status --json          Read visual review state in a script
  framediff help replay capture    See options for a nested command
  framediff --install codex        Install the FrameDiff skill for Codex""",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    logging_options = parser.add_mutually_exclusive_group()
    logging_options.add_argument("--verbose", "-v", action="store_true", help="Show debug logs and tracebacks on stderr")
    logging_options.add_argument("--quiet", "-q", action="store_true", help="Suppress FrameDiff progress messages")
    parser.add_argument("--project-dir", "--project", dest="project_dir", help="Explicit project directory path")
    parser.add_argument("--json", dest="global_json", action="store_true", help="Print the machine-readable result")
    parser.add_argument("--install", nargs="?", const="auto", metavar="AGENT", choices=("auto", *AGENTS, "all"),
                        help="Install the agent skill for detected agents, claude, codex, opencode, antigravity, or all")

    subparsers = parser.add_subparsers(dest="command", metavar="COMMAND", parser_class=CLIParser)
    parser.command_menu = subparsers
    help_parser = subparsers.add_parser("help", help="Show help for a command or subcommand")
    help_parser.add_argument("topic", nargs="*", metavar="COMMAND", help="Command path to look up")
    completion = subparsers.add_parser("completion", help="Print or install shell setup for Tab completion")
    completion.add_argument("shell", nargs="?", choices=("bash", "zsh", "fish", "powershell"), help="Shell to configure")
    completion.add_argument("--install", dest="install_completion", action="store_true",
                            help="Install for Bash, Zsh, or Fish in the user completion directory")

    # 1. init
    p_init = subparsers.add_parser("init", help="Initialize or migrate a FrameDiff project")
    p_init.add_argument("--template", choices=["web", "folder", "desktop"], help="Capture template to scaffold")
    p_init.add_argument("--url", help="Base URL for web capture template (e.g. http://localhost:5173)")
    p_init.add_argument("--dir", dest="source_dir", help="Capture folder path for folder template")
    p_init.add_argument("--force", action="store_true", help="Overwrite existing capture settings in framediff.json")
    p_init.add_argument("--create-dir", action="store_true", help="Create the configured folder capture directory")
    p_init.add_argument("--json", action="store_true", help="Emit compact JSON response")

    refresh = subparsers.add_parser("refresh", help="Recapture scenarios and replay, then sync visual evidence")
    refresh.add_argument("--json", action="store_true", help="Print the machine-readable result")
    refresh.add_argument("-j", "--jobs", type=int, default=None, help="Maximum parallel captures (default: auto)")
    refresh.add_argument("--only", nargs="+", metavar="TARGET", help="Refresh only specific scenario name(s) and/or 'replay'")

    # 2. snapshot
    p_snap = subparsers.add_parser("snapshot", help="Capture evidence from files or Playwright steps")
    p_snap.add_argument("path", nargs="?", type=Path, help="Folder or image/video file to snapshot")
    p_snap.add_argument("--web", action="store_true", help="Run built-in Playwright web capture from framediff.json")
    p_snap.add_argument("--url", help="Override capture.base_url for --web capture")
    p_snap.add_argument("--rev", help="Explicit revision identifier")
    p_snap.add_argument("--branch", help="Explicit branch reference")
    p_snap.add_argument("--retire-missing", action="store_true", help="Mark previously tracked subjects missing from this snapshot as Removed")
    p_snap.add_argument("--json", action="store_true", help="Emit compact JSON response")

    # 3. record & 5. diff (registered via history_cli along with advanced history commands)
    from framediff.history_cli import add_parsers
    add_parsers(subparsers)

    # 4. status
    p_status = subparsers.add_parser("status", help="Git-like summary of Added / Modified / Removed / Missing / Unchanged")
    p_status.add_argument("--against", help="Compare against an explicit revision or reference")
    p_status.add_argument("--head", help="Inspect a specific revision or reference (defaults to latest)")
    p_status.add_argument("--variant", help="Filter by exact JSON variant object")
    p_status.add_argument("--branch", help="Evaluate approvals against this branch")
    p_status.add_argument("--all", action="store_true", help="Include unchanged subjects in terminal output")
    p_status.add_argument("--json", action="store_true", help="Emit compact JSON response")

    # 6. approve
    p_approve = subparsers.add_parser("approve", help="Approve added/modified visuals as the branch baseline")
    p_approve.add_argument("subjects", nargs="*", help="Subject keys or IDs to approve")
    approve_mode = p_approve.add_mutually_exclusive_group()
    approve_mode.add_argument("--all", action="store_true", help="Approve all added, modified, and within-tolerance visuals")
    approve_mode.add_argument("--retire", metavar="SUBJECT", help="Retire a removed subject so it is tracked under Removed")
    p_approve.add_argument("--reason", default="Approved via FrameDiff", help="Approval or retirement reason")
    p_approve.add_argument("--reviewer", help="Reviewer name (defaults to local OS user)")
    p_approve.add_argument("--branch", help="Target branch for approval")
    p_approve.add_argument("--variant", help="Select the observation variant as JSON")
    p_approve.add_argument("--head", help="Target revision (defaults to latest)")
    p_approve.add_argument("--json", action="store_true", help="Emit compact JSON response")

    # 7. ui
    p_ui = subparsers.add_parser("ui", help="Launch the live-synced local browser Inspector")
    p_ui.add_argument("--project", dest="project", help="Project directory path")
    p_ui.add_argument("--port", type=int, default=None, help="Local port to bind")
    p_ui.add_argument("--no-open", action="store_true", help="Do not open browser automatically")

    subparsers.add_parser("mcp", help=argparse.SUPPRESS, description="Serve local evidence tools over stdio with the optional mcp package")
    verify = subparsers.add_parser("verify", help=argparse.SUPPRESS, description="Check indexed evidence against a revision or first parent")
    verify.add_argument("--against")
    verify.add_argument("--head")
    verify.add_argument("--variant")
    verify.add_argument("--html", type=Path, help="Write a new standalone evidence report")
    verify.add_argument("--fail-on", nargs="+", choices=["changed", "missing", "new", "none"],
                        default=["changed", "missing", "new"])
    update = subparsers.add_parser("update", help="Update FrameDiff and sync skills for installed agents")
    update.add_argument("--json", action="store_true", help="Print the machine-readable result")

    # framediff doctor
    p_doctor = subparsers.add_parser("doctor", help=argparse.SUPPRESS, description="Check configuration, FFmpeg, and adapter capabilities")
    p_doctor.add_argument("--audit", action="store_true", help="Audit published and incomplete captures")
    subparsers.add_parser("reindex", help=argparse.SUPPRESS, description="Rebuild the capture index from published files")

    replay = subparsers.add_parser("replay", help=argparse.SUPPRESS, description="Explore, capture, and browse playable game journeys")
    replay_commands = replay.add_subparsers(dest="replay_action", required=True)
    replay_commands.add_parser("list", help="Search saved views by name, key, or state").add_argument("query", nargs="?", default="")
    replay_commands.add_parser("show", help="Read the published replay or locate a view").add_argument("view", nargs="?")
    replay_commands.add_parser("capture", help="Record every declared journey or recapture one view").add_argument("view", nargs="?")
    replay_commands.add_parser("explore", help="Run real inputs and discover controls at the resulting view").add_argument("inputs", nargs="*")

    # framediff capture <scenario>
    p_cap = subparsers.add_parser("capture", help=argparse.SUPPRESS, description="Run a project scenario and register its evidence")
    p_cap.add_argument("scenario", help="Scenario identifier to execute via adapter")
    p_cap.add_argument("--build", help="Build identifier")

    # framediff ingest <recording>
    p_ing = subparsers.add_parser("ingest", help=argparse.SUPPRESS, description="Register an existing recording")
    p_ing.add_argument("recording", help="Path to existing video recording")
    p_ing.add_argument("--scenario", help="Associated scenario name")
    p_ing.add_argument("--build", help="Build identifier")
    p_ing.add_argument("--project-id", help="Override project identifier")
    p_ing.add_argument("--manifest", help="Optional path to manifest.json")
    p_ing.add_argument("--events", help="Optional path to events.jsonl")
    p_ing.add_argument("--runtime", help="Optional path to runtime.json")

    # framediff overview <capture>
    p_over = subparsers.add_parser("overview", help=argparse.SUPPRESS, description="Timestamped overview plus frame references")
    p_over.add_argument("capture", help="Capture ID")
    p_over.add_argument("--frames", type=int, default=8, help="Number of evenly spaced frames")

    # framediff frame <capture> --at-ms <ms> [ms ...]
    p_frm = subparsers.add_parser("frame", help=argparse.SUPPRESS, description="Extract one or more frames with their actual timestamps")
    p_frm.add_argument("capture", help="Capture ID")
    p_frm.add_argument("--at-ms", type=float, nargs="+", action="extend", required=True, help="Timestamp(s) in milliseconds")

    # framediff crop <frame> --rect <x,y,w,h>
    p_crop = subparsers.add_parser("crop", help=argparse.SUPPRESS, description="Detailed region linked to original frame")
    p_crop.add_argument("frame", help="Frame artifact ID or path")
    p_crop.add_argument("--rect", required=True, help="Crop rectangle x,y,width,height")

    # framediff clip <capture> --from-ms <ms> --to-ms <ms>
    p_clip = subparsers.add_parser("clip", help=argparse.SUPPRESS, description="Short video interval")
    p_clip.add_argument("capture", help="Capture ID")
    p_clip.add_argument("--from-ms", type=int, required=True, help="Start timestamp in ms")
    p_clip.add_argument("--to-ms", type=int, required=True, help="End timestamp in ms")

    # framediff audio <capture> --from-ms <ms> --to-ms <ms>
    p_aud = subparsers.add_parser("audio", help=argparse.SUPPRESS, description="Audio interval")
    p_aud.add_argument("capture", help="Capture ID")
    p_aud.add_argument("--from-ms", type=int, required=True, help="Start timestamp in ms")
    p_aud.add_argument("--to-ms", type=int, required=True, help="End timestamp in ms")

    # framediff inspect [capture] --object <name> [--scope recorded|live|source] [--live]
    p_insp = subparsers.add_parser("inspect", help=argparse.SUPPRESS, description="Inspect runtime objects (recorded, live, or source declaration)")
    p_insp.add_argument("capture", nargs="?", help="Capture ID (required for recorded runtime scope)")
    p_insp.add_argument("--rev", help="Visual subject revision")
    p_insp.add_argument("--variant")
    p_insp.add_argument("--scope", choices=["recorded", "live", "source"], help="Inspection scope: recorded, live, or source")
    p_insp.add_argument("--object", help="Runtime object identifier to inspect")
    p_insp.add_argument("--live", action="store_true", help="Alias for --scope live")

    # framediff compare <before> <after> [--event <name>] [--at-ms <ms>]
    p_cmp = subparsers.add_parser("compare", help=argparse.SUPPRESS, description="Event-aligned comparison artifacts")
    p_cmp.add_argument("before", help="Before Capture ID")
    p_cmp.add_argument("--base", help="Compare a visual subject against this revision")
    p_cmp.add_argument("--head")
    p_cmp.add_argument("--variant")
    p_cmp.add_argument("after", nargs="?", help="After Capture ID")
    anchor = p_cmp.add_mutually_exclusive_group()
    anchor.add_argument("--event", help="Gameplay event name to align comparison on")
    anchor.add_argument("--at-ms", type=int, help="Manual timestamp in ms for both captures")
    anchor.add_argument("--sim-tick", type=int, help="Exact recorded simulation tick")
    p_cmp.add_argument("--occurrence", type=int, default=0, help="Zero-based event occurrence for both captures")
    p_cmp.add_argument("--before-occurrence", type=int, help="Zero-based occurrence in the before capture")
    p_cmp.add_argument("--after-occurrence", type=int, help="Zero-based occurrence in the after capture")
    p_cmp.add_argument("--before-ms", type=int, help="Manual timestamp for the before capture")
    p_cmp.add_argument("--after-ms", type=int, help="Manual timestamp for the after capture")
    p_cmp.add_argument("--no-clip", action="store_true", help="Skip synchronized clip generation")
    p_cmp.add_argument("--no-diff", action="store_true", help="Skip pixel difference generation")

    # framediff assets [search|sync]
    p_ast = subparsers.add_parser("assets", help=argparse.SUPPRESS, description="Asset metadata and search")
    ast_subs = p_ast.add_subparsers(dest="assets_subcommand", required=True)
    p_ast_search = ast_subs.add_parser("search", help="Search asset metadata via FTS5")
    p_ast_search.add_argument("query", help="Search query string")
    p_ast_search.add_argument("--limit", type=int, default=50, help="Max search results")
    p_ast_sync = ast_subs.add_parser("sync", help="Sync assets from adapter or disk into catalog")

    return parser


def main(argv: Optional[List[str]] = None) -> None:
    """Main CLI execution."""
    parser = create_parser()
    autocomplete(parser)
    arguments = sys.argv[1:] if argv is None else argv
    args = parser.parse_args(arguments)
    args.json = args.global_json or getattr(args, "json", False)
    if args.install and args.command:
        parser.error("--install cannot be combined with a command")
    if args.command is None and not args.install and arguments:
        parser.error("provide a command or use --install to install an agent skill")
    if args.command == "help" or not arguments:
        command_parser(parser, getattr(args, "topic", [])).print_help()
        return
    if args.command == "completion":
        shell = args.shell or login_shell()
        if shell is None:
            parser.error("Specify a shell with framediff completion <shell>")
        if not args.install_completion:
            sys.stdout.write(shellcode([parser.prog], shell=shell))
            return
        if shell == "powershell":
            parser.error("Load PowerShell completion from your $PROFILE: "
                         "framediff completion powershell | Out-String | Invoke-Expression")
        try:
            target = install_completion(shell)
        except OSError as exc:
            parser.exit(1, f"Could not install Tab completion: {exc}\n")
        print(target)
        return
    if args.command == "approve" and args.retire and (args.all or args.subjects):
        parser.error("--retire cannot be combined with --all or subjects")
    setup_logging(args.verbose, args.quiet)

    previous_sigterm = None
    interruptible = (args.command in ("record", "capture", "assets", "replay", "inspect", "doctor", "snapshot", "refresh")
                     or args.command == "history" and args.action == "pack-import")
    if interruptible and threading.current_thread() is threading.main_thread():
        def terminate(signum, frame):
            raise SystemExit(128 + signum)
        previous_sigterm = signal.signal(signal.SIGTERM, terminate)
    try:
        if args.install or args.command == "update":
            if args.install:
                result = {"skills": sync_skills(args.install)}
            else:
                from framediff.update import update

                result = update()
            warnings = [f"{agent}: {entry['error']}" for agent, entry in result["skills"].items()
                        if entry["status"] == "error"]
            error = "Some agent skills could not be synced" if args.install and warnings else None
            human = format_skill_sync(result) if sys.stdout.isatty() and not args.json else None
            print_response(CommandResponse(ok=error is None, data=result, error=error, warnings=warnings),
                           int(error is not None), human=human)
        elif args.command == "init":
            from framediff.formatters import format_init
            from framediff.init_wizard import run_init

            target_dir = Path(args.project_dir).resolve() if args.project_dir else find_project_root(Path.cwd())
            result = run_init(
                target_dir,
                template=args.template,
                url=args.url,
                source_dir=args.source_dir,
                force=args.force,
                create_dir=args.create_dir,
            )
            if args.json or not sys.stdout.isatty():
                print_response(CommandResponse(data=result))
            sys.stdout.write(format_init(result) + "\n")
            sys.stdout.flush()
            sys.exit(0)
        elif args.command == "snapshot":
            from framediff.formatters import format_snapshot
            from framediff.snapshot import snapshot_path
            from framediff.web_capture import capture_web

            root, config, store, catalog = get_environment(args.project_dir)
            use_web = bool(args.web or (args.path is None and config.capture and config.capture.mode == "web"))
            if use_web:
                result = capture_web(
                    root,
                    config,
                    store,
                    catalog,
                    base_url=args.url,
                    rev=args.rev,
                    branch=args.branch,
                    retire_missing=args.retire_missing,
                )
            else:
                result = snapshot_path(
                    root,
                    config,
                    store,
                    catalog,
                    path=args.path,
                    rev=args.rev,
                    branch=args.branch,
                    retire_missing=args.retire_missing,
                )
            if args.json or not sys.stdout.isatty():
                print_response(CommandResponse(data=result))
            sys.stdout.write(format_snapshot(result) + "\n")
            sys.stdout.flush()
            sys.exit(0)
        elif args.command == "status":
            from framediff.formatters import format_status
            from framediff.history import VisualHistory
            from framediff.status import compute_status

            _, config, store, catalog = get_environment(args.project_dir)
            history = VisualHistory(store, catalog, config.project_id)
            result = compute_status(
                history,
                head=args.head,
                against=args.against,
                variant=args.variant,
                branch=args.branch,
            )
            if args.json or not sys.stdout.isatty():
                print_response(CommandResponse(data=result))
            sys.stdout.write(format_status(result, show_unchanged=args.all) + "\n")
            sys.stdout.flush()
            sys.exit(0)
        elif args.command == "approve":
            from framediff.formatters import format_approve
            from framediff.history import VisualHistory
            from framediff.status import approve_subjects, retire_subject

            _, config, store, catalog = get_environment(args.project_dir)
            history = VisualHistory(store, catalog, config.project_id)
            if args.retire:
                result = retire_subject(
                    history,
                    args.retire,
                    head=args.head,
                    branch=args.branch,
                    reason=args.reason,
                )
            else:
                result = approve_subjects(
                    history,
                    subjects=args.subjects,
                    approve_all=args.all,
                    variant=args.variant,
                    head=args.head,
                    branch=args.branch,
                    reviewer=args.reviewer,
                    reason=args.reason,
                )
            if args.json or not sys.stdout.isatty():
                print_response(CommandResponse(data=result))
            sys.stdout.write(format_approve(result) + "\n")
            sys.stdout.flush()
            sys.exit(0)
        elif args.command == "history" and args.action == "restore":
            from framediff.history_maintenance import restore_project

            print_response(CommandResponse(data=restore_project(args.archive, args.destination)))
        elif args.command in ("verify", "mcp") or (args.command == "compare" and args.base is not None):
            from framediff.history_reader import HistoryClient
            from framediff.quick import compare_subject, verify

            reader = HistoryClient(args.project_dir)
            if args.command == "mcp":
                from framediff.agent import serve
                return serve(reader)
            if args.command == "verify":
                result = verify(reader, args.against, args.head, args.variant, args.fail_on, args.html)
            else:
                if (args.after or args.no_clip or args.no_diff or any(value is not None for value in
                        (args.at_ms, args.sim_tick, args.before_ms, args.after_ms, args.before_occurrence, args.after_occurrence))):
                    raise ValueError("Use compare SUBJECT --base REV [--head REV] [--event NAME]")
                result = compare_subject(reader, args.before, args.base, args.head, args.variant, args.event, args.occurrence)
            code = result.get("exit_code", 0)
            print_response(CommandResponse(ok=not code, data=result), exit_code=code)
        elif args.command in ("find", "map", "history", "observe", "record", "changes", "diff", "search", "neighbors", "evidence"):
            from framediff.history_cli import run
            from framediff.history_reader import HistoryQueryError
            from framediff.history_review import ReviewConflict

            args.root, config, store, catalog = get_environment(args.project_dir)
            try:
                result = run(args, config, store, catalog)
                action = getattr(args, "action", None)
                if action in ("ci", "ci-evaluate"):
                    exit_code = result.get("exit_code", 0)
                elif action == "verify" and not result.get("healthy", True):
                    exit_code = 1
                else:
                    exit_code = 0
                if args.command == "diff" and args.human and not args.json:
                    from framediff.formatters import format_diff
                    sys.stdout.write(format_diff(result) + "\n")
                    sys.stdout.flush()
                    sys.exit(exit_code)
                print_response(CommandResponse(ok=not exit_code, data=result), exit_code=exit_code)
            except HistoryQueryError as exc:
                print_response(CommandResponse(ok=False, error=str(exc), error_details={"code": exc.code}), exit_code=1)
            except ReviewConflict as exc:
                print_response(CommandResponse(ok=False, error=str(exc), data=exc.detail), exit_code=1)
        elif args.command == "ui":
            handle_ui(args)
        elif args.command == "doctor":
            handle_doctor(args)
        elif args.command == "replay":
            from framediff.replay import capture_replay, explore, list_views, read_replay

            root, config, store, catalog = get_environment(args.project_dir)
            if args.replay_action == "show":
                data = read_replay(store, args.view)
            elif args.replay_action == "list":
                data = list_views(store, args.query)
            elif args.replay_action == "explore":
                data = explore(root, config, store, catalog, args.inputs)
            else:
                data = capture_replay(root, config, store, catalog, args.view)
            print_response(CommandResponse(data=data))
        elif args.command == "refresh":
            handle_refresh(args)
        elif args.command == "capture":
            _publish_command(args, from_adapter=True)
        elif args.command == "ingest":
            _publish_command(args, from_adapter=False)
        elif args.command == "reindex":
            handle_reindex(args)
        elif args.command == "overview":
            handle_overview(args)
        elif args.command == "frame":
            handle_frame(args)
        elif args.command == "crop":
            handle_crop(args)
        elif args.command == "clip":
            handle_clip(args)
        elif args.command == "audio":
            handle_audio(args)
        elif args.command == "inspect":
            handle_inspect(args)
        elif args.command == "compare":
            if not args.after or args.head or args.variant:
                raise ValueError("Use compare BEFORE AFTER or compare SUBJECT --base REV")
            handle_compare(args)
        elif args.command == "assets":
            handle_assets(args)
        else:
            resp = CommandResponse(ok=False, error=f"Unknown command: {args.command}")
            print_response(resp, exit_code=1)
    except KeyboardInterrupt:
        logger.warning("Interrupted")
        sys.exit(130)
    except Exception as e:
        logger.error("%s", e, exc_info=args.verbose)
        if (args.install or args.command in ("init", "snapshot", "status", "approve", "refresh", "update")) and (
                sys.stdout.isatty() and not args.json):
            sys.exit(1)
        resp = CommandResponse(ok=False, error=str(e))
        print_response(resp, exit_code=1)
    finally:
        if previous_sigterm is not None:
            signal.signal(signal.SIGTERM, previous_sigterm)


if __name__ == "__main__":
    main()
