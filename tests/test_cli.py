"""End-to-end CLI integration tests for all commands."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def run_gobs(*args: str, cwd: Path) -> subprocess.CompletedProcess:
    """Helper to run the CLI command."""
    cmd = [sys.executable, "-m", "framediff.cli", *args]
    return subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, check=False)


def test_cli_doctor(mock_project: Path):
    res = run_gobs("doctor", cwd=mock_project)
    assert res.returncode == 0
    data = json.loads(res.stdout)
    assert data["ok"] is True
    assert data["schema_version"] == 1
    assert data["data"]["ffmpeg"]["ffmpeg_available"] is True
    assert data["data"]["adapter"]["supported"] is True


def test_cli_ingest_and_overview_and_frame(mock_project: Path):
    recording = mock_project / "recording.mp4"

    # 1. Ingest
    res_ing = run_gobs("ingest", str(recording), "--scenario", "test_flow", cwd=mock_project)
    assert res_ing.returncode == 0
    data_ing = json.loads(res_ing.stdout)
    assert data_ing["ok"] is True
    cap_id = data_ing["capture_id"]
    assert cap_id is not None

    # 2. Overview
    res_over = run_gobs("overview", cap_id, "--frames", "4", cwd=mock_project)
    assert res_over.returncode == 0
    data_over = json.loads(res_over.stdout)
    assert data_over["ok"] is True
    assert len(data_over["artifacts"]) == 5  # 1 contact sheet + 4 frames
    sheet = data_over["artifacts"][0]
    assert sheet["kind"] == "contact_sheet"
    assert Path(sheet["path"]).is_file()

    # 3. Frame extraction
    res_frame = run_gobs("frame", cap_id, "--at-ms", "1000", cwd=mock_project)
    assert res_frame.returncode == 0
    data_frame = json.loads(res_frame.stdout)
    assert data_frame["ok"] is True
    frame_art = data_frame["artifacts"][0]
    assert frame_art["kind"] == "image"
    assert Path(frame_art["path"]).is_file()
    assert frame_art["width"] == 640

    # 4. Crop
    res_crop = run_gobs("crop", frame_art["id"], "--rect", "10,10,100,80", cwd=mock_project)
    assert res_crop.returncode == 0
    data_crop = json.loads(res_crop.stdout)
    assert data_crop["ok"] is True
    crop_art = data_crop["artifacts"][0]
    assert crop_art["width"] == 100
    assert crop_art["height"] == 80
    assert Path(crop_art["path"]).is_file()

    # 5. Clip
    res_clip = run_gobs("clip", cap_id, "--from-ms", "500", "--to-ms", "1500", cwd=mock_project)
    assert res_clip.returncode == 0
    data_clip = json.loads(res_clip.stdout)
    assert data_clip["ok"] is True
    clip_art = data_clip["artifacts"][0]
    assert clip_art["kind"] == "video"
    assert Path(clip_art["path"]).is_file()

    # 6. Audio
    res_aud = run_gobs("audio", cap_id, "--from-ms", "500", "--to-ms", "1500", cwd=mock_project)
    assert res_aud.returncode == 0
    data_aud = json.loads(res_aud.stdout)
    assert data_aud["ok"] is True
    aud_art = data_aud["artifacts"][0]
    assert aud_art["kind"] == "audio"
    assert Path(aud_art["path"]).is_file()


def test_cli_capture_inspect_compare_assets(mock_project: Path):
    # 1. Capture via adapter
    res_cap = run_gobs("capture", "reward_popup", cwd=mock_project)
    assert res_cap.returncode == 0
    data_cap = json.loads(res_cap.stdout)
    assert data_cap["ok"] is True
    cap1 = data_cap["capture_id"]

    # 2. Inspect object
    res_insp = run_gobs("inspect", cap1, "--object", "reward_glow", cwd=mock_project)
    assert res_insp.returncode == 0
    data_insp = json.loads(res_insp.stdout)
    assert data_insp["ok"] is True
    assert data_insp["data"]["details"]["shader"] == "Custom/AdditiveGlow"

    # Unsupported inspect
    res_unsupp = run_gobs("inspect", cap1, "--object", "unsupported_shader_debug", cwd=mock_project)
    assert res_unsupp.returncode == 1
    data_unsupp = json.loads(res_unsupp.stdout)
    assert data_unsupp["ok"] is False

    # 3. Capture second run for comparison
    res_cap2 = run_gobs("capture", "reward_popup", cwd=mock_project)
    assert res_cap2.returncode == 0
    data_cap2 = json.loads(res_cap2.stdout)
    cap2 = data_cap2["capture_id"]

    # Compare event-aligned
    res_cmp = run_gobs("compare", cap1, cap2, "--event", "reward_started", cwd=mock_project)
    assert res_cmp.returncode == 0
    data_cmp = json.loads(res_cmp.stdout)
    assert data_cmp["ok"] is True
    assert len(data_cmp["artifacts"]) >= 2

    # 4. Assets sync and search
    res_sync = run_gobs("assets", "sync", cwd=mock_project)
    assert res_sync.returncode == 0
    data_sync = json.loads(res_sync.stdout)
    assert data_sync["data"]["indexed_count"] >= 2

    res_search = run_gobs("assets", "search", "reward glow", cwd=mock_project)
    assert res_search.returncode == 0
    data_search = json.loads(res_search.stdout)
    assert data_search["data"]["count"] >= 1
    assert data_search["data"]["results"][0]["asset_id"] == "asset_reward_glow_mat"


def test_cli_history_verify_unhealthy_exits_nonzero(mock_project: Path):
    from PIL import Image

    # 1. Apply map declaring subject
    map_file = mock_project / "map.json"
    map_file.write_text('{"revision":"main","subjects":[{"key":"test_screen","kind":"screen"}]}')
    res_apply = run_gobs("history", "apply", str(map_file), cwd=mock_project)
    assert res_apply.returncode == 0

    # 2. Create a subject observation
    img = mock_project / "frame.png"
    Image.new("RGB", (10, 10), "red").save(img)
    res_obs = run_gobs("observe", "test_screen", "--file", str(img), "--rev", "main", cwd=mock_project)
    assert res_obs.returncode == 0
    obs_data = json.loads(res_obs.stdout)
    assert obs_data["ok"] is True

    # 2. Verify starts healthy
    res_ver = run_gobs("history", "verify", cwd=mock_project)
    assert res_ver.returncode == 0
    ver_data = json.loads(res_ver.stdout)
    assert ver_data["ok"] is True
    assert ver_data["data"]["healthy"] is True

    # 3. Remove a referenced original blob in the history store
    objects_dir = mock_project / ".game-observer" / "history" / "objects"
    blobs = list(objects_dir.glob("*"))
    assert len(blobs) >= 1
    removed_sha = blobs[0].name
    blobs[0].chmod(0o644)
    blobs[0].unlink()

    # 4. Verify now reports unhealthy, exits nonzero (1), and sets ok: false while preserving diagnostic data
    res_unhealthy = run_gobs("history", "verify", cwd=mock_project)
    assert res_unhealthy.returncode == 1
    unhealthy_data = json.loads(res_unhealthy.stdout)
    assert unhealthy_data["ok"] is False
    assert unhealthy_data["data"]["healthy"] is False
    assert removed_sha in unhealthy_data["data"]["history"]["missing_or_corrupt_objects"]


def test_asset_sync_reports_adapter_failure(mock_project):
    from framediff.cli import get_environment
    from framediff.store import PRIMARY_CONFIG_FILENAME
    import sys

    root, config, _, catalog = get_environment(str(mock_project))
    catalog.register_assets([dict(id="existing", path="existing.png")])
    config.adapter_command = [sys.executable, "-c", "raise SystemExit('adapter failed')"]
    (root / PRIMARY_CONFIG_FILENAME).write_text(config.model_dump_json())
    response = run_gobs("assets", "sync", cwd=mock_project)
    assert response.returncode != 0
    assert "adapter failed" in json.loads(response.stdout)["error"]
    assert catalog.search_assets("existing")


def test_approve_rejects_retire_with_approval_subjects(mock_project):
    response = run_gobs("approve", "game", "--retire", "other", cwd=mock_project)
    assert response.returncode == 2
    assert "--retire" in response.stderr


def test_refresh_adapter_scenarios_and_hooks(mock_project):
    adapter = mock_project / "devtools/mock_adapter.py"
    adapter.write_text(adapter.read_text().replace(
        '"operations": ["capabilities",',
        '"scenarios": ["city", "city", "replay"], "operations": ["prepare", "finish_refresh", "capabilities",',
    ).replace('    elif op == "capture":', """
    elif op == "prepare":
        Path("ready").touch()
        resp = dict(operation=op)
    elif op == "finish_refresh":
        assert list(req["parameters"]["captures"]) == ["city"]
        resp = dict(operation=op, data={"verified": True})
    elif op == "capture":
        assert Path("ready").exists()
