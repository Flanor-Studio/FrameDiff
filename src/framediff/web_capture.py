"""Built-in Playwright collector for web apps, UI states, effects, and HTML5 games."""

from __future__ import annotations

import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

from .contracts import CaptureConfig, CaptureManifest, TimeSync, WebCaptureStep
from .history_media import passthrough_flags
from .media import probe_media
from .publication import publish_ingest
from .snapshot import publish_snapshot_items
from .store import LEGACY_CONFIG_FILENAMES, PRIMARY_CONFIG_FILENAME, _write_json_atomic, migrate_legacy_config

PLAYWRIGHT_INSTALL_HINT = (
    "Playwright is required for web capture (`framediff snapshot --web`).\n"
    "Install it with:\n"
    "  pip install 'framediff[web]' && playwright install chromium"
)


def _load_playwright():
    """Lazily import sync_playwright so core FrameDiff stays zero-browser-dependency."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as exc:
        raise RuntimeError(PLAYWRIGHT_INSTALL_HINT) from exc
    return sync_playwright


def _safe_filename(key: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", key).strip("_")
    return cleaned or "step"


def _validate_http_url(url: str) -> str:
    """Only let Chromium navigate to http(s); file://, javascript:, data: etc. would exfiltrate local data."""
    parsed = urlparse(url)
    if parsed.scheme.lower() not in ("http", "https") or not parsed.netloc:
        raise ValueError(f"Only http:// and https:// URLs are allowed, got: {url!r}")
    return url


def _resolve_url(base_url: Optional[str], step_url: Optional[str]) -> Optional[str]:
    if not step_url:
        return _validate_http_url(base_url) if base_url else base_url
    if re.match(r"^https?://", step_url, flags=re.IGNORECASE):
        return _validate_http_url(step_url)
    if not base_url:
        raise ValueError(f"Step URL '{step_url}' requires `capture.base_url` in framediff.json (or --url).")
    # urljoin returns step_url unchanged when it carries its own scheme (e.g. file:///etc/passwd)
    return _validate_http_url(urljoin(base_url.rstrip("/") + "/", step_url.lstrip("/")))


def _transcode_to_mp4(src: Path, dst: Path) -> Path:
    """Transcode a recorded browser WebM video into a clean H.264 MP4 clip."""
    info = probe_media(src)
    width = info.get("width") or 0
    height = info.get("height") or 0
    pix_fmt = "yuv444p" if (width % 2 or height % 2) else "yuv420p"
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg not found on system PATH")
    cmd = [
        ffmpeg,
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-i",
        str(src.resolve()),
        "-c:v",
        "libx264",
        "-pix_fmt",
        pix_fmt,
        *passthrough_flags(),
        "-enc_time_base",
        "1:1000",
        str(dst.resolve()),
    ]
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired as exc:
        raise TimeoutError("FFmpeg timed out transcoding the recorded clip") from exc
    if result.returncode != 0:
        raise RuntimeError(f"FFmpeg failed to transcode recorded clip: {result.stderr.strip()}")
    return dst


def _locator_rect(page, selector: Optional[str]) -> Optional[List[float]]:
    if not selector:
        return None
    try:
        box = page.locator(selector).first.bounding_box(timeout=1500)
        if box and box.get("width", 0) > 0 and box.get("height", 0) > 0:
            return [
                round(float(box["x"]), 1),
                round(float(box["y"]), 1),
                round(float(box["width"]), 1),
                round(float(box["height"]), 1),
            ]
    except Exception:
        return None
    return None


def _publish_web_replay(
    store,
    result: Dict[str, Any],
    viewport: Tuple[int, int],
    route_steps: List[Dict[str, Any]],
) -> Optional[Path]:
    """Publish a lightweight replay.json graph when web capture includes interactive routes."""
    if len(route_steps) < 2:
        return None
    has_interaction = any(step.get("action_input") for step in route_steps)
    if not has_interaction:
        return None

    status_items = {it["key"]: it for it in (result.get("status") or {}).get("items", [])}
    views: Dict[str, Dict[str, Any]] = {}
    journey_steps: List[Dict[str, Any]] = []

    prev_key: Optional[str] = None
    for idx, step in enumerate(route_steps):
        key = step["key"]
        status_item = status_items.get(key)
        head_obs = (status_item or {}).get("head")
        if not head_obs:
            continue

        poster_url = head_obs.get("thumbnail_url") or head_obs.get("media_url") or ""
        clip_url = head_obs.get("media_url") if head_obs.get("is_clip") else poster_url
        safe_key = re.sub(r"[^a-zA-Z0-9._:-]+", "-", key).strip("-") or f"view-{idx}"

        views[safe_key] = {
            "key": safe_key,
            "label": step.get("label") or key,
            "screen": safe_key,
            "phase": step.get("kind"),
            "capture_link": status_item.get("address") or "#/map?mode=diff",
            "poster": poster_url,
            "size": [viewport[0], viewport[1]],
            "link": f"#/replay?view={safe_key}",
            "actions": [],
        }

        if prev_key and prev_key in views and step.get("action_input"):
            views[prev_key]["actions"].append(
                {
                    "input": step["action_input"],
                    "label": step.get("label") or step["action_input"],
                    "target": safe_key,
                    "clip": clip_url,
                    "rect": step.get("rect"),
                }
            )
            journey_steps.append({"key": safe_key, "link": f"#/replay?view={safe_key}"})
        prev_key = safe_key

    if len(views) < 2:
        return None

    first_key = next(iter(views))
    replay_doc = {
        "schema_version": 1,
        "start": first_key,
        "build": result.get("revision"),
        "views": views,
        "journeys": [{"key": "web-capture", "link": f"#/replay?view={first_key}"}],
    }
    replay_path = Path(store.base_dir) / "replay.json"
    _write_json_atomic(replay_path, replay_doc)
    return replay_path


