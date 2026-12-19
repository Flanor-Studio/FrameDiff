"""CLI entry point for FrameDiff.

All outputs are compact JSON on stdout, diagnostic messages on stderr.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
from pathlib import Path
import socket
from subprocess import CalledProcessError
import sys
from typing import Any, Dict, List, Optional, Tuple
import webbrowser

from framediff import __version__
from framediff.adapters import AdapterClient
from framediff.catalog import Catalog
from framediff.contracts import (
    CaptureManifest,
    CommandResponse,
    ProjectConfig,
    SelectionError,
)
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


def setup_logging(verbose: bool = False) -> None:
    """Configure stderr logging."""
    level = logging.DEBUG if verbose else logging.INFO
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(logging.Formatter("[framediff] %(levelname)s: %(message)s"))
    root_logger = logging.getLogger()
    root_logger.setLevel(level)
    root_logger.handlers = [handler]


def print_response(response: CommandResponse, exit_code: int = 0) -> None:
    """Print compact JSON to stdout and exit."""
    # Use json.dumps without extra indentation for compact machine output
    sys.stdout.write(response.model_dump_json(exclude_none=True) + "\n")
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
                raise ValueError("Cannot capture: No adapter configured in observer.json.")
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
    """Extract a frame at the exact presentation timestamp."""
    root, config, store, catalog = get_environment(args.project_dir)
    try:
        art, _ = extract_frame_service(
            store=store,
            catalog=catalog,
            capture_id=args.capture,
            at_ms=args.at_ms,
            caller="cli",
        )
        resp = CommandResponse(ok=True, capture_id=args.capture, artifacts=[art])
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
    )
    server = uvicorn.Server(server_config)

    try:
        server.run()
    except KeyboardInterrupt:
        sys.stderr.write("\nShutting down FrameDiff inspector...\n")
        sys.exit(0)



def handle_assets(args: argparse.Namespace) -> None:
    """Handle asset indexing and full-text search."""
    root, config, store, catalog = get_environment(args.project_dir)

    if args.assets_subcommand == "search":
        results = catalog.search_assets(args.query, limit=args.limit)
        resp = CommandResponse(
            ok=True,
            data={"query": args.query, "count": len(results), "results": results},
        )
        print_response(resp, exit_code=0)

    elif args.assets_subcommand in ("sync", "index"):
        adapter = AdapterClient(config, project_dir=root)
        assets_list: List[Dict[str, Any]] = []

        if adapter.has_adapter:
            ad_res = adapter.assets()
            if ad_res.ok and ad_res.data:
                assets_list = ad_res.data.get("assets", [])
        else:
            # Fallback: scan asset_roots directly on filesystem
            for root_dir in config.asset_roots:
                root_path = root / root_dir
                if root_path.is_dir():
                    for p in root_path.rglob("*"):
                        if p.is_file():
                            rel = p.relative_to(root)
                            assets_list.append({
                                "id": str(rel),
                                "path": str(rel),
                                "type": p.suffix.lstrip("."),
                                "dependencies": [],
                                "metadata": {"filename": p.name, "size": p.stat().st_size},
                            })

        catalog.register_assets(assets_list)
        resp = CommandResponse(
            ok=True,
            data={"indexed_count": len(assets_list)},
        )
        print_response(resp, exit_code=0)

    else:
        resp = CommandResponse(ok=False, error="Unknown assets subcommand")
        print_response(resp, exit_code=1)


# ---------------------------------------------------------------------------
# CLI Parser Setup
# ---------------------------------------------------------------------------

def create_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="framediff",
        description="FrameDiff: CLI for game evidence capture, inspection, and comparison.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    parser.add_argument("--verbose", "-v", action="store_true", help="Enable verbose stderr output")
    parser.add_argument("--project-dir", "--project", dest="project_dir", help="Explicit project directory path")

    subparsers = parser.add_subparsers(dest="command", required=True)

    from framediff.history_cli import add_parsers
    add_parsers(subparsers)
    subparsers.add_parser("mcp", help="Serve local evidence tools over stdio with the optional mcp package")
    subparsers.add_parser("init", help="Initialize local storage and project configuration")
    verify = subparsers.add_parser("verify", help="Check indexed evidence against a revision or first parent")
    verify.add_argument("--against")
    verify.add_argument("--head")
    verify.add_argument("--variant")
    verify.add_argument("--html", type=Path, help="Write a new standalone evidence report")
    verify.add_argument("--fail-on", nargs="+", choices=["changed", "missing", "new", "none"],
                        default=["changed", "missing", "new"])
    subparsers.add_parser("update", help="Install the latest stable FrameDiff release")

    # framediff ui [--project PATH] [--port PORT] [--no-open]
    p_ui = subparsers.add_parser("ui", help="Start the local browser Inspector")
    p_ui.add_argument("--project", dest="project", help="Project directory path")
    p_ui.add_argument("--port", type=int, default=None, help="Local port to bind")
    p_ui.add_argument("--no-open", action="store_true", help="Do not open browser automatically")

    # framediff doctor
    p_doctor = subparsers.add_parser("doctor", help="Check configuration, FFmpeg, and adapter capabilities")
    p_doctor.add_argument("--audit", action="store_true", help="Audit published and incomplete captures")
    subparsers.add_parser("reindex", help="Rebuild the capture index from published files")

    replay = subparsers.add_parser("replay", help="Explore, capture, and browse playable game journeys")
    replay_commands = replay.add_subparsers(dest="replay_action", required=True)
    replay_commands.add_parser("list", help="Search saved views by name, key, or state").add_argument("query", nargs="?", default="")
    replay_commands.add_parser("show", help="Read the published replay or locate a view").add_argument("view", nargs="?")
    replay_commands.add_parser("capture", help="Record every declared journey or recapture one view").add_argument("view", nargs="?")
    replay_commands.add_parser("explore", help="Run real inputs and discover controls at the resulting view").add_argument("inputs", nargs="*")

    # framediff capture <scenario>
    p_cap = subparsers.add_parser("capture", help="Run a project scenario and register its evidence")
    p_cap.add_argument("scenario", help="Scenario identifier to execute via adapter")
    p_cap.add_argument("--build", help="Build identifier")

    # framediff ingest <recording>
    p_ing = subparsers.add_parser("ingest", help="Register an existing recording")
    p_ing.add_argument("recording", help="Path to existing video recording")
    p_ing.add_argument("--scenario", help="Associated scenario name")
    p_ing.add_argument("--build", help="Build identifier")
    p_ing.add_argument("--project-id", help="Override project identifier")
    p_ing.add_argument("--manifest", help="Optional path to manifest.json")
    p_ing.add_argument("--events", help="Optional path to events.jsonl")
    p_ing.add_argument("--runtime", help="Optional path to runtime.json")

    # framediff overview <capture>
    p_over = subparsers.add_parser("overview", help="Timestamped overview plus frame references")
    p_over.add_argument("capture", help="Capture ID")
    p_over.add_argument("--frames", type=int, default=8, help="Number of evenly spaced frames")

    # framediff frame <capture> --at-ms <ms>
    p_frm = subparsers.add_parser("frame", help="Extract a frame with its actual timestamp")
    p_frm.add_argument("capture", help="Capture ID")
    p_frm.add_argument("--at-ms", type=float, required=True, help="Timestamp in milliseconds")

    # framediff crop <frame> --rect <x,y,w,h>
    p_crop = subparsers.add_parser("crop", help="Detailed region linked to original frame")
    p_crop.add_argument("frame", help="Frame artifact ID or path")
    p_crop.add_argument("--rect", required=True, help="Crop rectangle x,y,width,height")

    # framediff clip <capture> --from-ms <ms> --to-ms <ms>
    p_clip = subparsers.add_parser("clip", help="Short video interval")
    p_clip.add_argument("capture", help="Capture ID")
    p_clip.add_argument("--from-ms", type=int, required=True, help="Start timestamp in ms")
    p_clip.add_argument("--to-ms", type=int, required=True, help="End timestamp in ms")

    # framediff audio <capture> --from-ms <ms> --to-ms <ms>
    p_aud = subparsers.add_parser("audio", help="Audio interval")
    p_aud.add_argument("capture", help="Capture ID")
    p_aud.add_argument("--from-ms", type=int, required=True, help="Start timestamp in ms")
    p_aud.add_argument("--to-ms", type=int, required=True, help="End timestamp in ms")

    # framediff inspect [capture] --object <name> [--scope recorded|live|source] [--live]
    p_insp = subparsers.add_parser("inspect", help="Inspect runtime objects (recorded, live, or source declaration)")
    p_insp.add_argument("capture", nargs="?", help="Capture ID (required for recorded runtime scope)")
    p_insp.add_argument("--rev", help="Visual subject revision")
    p_insp.add_argument("--variant")
    p_insp.add_argument("--scope", choices=["recorded", "live", "source"], help="Inspection scope: recorded, live, or source")
    p_insp.add_argument("--object", help="Runtime object identifier to inspect")
    p_insp.add_argument("--live", action="store_true", help="Alias for --scope live")

    # framediff compare <before> <after> [--event <name>] [--at-ms <ms>]
    p_cmp = subparsers.add_parser("compare", help="Event-aligned comparison artifacts")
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
    p_ast = subparsers.add_parser("assets", help="Asset metadata and search")
    ast_subs = p_ast.add_subparsers(dest="assets_subcommand", required=True)
    p_ast_search = ast_subs.add_parser("search", help="Search asset metadata via FTS5")
    p_ast_search.add_argument("query", help="Search query string")
    p_ast_search.add_argument("--limit", type=int, default=50, help="Max search results")
    p_ast_sync = ast_subs.add_parser("sync", help="Sync assets from adapter or disk into catalog")

    return parser


def main(argv: Optional[List[str]] = None) -> None:
    """Main CLI execution."""
    parser = create_parser()
    args = parser.parse_args(argv)
    setup_logging(args.verbose)

    try:
        if args.command == "init":
            from framediff.store import CONFIG_FILENAMES

            root, config, store, _ = get_environment(args.project_dir)
            if store.base_dir == root / ".framediff":
                ignore = store.base_dir / ".gitignore"
                if not ignore.exists():
                    with ignore.open("x", encoding="utf-8") as output:
                        output.write("*\n")
            if not (root / ".git").exists() and not any((root / name).exists() for name in CONFIG_FILENAMES):
                with (root / "observer.json").open("x", encoding="utf-8") as output:
                    json.dump(dict(project_id=config.project_id, artifact_dir=config.artifact_dir), output)
                    output.write("\n")
            print_response(CommandResponse(data=dict(project=config.project_id, storage=str(store.base_dir))))
        if args.command == "update":
            from framediff.update import update

            try:
                result = update()
            except (OSError, ValueError, CalledProcessError) as exc:
                print_response(CommandResponse(ok=False, error=str(exc)), exit_code=1)
            print_response(CommandResponse(data=result))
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
    except Exception as e:
        logger.exception("Unexpected error during execution: %s", e)
        resp = CommandResponse(ok=False, error=str(e))
        print_response(resp, exit_code=1)


if __name__ == "__main__":
    main()