"""))
    result = run_gobs("refresh", cwd=mock_project)
    assert result.returncode == 0, result.stdout
    data = json.loads(result.stdout)["data"]
    assert list(data["captures"]) == ["city"]
    assert data["indexed_assets"] > 0
    assert data["reports"]["verified"]
    assert re.findall(r"\[\d+/\d+\] [^\n]+", result.stderr) == [
        "[1/4] Prepare the project for capture",
        "[2/4] Capture city",
        "[3/4] Sync assets",
        "[4/4] Publish review reports",
    ]


def test_refresh_requires_a_capture_source(mock_project):
    result = run_gobs("refresh", cwd=mock_project)
    assert result.returncode == 1
    assert "scenario list" in json.loads(result.stdout)["error"]


def test_refresh_only_and_batched_frame_extraction(mock_project):
    adapter = mock_project / "devtools/mock_adapter.py"
    adapter.write_text(adapter.read_text().replace(
        '"operations": ["capabilities",',
        '"scenarios": ["city", "smoke"], "operations": ["capabilities",',
    ))
    result = run_gobs("refresh", "--only", "city", "-j", "2", cwd=mock_project)
    assert result.returncode == 0, result.stdout
    data = json.loads(result.stdout)["data"]
    assert list(data["captures"]) == ["city"]

    bad = run_gobs("refresh", "--only", "does_not_exist", cwd=mock_project)
    assert bad.returncode == 1
    assert "Unknown refresh target" in json.loads(bad.stdout)["error"]

    cap_id = data["captures"]["city"]
    batched = run_gobs("frame", cap_id, "--at-ms", "0", "100", cwd=mock_project)
    assert batched.returncode == 0, batched.stdout
    artifacts = json.loads(batched.stdout)["artifacts"]
    assert len(artifacts) == 2
    assert all(Path(a["path"]).is_file() for a in artifacts)


def test_command_help_and_completion(mock_project):
    root = run_gobs("help", cwd=mock_project)
    assert root.returncode == 0 and "refresh" in root.stdout and "--install" in root.stdout
    assert run_gobs(cwd=mock_project).stdout == root.stdout
    assert run_gobs("--json", cwd=mock_project).returncode == 2
    nested = run_gobs("help", "assets", "search", cwd=mock_project)
    assert nested.returncode == 0 and "--limit" in nested.stdout
    unknown = run_gobs("help", "unknown", cwd=mock_project)
    assert unknown.returncode == 2 and "unknown command" in unknown.stderr
    for shell in ("bash", "zsh", "fish", "powershell"):
        completion = run_gobs("completion", shell, cwd=mock_project)
        assert completion.returncode == 0 and "framediff" in completion.stdout


def test_install_bash_completion(tmp_path, monkeypatch):
    monkeypatch.setenv("SHELL", "/bin/bash")
    monkeypatch.setenv("BASH_COMPLETION_USER_DIR", str(tmp_path / "bash completion"))
    installed = run_gobs("completion", "--install", cwd=tmp_path)
    assert installed.returncode == 0, installed.stderr
    target = tmp_path / "bash completion/completions/framediff"
    assert installed.stdout.strip() == str(target)
    assert target.read_text(encoding="utf-8") == run_gobs("completion", "bash", cwd=tmp_path).stdout

    bash = shutil.which("bash")
    if bash and sys.platform != "win32":
        launcher = tmp_path / "framediff"
        launcher.write_text(f'#!{bash}\nexec "$FRAMEDIFF_TEST_PYTHON" -m framediff.cli "$@"\n')
        launcher.chmod(0o755)
        result = subprocess.run(
            [bash, "-c", 'source "$1"; COMP_LINE="framediff upd"; COMP_POINT=${#COMP_LINE}; '
             '_python_argcomplete framediff; printf "%s\\n" "${COMPREPLY[@]}"', "bash", str(target)],
            cwd=tmp_path,
            env={**os.environ, "PATH": str(tmp_path) + os.pathsep + os.environ["PATH"],
                 "FRAMEDIFF_TEST_PYTHON": sys.executable},
            capture_output=True,
            text=True,
            check=True,
        )
        assert result.stdout.strip() == "update"


def test_install_and_resync_agent_skills(tmp_path, monkeypatch):
    from framediff import agent_skills

    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "config"))
    monkeypatch.setenv("CLAUDE_CONFIG_DIR", str(tmp_path / "claude"))
    monkeypatch.setenv("CODEX_HOME", str(tmp_path / "codex"))
    monkeypatch.setattr(agent_skills.shutil, "which", lambda name: "/bin/codex" if name == "codex" else None)
    assert list(agent_skills.sync_skills()) == ["codex"]

    (tmp_path / ".gemini/antigravity-cli").mkdir(parents=True)
    assert list(agent_skills.sync_skills()) == ["codex", "antigravity"]
    opencode = tmp_path / "config/opencode/skills/framediff/SKILL.md"
    opencode.parent.mkdir(parents=True)
    opencode.write_bytes((Path(agent_skills.__file__).parent / agent_skills.SKILL_PATH).read_bytes())
    installed = run_gobs("--install", "all", "--json", cwd=tmp_path)
    assert installed.returncode == 0, installed.stderr
    skills = json.loads(installed.stdout)["data"]["skills"]
    assert list(skills) == list(agent_skills.AGENTS)
    assert skills["codex"]["status"] == "current"
    assert skills["opencode"]["status"] == "updated"
    assert Path(skills["opencode"]["path"]) == opencode
    assert Path(skills["antigravity"]["path"]) == tmp_path / ".gemini/config/skills/framediff/SKILL.md"
    claude = Path(skills["claude"]["path"])
    claude.write_text("local edits", encoding="utf-8")

    synced = agent_skills.sync_skills(content=b"new release skill\n")
    assert synced["claude"]["status"] == "error"
    assert claude.read_text(encoding="utf-8") == "local edits"
    for agent in ("codex", "opencode", "antigravity"):
        assert synced[agent]["status"] == "updated"
        assert Path(synced[agent]["path"]).read_bytes().startswith(b"new release skill\n")

    codex = Path(skills["codex"]["path"])
    write_bytes = Path.write_bytes

    def edit_during_staging(path, data):
        write_bytes(codex, b"concurrent edit")
        return write_bytes(path, data)

    monkeypatch.setattr(Path, "write_bytes", edit_during_staging)
    result = agent_skills.sync_skills("codex", content=b"another release skill\n")
    assert result["codex"]["status"] == "error"
    assert codex.read_bytes() == b"concurrent edit"
