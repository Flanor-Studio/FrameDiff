"""Project stack detection, framediff.json scaffolding, and legacy config migration."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from framediff.catalog import Catalog
from framediff.contracts import DEFAULT_ARTIFACT_DIR, ProjectConfig
from framediff.store import (
    ArtifactStore,
    LEGACY_ARTIFACT_DIR,
    LEGACY_CONFIG_FILENAMES,
    PRIMARY_CONFIG_FILENAME,
    _write_json_atomic,
    load_project_config,
    migrate_legacy_config,
)


def detect_project_type(root: Path) -> Dict[str, Any]:
    """Inspect project files to infer the best default capture mode and settings."""
    resolved = Path(root).resolve()

    pkg_path = resolved / "package.json"
    if pkg_path.is_file():
        try:
            pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
        except Exception:
            pkg = {}
        deps: Dict[str, Any] = {}
        if isinstance(pkg, dict):
            deps.update(pkg.get("dependencies") or {})
            deps.update(pkg.get("devDependencies") or {})
            scripts = pkg.get("scripts") or {}
        else:
            scripts = {}

        dep_names = {k.lower() for k in deps.keys()}
        framework = None
        base_url = "http://localhost:3000"

        if "vite" in dep_names or any(k.startswith("@vitejs/") for k in dep_names):
            framework = "vite"
            base_url = "http://localhost:5173"
        elif "astro" in dep_names:
            framework = "astro"
            base_url = "http://localhost:4321"
        elif "@sveltejs/kit" in dep_names or "svelte" in dep_names:
            framework = "svelte"
            base_url = "http://localhost:5173"
        elif "next" in dep_names:
            framework = "nextjs"
            base_url = "http://localhost:3000"
        elif "nuxt" in dep_names:
            framework = "nuxt"
            base_url = "http://localhost:3000"
        elif "react" in dep_names or "react-dom" in dep_names:
            framework = "react"
            base_url = "http://localhost:3000"
        elif "vue" in dep_names:
            framework = "vue"
            base_url = "http://localhost:5173"
        elif isinstance(scripts, dict) and any(k in scripts for k in ("dev", "start", "serve")):
            framework = "web"
            base_url = "http://localhost:3000"

        if framework:
            return {
                "kind": "web",
                "framework": framework,
                "label": f"Web project ({framework})",
                "mode": "web",
                "base_url": base_url,
            }

    if (resolved / "project.godot").is_file():
        return {
            "kind": "godot",
            "framework": "godot",
            "label": "Godot project",
            "mode": "folder",
            "source_dir": "visual-captures",
        }

    if (resolved / "ProjectSettings" / "ProjectVersion.txt").is_file():
        return {
            "kind": "unity",
            "framework": "unity",
            "label": "Unity project",
            "mode": "folder",
            "source_dir": "visual-captures",
        }

    if any(resolved.glob("*.uproject")):
        return {
            "kind": "unreal",
            "framework": "unreal",
            "label": "Unreal Engine project",
            "mode": "folder",
            "source_dir": "visual-captures",
        }

    if (resolved / "index.html").is_file():
        return {
            "kind": "web",
            "framework": "html",
            "label": "HTML5 / Static web project",
            "mode": "web",
            "base_url": "http://localhost:3000",
        }

    return {
        "kind": "folder",
        "framework": None,
        "label": "Folder / Desktop project",
        "mode": "folder",
        "source_dir": "visual-captures",
    }


def _build_capture_block(
    mode: str,
    *,
    url: Optional[str] = None,
    source_dir: Optional[str] = None,
    detected: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    detected = detected or {}
    if mode == "web":
        return {
            "mode": "web",
            "base_url": url or detected.get("base_url") or "http://localhost:3000",
            "viewport": [1280, 720],
            "steps": [
                {
                    "key": "home",
                    "kind": "screen",
                    "label": "Home page",
                    "flow": "Landing",
                    "url": "/",
                    "wait_ms": 300,
                },
                {
                    "key": "cta-hover",
                    "kind": "state",
                    "label": "Primary CTA hover",
                    "flow": "Landing",
                    "hover": "button, a",
                    "wait_ms": 200,
                },
                {
                    "key": "cta-click",
                    "kind": "effect",
                    "label": "Primary CTA click transition",
                    "flow": "Landing",
                    "click": "button, a",
                    "wait_ms": 200,
                    "record_ms": 800,
                },
            ],
        }
    if mode == "desktop":
        return {"mode": "desktop"}
    return {
        "mode": "folder",
        "source_dir": source_dir or detected.get("source_dir") or "visual-captures",
    }


def _next_steps_for_mode(mode: str, capture: Dict[str, Any]) -> List[str]:
    if mode == "web":
        return [
            "Start your dev server and customize steps in framediff.json",
            "Run `framediff snapshot --web` to capture pages, states, and effects",
            "Run `framediff status` or `framediff ui` to inspect and approve visuals",
        ]
    if mode == "desktop":
        return [
            "Run `framediff record --still home` to capture a desktop window",
            "Run `framediff status` to see added and modified visuals",
            "Run `framediff ui` to inspect diffs and approve baselines live",
        ]
    src = capture.get("source_dir") or "visual-captures"
    return [
        f"Drop PNG/WebP stills or MP4 clips into `{src}/` (e.g. `pages/home.png`, `buttons/cta-hover.png`, `effects/glow.mp4`)",
        f"Run `framediff snapshot {src}` to index your visuals",
        "Run `framediff status` or `framediff ui` to inspect and approve baselines",
    ]


def run_init(
    root: Path,
    *,
    template: Optional[str] = None,
    url: Optional[str] = None,
    source_dir: Optional[str] = None,
    force: bool = False,
    create_dir: bool = False,
) -> Dict[str, Any]:
    """Initialize FrameDiff storage and framediff.json (migrating legacy config if present)."""
    resolved = Path(root).resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    detected = detect_project_type(resolved)

    explicit_capture_override = any(v is not None for v in (template, url, source_dir))
    if template:
        mode = template
    elif url:
        mode = "web"
    elif source_dir:
        mode = "folder"
    else:
        mode = detected["mode"]

    capture_block = _build_capture_block(mode, url=url, source_dir=source_dir, detected=detected)

    # Respect existing artifact_dir if already configured or legacy .game-observer exists
    artifact_dir = DEFAULT_ARTIFACT_DIR
    if not (resolved / artifact_dir).exists() and (resolved / LEGACY_ARTIFACT_DIR).is_dir():
        artifact_dir = LEGACY_ARTIFACT_DIR

    defaults: Dict[str, Any] = {
        "schema_version": 1,
        "project_id": resolved.name,
        "artifact_dir": artifact_dir,
        "capture": capture_block,
    }

    primary_path = resolved / PRIMARY_CONFIG_FILENAME
    has_legacy = any((resolved / name).is_file() for name in LEGACY_CONFIG_FILENAMES)
    migrated_from: Optional[str] = None
    created = False

    if not primary_path.is_file() and has_legacy:
        migration = migrate_legacy_config(resolved, defaults=defaults)
        migrated_from = migration["migrated_from"]
        merged = dict(migration["config"] or {})
        if explicit_capture_override:
            merged["capture"] = capture_block
            ProjectConfig.model_validate(merged)
            _write_json_atomic(primary_path, merged)
        created = False
    elif primary_path.is_file() and not force:
        existing = json.loads(primary_path.read_text(encoding="utf-8"))
        if explicit_capture_override:
            existing["capture"] = capture_block
            ProjectConfig.model_validate(existing)
            _write_json_atomic(primary_path, existing)
        elif "capture" not in existing:
            existing["capture"] = capture_block
            ProjectConfig.model_validate(existing)
            _write_json_atomic(primary_path, existing)
        created = False
    else:
        data = dict(defaults)
        if primary_path.is_file():
            try:
                old = json.loads(primary_path.read_text(encoding="utf-8"))
                if isinstance(old, dict):
                    data = {**old, **defaults}
                    data["project_id"] = old.get("project_id", resolved.name)
                    data["artifact_dir"] = old.get("artifact_dir", artifact_dir)
            except Exception:
                pass
        elif has_legacy:
            migration = migrate_legacy_config(resolved, defaults=defaults, force=True)
            migrated_from = migration["migrated_from"]
            old = migration["config"] or {}
            data = {**old, "capture": capture_block}
        ProjectConfig.model_validate(data)
        _write_json_atomic(primary_path, data)
        created = True

    config = load_project_config(resolved)
    art_dir_path = Path(config.artifact_dir)
    if not art_dir_path.is_absolute():
        art_dir_path = (resolved / art_dir_path).resolve()

    store = ArtifactStore(base_dir=art_dir_path)
    if store.base_dir == (resolved / DEFAULT_ARTIFACT_DIR).resolve():
        ignore_file = store.base_dir / ".gitignore"
        if not ignore_file.exists():
            ignore_file.write_text("*\n", encoding="utf-8")

    # Initialize SQLite catalog
    Catalog(art_dir_path / "catalog.db")

    effective_capture = config.capture.model_dump(exclude_none=True) if config.capture else capture_block
    effective_mode = effective_capture.get("mode", mode)

    if create_dir and effective_mode == "folder" and effective_capture.get("source_dir"):
        (resolved / effective_capture["source_dir"]).mkdir(parents=True, exist_ok=True)

    return {
        "project": config.project_id,
        "config_path": str(primary_path),
        "storage": str(store.base_dir),
        "detected": detected,
        "mode": effective_mode,
        "migrated_from": migrated_from,
        "created": created,
        "next_steps": _next_steps_for_mode(effective_mode, effective_capture),
    }
