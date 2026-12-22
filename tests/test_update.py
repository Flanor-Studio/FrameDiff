from hashlib import sha256
import io
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace
from urllib.parse import urlparse
from urllib.request import url2pathname
from zipfile import ZipFile

import pytest

from framediff import update
from framediff.cli import main


@pytest.mark.parametrize("current,manager,expected_exit", [
    ("0.2.0", "pip", 0),
    ("0.2.0", "skill_conflict", 0),
    ("0.10.0", "pip", 0),
    ("0.2.0rc1", "pip", 0),
    ("0.1.0", "pip", 0),
    ("0.1.0", "uv", 0),
    ("0.1.0", "bad_digest", 1),
    ("0.1.0", "malformed_assets", 1),
    ("0.1.0", "missing_uv", 1),
    ("0.1.0", "bad_download", 1),
    ("0.1.0", "too_large", 1),
    ("0.1.0", "installer_failed", 1),
])
def test_update_from_release(current, manager, expected_exit, tmp_path, monkeypatch, capsys):
    tag = "v0.2.0"
    wheel = "framediff-0.2.0-py3-none-any.whl"
    url = f"https://github.com/{update.REPOSITORY}/releases/download/{tag}/{wheel}"
    skill = b"new release skill\n"
    buffer = io.BytesIO()
    with ZipFile(buffer, "w") as archive:
        archive.writestr(f"framediff/{update.SKILL_PATH}", skill)
    contents = buffer.getvalue()
    digest = sha256(contents).hexdigest()
    release = {"tag_name": tag, "assets": [{
        "name": wheel,
        "browser_download_url": url,
        "digest": "invalid" if manager == "bad_digest" else f"sha256:{digest}",
    }]}
    if manager == "malformed_assets":
        release["assets"] = None

    def open_release(request, **kwargs):
        if request == url:
            return io.BytesIO(b"wrong wheel" if manager == "bad_download" else contents)
        return io.StringIO(json.dumps(release))

    monkeypatch.setattr(update, "urlopen", open_release)
    monkeypatch.setattr(update, "__version__", current)
    synced = []

    def sync_skills(*, content=None):
        synced.append(content)
        if manager == "skill_conflict":
            return {"codex": {"status": "error", "error": "Skill has local changes"}}
        return {"codex": {"status": "updated"}}

    monkeypatch.setattr(update, "sync_skills", sync_skills)
    monkeypatch.setenv("SHELL", "/bin/bash")
    monkeypatch.setenv("BASH_COMPLETION_USER_DIR", str(tmp_path / "bash-completion"))
    if manager == "too_large":
        monkeypatch.setattr(update, "MAX_WHEEL_BYTES", len(contents) - 1)
    prefix = tmp_path / "framediff"
    prefix.mkdir()
    base_python = tmp_path / "base-python"
    base_python.touch()
    python = prefix / "bin/python"
    python.parent.mkdir()
    python.symlink_to(base_python)
    monkeypatch.setattr(update, "sys", SimpleNamespace(prefix=str(prefix), executable=str(python),
                                                       _base_executable=str(python), stderr=io.StringIO()))
    package_dir = Path(update.__file__).resolve().parent
    monkeypatch.setattr(update.importlib.metadata, "distribution",
                        lambda name: SimpleNamespace(locate_file=lambda path: package_dir))
    monkeypatch.setattr(update.importlib.util, "find_spec", lambda name: object())
    if manager in ("uv", "missing_uv"):
        (prefix / "uv-receipt.toml").touch()
    else:
        update.sys.executable = "python"
    monkeypatch.setattr(update.shutil, "which", lambda name: None if manager == "missing_uv" else "/usr/bin/uv")
    calls = []

    def install(command, **kwargs):
        package, uri = command[-1].split(" @ ")
        downloaded = Path(url2pathname(urlparse(uri).path))
        assert downloaded.name == wheel and downloaded.read_bytes() == contents
        calls.append((command[:-1], package, downloaded))
        if manager == "installer_failed":
            raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(update.subprocess, "run", install)
    monkeypatch.chdir(tmp_path)
    with pytest.raises(SystemExit) as exc:
        main(["update"])
    assert exc.value.code == expected_exit
    response = json.loads(capsys.readouterr().out)
    assert response["ok"] == (expected_exit == 0)
    completion = tmp_path / "bash-completion/completions/framediff"
    assert completion.exists() == (expected_exit == 0)
    if expected_exit:
        assert synced == []
    if current in ("0.2.0", "0.10.0"):
        assert not calls and response["data"]["version"] == current and not response["data"]["updated"]
        assert synced == [None]
        if manager == "skill_conflict":
            assert response["warnings"] == ["codex: Skill has local changes"]
        else:
            assert response["data"]["skills"]["codex"]["status"] == "updated"
    elif not expected_exit:
        command = (["/usr/bin/uv", "tool", "install", "--force", "--python", str(base_python), "--with", "mcp>=1.9,<2"]
                   if manager == "uv" else ["python", "-m", "pip", "install", "--upgrade"])
        (installed_command, package, downloaded), = calls
        assert (installed_command, package) == (command, "framediff[ui,web]")
        assert downloaded.exists() == (manager == "uv")
        if manager == "uv":
            assert not downloaded.is_relative_to(prefix)
        assert synced == [skill]
        assert response["data"] == {"previous_version": current, "version": "0.2.0", "updated": True,
                                    "skills": {"codex": {"status": "updated"}}}
    elif manager in ("bad_digest", "bad_download", "too_large", "malformed_assets", "missing_uv"):
        assert not calls


def test_https_release_redirect_rejects_downgrade():
    handler = update.HTTPSRedirectHandler()
    with pytest.raises(ValueError, match="HTTPS"):
        handler.redirect_request(None, None, 302, "", {}, "http://example.com/wheel")
