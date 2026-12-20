"""Tests for framediff init, legacy config migration, folder snapshot, and web capture."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

from PIL import Image
import pytest

from framediff import cli, web_capture
from framediff.catalog import Catalog
from framediff.contracts import CaptureConfig, ProjectConfig, WebCaptureStep
from framediff.init_wizard import detect_project_type, run_init
from framediff.snapshot import infer_subject_meta, snapshot_path
from framediff.store import ArtifactStore, load_project_config


def _git(repo: Path, *args: str) -> str:
    return subprocess.check_output(
        ["git", "-C", str(repo), "-c", "user.name=Test", "-c", "user.email=test@example.org", *args],
        text=True,
    ).strip()


def _make_png(path: Path, color: tuple[int, int, int] = (40, 120, 200), size: tuple[int, int] = (32, 24)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, color).save(path)
    return path


def _make_mp4(path: Path, color: str = "blue", frames: int = 6) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color={color}:s=64x48:r=10",
            "-frames:v",
            str(frames),
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(path),
        ],
        check=True,
    )
    return path


def _run_cli(project: Path, *args: str, expect_code: int = 0) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        [sys.executable, "-m", "framediff.cli", "--project", str(project), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == expect_code, f"stdout={proc.stdout!r}\nstderr={proc.stderr!r}"
    return proc


@pytest.mark.parametrize("use_git", [False, True])
def test_init_creates_framediff_json_and_gitignore(tmp_path: Path, use_git: bool):
    if use_git:
        _git(tmp_path, "init", "-q", "-b", "main")
        _git(tmp_path, "commit", "--allow-empty", "-qm", "initial")

    res = _run_cli(tmp_path, "init")
    payload = json.loads(res.stdout)
    assert payload["ok"] is True
    data = payload["data"]

    cfg_path = tmp_path / "framediff.json"
    assert cfg_path.is_file()
    assert not (tmp_path / "observer.json").exists()
    assert (tmp_path / ".framediff" / ".gitignore").read_text(encoding="utf-8") == "*\n"
    assert (tmp_path / ".framediff" / "catalog.db").is_file()
    assert data["created"] is True
    assert data["migrated_from"] is None

    if use_git:
        # .framediff is gitignored, framediff.json is ready to commit
        assert _git(tmp_path, "status", "--porcelain") == "?? framediff.json"


def test_init_detects_web_and_game_stacks(tmp_path: Path):
    web_dir = tmp_path / "vite-app"
    web_dir.mkdir()
    (web_dir / "package.json").write_text(json.dumps({"devDependencies": {"vite": "^6.0.0"}}), encoding="utf-8")
    det = detect_project_type(web_dir)
    assert det["mode"] == "web"
    assert det["base_url"] == "http://localhost:5173"

    init_res = run_init(web_dir)
    assert init_res["mode"] == "web"
    cfg = load_project_config(web_dir)
    assert cfg.capture is not None
    assert cfg.capture.mode == "web"
    assert cfg.capture.base_url == "http://localhost:5173"
    assert len(cfg.capture.steps) == 3

    godot_dir = tmp_path / "godot-game"
    godot_dir.mkdir()
    (godot_dir / "project.godot").write_text("[application]\n", encoding="utf-8")
    assert detect_project_type(godot_dir)["kind"] == "godot"

    desktop_dir = tmp_path / "desktop-app"
    desktop_dir.mkdir()
    res_desk = run_init(desktop_dir, template="desktop")
    assert res_desk["mode"] == "desktop"
    assert load_project_config(desktop_dir).capture.mode == "desktop"


def test_legacy_observer_json_migration_preserves_custom_keys(tmp_path: Path):
    legacy = {
        "project_id": "legacy-game",
        "adapter_command": ["python", "adapter.py"],
        "asset_roots": ["assets"],
        "custom_setting": {"keep": True, "threshold": 42},
    }
    (tmp_path / "observer.json").write_text(json.dumps(legacy, indent=2), encoding="utf-8")

    # Read-only load_project_config must NOT destructively migrate
    ro_cfg = load_project_config(tmp_path)
    assert ro_cfg.project_id == "legacy-game"
    assert (tmp_path / "observer.json").is_file()
    assert not (tmp_path / "framediff.json").exists()

    # Running framediff init safely migrates and removes observer.json
    res = run_init(tmp_path)
    assert res["migrated_from"] == "observer.json"
    assert (tmp_path / "framediff.json").is_file()
    assert not (tmp_path / "observer.json").exists()

    migrated = json.loads((tmp_path / "framediff.json").read_text(encoding="utf-8"))
    assert migrated["project_id"] == "legacy-game"
    assert migrated["adapter_command"] == ["python", "adapter.py"]
    assert migrated["asset_roots"] == ["assets"]
    assert migrated["custom_setting"] == {"keep": True, "threshold": 42}
    assert migrated["schema_version"] == 1
    assert "capture" in migrated


def test_infer_subject_meta_kinds():
    assert infer_subject_meta(Path("pages/home.png"))["kind"] == "screen"
    assert infer_subject_meta(Path("buttons/play-hover.png"))["kind"] == "state"
    assert infer_subject_meta(Path("effects/glow.mp4"))["kind"] == "effect"
    assert infer_subject_meta(Path("transitions/fade-in.mp4"))["kind"] == "transition"
    assert infer_subject_meta(Path("overlays/modal-confirm.png"))["kind"] == "overlay"

    meta = infer_subject_meta(Path("buttons/play-hover.png"))
    assert meta["key"] == "buttons/play-hover"
    assert meta["flow"] == "buttons"
    assert meta["label"] == "Play hover"


def test_folder_snapshot_stills_clips_git_chaining_and_retire_missing(tmp_path: Path):
    _git(tmp_path, "init", "-q", "-b", "main")
    (tmp_path / "app.txt").write_text("v1\n", encoding="utf-8")
    _git(tmp_path, "add", "app.txt")
    _git(tmp_path, "commit", "-qm", "initial")

    run_init(tmp_path, template="folder", source_dir="visual-captures")
    cap_dir = tmp_path / "visual-captures"
    _make_png(cap_dir / "pages" / "home.png", (20, 40, 80))
    _make_png(cap_dir / "buttons" / "cta-hover.png", (10, 180, 90))
    _make_mp4(cap_dir / "effects" / "glow.mp4", color="red")
    _make_png(cap_dir / "overlays" / "modal.png", (120, 120, 120))
    _make_mp4(cap_dir / "transitions" / "route-enter.mp4", color="green")

    res1 = _run_cli(tmp_path, "snapshot", "--json")
    data1 = json.loads(res1.stdout)["data"]
    assert len(data1["captured"]) == 5
    kinds = {item["key"]: item["kind"] for item in data1["captured"]}
    assert kinds == {
        "pages/home": "screen",
        "buttons/cta-hover": "state",
        "effects/glow": "effect",
        "overlays/modal": "overlay",
        "transitions/route-enter": "transition",
    }
    assert data1["status"]["counts"]["added"] == 5

    # Approve all visuals
    res_app = _run_cli(tmp_path, "approve", "--all", "--json")
    app_data = json.loads(res_app.stdout)["data"]
    assert len(app_data["approved"]) == 5
    assert app_data["status"]["clean"] is True
    assert app_data["status"]["counts"]["unchanged"] == 5

    # Edit one image and delete one clip, then snapshot --retire-missing
    _make_png(cap_dir / "buttons" / "cta-hover.png", (240, 20, 20))
    (cap_dir / "effects" / "glow.mp4").unlink()

    res2 = _run_cli(tmp_path, "snapshot", "--retire-missing", "--json")
    data2 = json.loads(res2.stdout)["data"]
    assert data2["revision"] != data1["revision"]
    assert len(data2["retired"]) == 1
    assert data2["retired"][0]["key"] == "effects/glow"

    st2 = data2["status"]
    assert st2["counts"]["modified"] == 1
    assert st2["counts"]["removed"] == 1
    assert st2["counts"]["unchanged"] == 3
    mod_item = st2["groups"]["modified"][0]
    assert mod_item["key"] == "buttons/cta-hover"
    assert mod_item["metrics"]["changed_ratio"] == 1.0


def test_web_capture_validation_and_missing_playwright_error(tmp_path: Path, monkeypatch):
    run_init(tmp_path, template="web", url="http://localhost:5173")
    root, config, store, catalog = cli.get_environment(str(tmp_path))

    def _missing():
        raise RuntimeError(web_capture.PLAYWRIGHT_INSTALL_HINT)

    monkeypatch.setattr(web_capture, "_load_playwright", _missing)
    with pytest.raises(RuntimeError) as exc:
        web_capture.capture_web(root, config, store, catalog)
    assert "pip install 'framediff[web]' && playwright install chromium" in str(exc.value)

    with pytest.raises(ValueError, match="No `capture.steps`"):
        web_capture.validate_web_capture_config(CaptureConfig(mode="web", base_url="http://localhost:3000", steps=[]))


def test_web_capture_end_to_end_mocked_playwright(tmp_path: Path, monkeypatch):
    run_init(tmp_path, template="web", url="http://localhost:5173")
    cfg_file = tmp_path / "framediff.json"
    raw = json.loads(cfg_file.read_text(encoding="utf-8"))
    raw["capture"] = {
        "mode": "web",
        "base_url": "http://localhost:5173",
        "viewport": [64, 48],
        "steps": [
            {"key": "home", "kind": "screen", "label": "Home", "url": "/", "wait_ms": 10},
            {"key": "cta-hover", "kind": "state", "label": "CTA Hover", "hover": "#cta", "wait_ms": 10},
            {
                "key": "cta-effect",
                "kind": "effect",
                "label": "CTA Click Effect",
                "click": "#cta",
                "wait_ms": 10,
                "record_ms": 200,
            },
        ],
    }
    cfg_file.write_text(json.dumps(raw, indent=2), encoding="utf-8")

    actions_log: list[tuple[str, str]] = []

    class FakeLocator:
        def __init__(self, selector: str):
            self.selector = selector
            self.first = self

        def hover(self):
            actions_log.append(("hover", self.selector))

        def click(self):
            actions_log.append(("click", self.selector))

        def bounding_box(self, timeout=1500):
            return {"x": 10.0, "y": 12.0, "width": 24.0, "height": 14.0}

        def screenshot(self, path: str):
            _make_png(Path(path), (80, 160, 240), size=(64, 48))

    class FakeVideo:
        def __init__(self, video_dir: Path):
            self._path = video_dir / "recorded.mp4"
            _make_mp4(self._path, color="purple", frames=5)

        def path(self) -> str:
            return str(self._path)

    class FakePage:
        def __init__(self, video_dir: Path | None = None):
            self.video = FakeVideo(video_dir) if video_dir else None
            self._shot_idx = 0

        def goto(self, url: str, wait_until: str = "load"):
            actions_log.append(("goto", url))

        def locator(self, selector: str):
            return FakeLocator(selector)

        def wait_for_timeout(self, ms: int):
            pass

        def screenshot(self, path: str):
            self._shot_idx += 1
            color = (30 * self._shot_idx, 90, 180)
            _make_png(Path(path), color, size=(64, 48))

    class FakeContext:
        def __init__(self, record_video_dir: str | None = None):
            self._video_dir = Path(record_video_dir) if record_video_dir else None

        def new_page(self):
            return FakePage(self._video_dir)

        def close(self):
            pass

    class FakeBrowser:
        def new_context(self, **kwargs):
            return FakeContext(record_video_dir=kwargs.get("record_video_dir"))

        def close(self):
            pass

    class FakeChromium:
        def launch(self, headless: bool = True):
            return FakeBrowser()

    class FakePlaywrightCM:
        def __enter__(self):
            return type("PW", (), {"chromium": FakeChromium()})()

        def __exit__(self, *args):
            return False

    monkeypatch.setattr(web_capture, "_load_playwright", lambda: FakePlaywrightCM)

    root, config, store, catalog = cli.get_environment(str(tmp_path))
    result = web_capture.capture_web(root, config, store, catalog)

    assert len(result["captured"]) == 3
    assert ("goto", "http://localhost:5173/") in actions_log
    assert ("hover", "#cta") in actions_log
    assert ("click", "#cta") in actions_log

    st = result["status"]
    assert st["counts"]["added"] == 3
    by_key = {item["key"]: item for item in st["items"]}
    assert by_key["home"]["kind"] == "screen"
    assert by_key["cta-hover"]["kind"] == "state"
    assert by_key["cta-effect"]["kind"] == "effect"
    assert by_key["cta-effect"]["head"]["is_clip"] is True
    assert by_key["cta-effect"]["head"]["event"] == "web.click"

    # Interactive web steps also published a lightweight replay.json
    assert (store.base_dir / "replay.json").is_file()
    replay = json.loads((store.base_dir / "replay.json").read_text(encoding="utf-8"))
    assert replay["start"] == "home"
    assert len(replay["views"]) == 3

def test_init_preserves_capture_settings_and_force_migrates_legacy(tmp_path):
    legacy = tmp_path / "observer.json"
    old = {"project_id": "custom", "capture": {"mode": "web", "viewport": [901, 501], "steps": []}}
    legacy.write_text(json.dumps(old))
    with pytest.raises(ValueError, match="--force"):
        run_init(tmp_path, url="http://localhost:4321")
    assert json.loads(legacy.read_text()) == old
    assert not (tmp_path / "framediff.json").exists()

    result = run_init(tmp_path, template="folder", source_dir="manual", force=True, create_dir=True)
    assert result["migrated_from"] == "observer.json"
    primary = tmp_path / "framediff.json"
    expected = json.loads(primary.read_text())
    assert expected["project_id"] == "custom"
    assert expected["capture"] == {"mode": "folder", "source_dir": "manual"}
    with pytest.raises(ValueError, match="--force"):
        run_init(tmp_path, template="desktop")
    assert json.loads(primary.read_text()) == expected


def test_init_validation_and_confinement(tmp_path):
    project = tmp_path / "project"
    project.mkdir()
    (project / "package.json").write_text('{"dependencies":true,"devDependencies":[1]}')
    assert detect_project_type(project)["mode"] == "folder"
    with pytest.raises(ValueError, match="Unknown capture template"):
        run_init(project, template="adapter")
    with pytest.raises(ValueError, match="source_dir"):
        run_init(project, source_dir="../other", create_dir=True)
    assert not (project / "framediff.json").exists()
    storage = project / ".framediff"
    storage.mkdir()
    ignored = tmp_path / "outside"
    (storage / ".gitignore").symlink_to(ignored)
    run_init(project)
    assert not ignored.exists()
    primary = project / "framediff.json"
    primary.write_text('{"artifact_dir":"../other"}')
    with pytest.raises(ValueError, match="artifact_dir"):
        run_init(project)
    assert not (tmp_path / "other").exists()
    primary.write_text("{bad json")
    with pytest.raises(json.JSONDecodeError):
        load_project_config(project)