def validate_web_capture_config(capture: Optional[CaptureConfig], *, base_url_override: Optional[str] = None) -> CaptureConfig:
    """Validate web capture settings before launching Playwright."""
    if capture is None:
        raise ValueError(
            "No `capture` configuration found in framediff.json. "
            "Run `framediff init --template web --url http://localhost:3000` to configure web capture."
        )
    effective_base = base_url_override or capture.base_url
    if effective_base:
        _validate_http_url(effective_base)
    if not capture.steps:
        raise ValueError("No `capture.steps` configured in framediff.json.")
    for step in capture.steps:
        if not step.key or not step.key.strip():
            raise ValueError("Each web capture step requires a non-empty `key`.")
        if step.record_ms is not None and step.record_ms <= 0:
            raise ValueError(f"Step '{step.key}' has invalid record_ms={step.record_ms}; must be > 0.")
    if not effective_base and not any(step.url and re.match(r"^https?://", step.url, re.I) for step in capture.steps):
        raise ValueError("Web capture requires `capture.base_url` in framediff.json (or absolute step URLs).")
    if base_url_override:
        return capture.model_copy(update={"base_url": base_url_override})
    return capture


def capture_web(
    root: Path,
    config,
    store,
    catalog,
    *,
    base_url: Optional[str] = None,
    rev: Optional[str] = None,
    branch: Optional[str] = None,
    retire_missing: bool = False,
) -> Dict[str, Any]:
    """Run Playwright capture steps from framediff.json and publish to VisualHistory."""
    resolved_root = Path(root).resolve()

    # Safe legacy config migration if needed
    if not (resolved_root / PRIMARY_CONFIG_FILENAME).is_file() and any(
        (resolved_root / name).is_file() for name in LEGACY_CONFIG_FILENAMES
    ):
        migrate_legacy_config(resolved_root)

    capture_cfg = validate_web_capture_config(config.capture, base_url_override=base_url)
    sync_playwright = _load_playwright()

    width, height = int(capture_cfg.viewport[0]), int(capture_cfg.viewport[1])
    viewport = {"width": width, "height": height}
    prepared_items: List[Dict[str, Any]] = []
    route_steps: List[Dict[str, Any]] = []
    recordings = []

    with tempfile.TemporaryDirectory(dir=store.staging_dir) as temp_dir:
        stage = Path(temp_dir)
        last_url: Optional[str] = capture_cfg.base_url

        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            try:
                still_context = browser.new_context(viewport=viewport)
                page = still_context.new_page()

                for idx, step in enumerate(capture_cfg.steps):
                    target_url = _resolve_url(capture_cfg.base_url, step.url) if step.url else last_url
                    if step.url:
                        last_url = target_url

                    action_selector = step.click or step.hover
                    action_name = "click" if step.click else ("hover" if step.hover else None)
                    rect: Optional[List[float]] = None

                    if step.record_ms is None:
                        # Still screenshot step
                        if step.url and target_url:
                            page.goto(target_url, wait_until="load")
                        elif idx == 0 and target_url:
                            page.goto(target_url, wait_until="load")

                        if action_selector:
                            rect = _locator_rect(page, action_selector)

                        if step.hover:
                            page.locator(step.hover).first.hover()
                        if step.click:
                            page.locator(step.click).first.click()
                        if step.wait_ms > 0:
                            page.wait_for_timeout(step.wait_ms)

                        out_png = stage / f"{idx:03d}_{_safe_filename(step.key)}.png"
                        if step.selector:
                            page.locator(step.selector).first.screenshot(path=str(out_png))
                        else:
                            page.screenshot(path=str(out_png))

                        prepared_items.append(
                            {
                                "key": step.key,
                                "kind": step.kind,
                                "label": step.label or step.key,
                                "flow": step.flow or "Web",
                                "file_path": out_png,
                                "is_video": False,
                                "variant": {"browser": "chromium"},
                                "provenance": {
                                    "provider": "playwright",
                                    "url": target_url,
                                    "hover": step.hover,
                                    "click": step.click,
                                    "selector": step.selector,
                                },
                            }
                        )
                    else:
                        # Video clip step (effect / transition)
                        video_dir = stage / f"vid_{idx:03d}"
                        video_dir.mkdir(parents=True, exist_ok=True)
                        clip_context = browser.new_context(
                            viewport=viewport,
                            record_video_dir=str(video_dir),
                            record_video_size=viewport,
                        )
                        try:
                            clip_page = clip_context.new_page()
                            started_at = time.monotonic()

                            if target_url:
                                clip_page.goto(target_url, wait_until="load")
                            if action_selector:
                                rect = _locator_rect(clip_page, action_selector)

                            pre_wait = min(250, max(50, step.wait_ms))
                            clip_page.wait_for_timeout(pre_wait)
                            action_ms = max(0, int(round((time.monotonic() - started_at) * 1000)))

                            if step.hover:
                                clip_page.locator(step.hover).first.hover()
                            if step.click:
                                clip_page.locator(step.click).first.click()
                            clip_page.wait_for_timeout(step.record_ms)

                            video_handle = clip_page.video
                        finally:
                            clip_context.close()

                        raw_video_path = Path(video_handle.path()) if video_handle else None
                        if not raw_video_path or not raw_video_path.is_file():
                            raise RuntimeError(f"Playwright did not produce a video file for step '{step.key}'")

                        mp4_path = stage / f"{idx:03d}_{_safe_filename(step.key)}.mp4"
                        if raw_video_path.suffix.lower() == ".mp4":
                            mp4_path = raw_video_path
                        else:
                            _transcode_to_mp4(raw_video_path, mp4_path)

                        probe = probe_media(mp4_path)
                        duration_ms = probe.get("duration_ms") or float(step.record_ms + pre_wait)

                        # Publish a CaptureBundle with events.jsonl anchor for motion diffing
                        capture_id = store.generate_capture_id(step.key)
                        events_path = stage / f"{idx:03d}_events.jsonl"
                        event_name = f"web.{action_name}" if action_name else "web.step"
                        event_record = {
                            "timestamp_ms": min(action_ms, max(0, int(duration_ms) - 1)),
                            "event": event_name,
                            "data": {"key": step.key, "selector": action_selector, "url": target_url},
                        }
                        events_path.write_text(json.dumps(event_record) + "\n", encoding="utf-8")

                        manifest = CaptureManifest(
                            capture_id=capture_id,
                            project_id=config.project_id,
                            scenario=step.key,
                            resolution=(probe.get("width") or width, probe.get("height") or height),
                            time_sync=TimeSync(event_clock="video_relative"),
                            metadata={
                                "provider": "playwright",
                                "browser": "chromium",
                                "url": target_url,
                                "step_key": step.key,
                            },
                        )
                        recordings.append((mp4_path, manifest, events_path))

                        prepared_items.append(
                            {
                                "key": step.key,
                                "kind": step.kind,
                                "label": step.label or step.key,
                                "flow": step.flow or "Web",
                                "file_path": mp4_path,
                                "capture_id": capture_id,
                                "is_video": True,
                                "duration_ms": duration_ms,
                                "event": event_name,
                                "occurrence": 0,
                                "variant": {"browser": "chromium"},
                                "provenance": {
                                    "provider": "playwright",
                                    "url": target_url,
                                    "hover": step.hover,
                                    "click": step.click,
                                    "record_ms": step.record_ms,
                                },
                            }
                        )

                    route_steps.append(
                        {
                            "key": step.key,
                            "label": step.label or step.key,
                            "kind": step.kind,
                            "url": target_url,
                            "action_input": f"{action_name}:{action_selector}" if action_name else (f"goto:{step.url}" if step.url and idx > 0 else None),
                            "rect": rect,
                        }
                    )

                still_context.close()
            finally:
                browser.close()

        for recording, manifest, events_path in recordings:
            publish_ingest(store, catalog, recording, manifest, events_path=events_path)

        result = publish_snapshot_items(
            resolved_root,
            config,
            store,
            catalog,
            prepared_items,
            rev=rev,
            branch=branch,
            retire_missing=retire_missing,
            method="playwright",
        )

    replay_path = _publish_web_replay(store, result, (width, height), route_steps)
    if replay_path:
        result["replay_path"] = str(replay_path)
    return result
