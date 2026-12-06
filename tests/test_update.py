import io
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace

import pytest

from framediff import update
from framediff.cli import main


@pytest.mark.parametrize("current,manager,expected_exit", [
    ("0.2.0", "pip", 0),
    ("0.10.0", "pip", 0),
    ("0.1.0", "pip", 0),
    ("0.1.0", "uv", 0),
    ("0.1.0", "bad_digest", 1),
    ("0.1.0", "installer_failed", 1),
])
def test_update_from_release(current, manager, expected_exit, tmp_path, monkeypatch, capsys):
    tag = "v0.2.0"
    wheel = "framediff-0.2.0-py3-none-any.whl"
    url = f"https://github.com/{update.REPOSITORY}/releases/download/{tag}/{wheel}"
    digest = "a" * 64
    release = {"tag_name": tag, "assets": [{
        "name": wheel,
        "browser_download_url": url,
        "digest": "invalid" if manager == "bad_digest" else f"sha256:{digest}",
    }]}
    monkeypatch.setattr(update, "urlopen", lambda *args, **kwargs: io.StringIO(json.dumps(release)))
    monkeypatch.setattr(update, "__version__", current)
    monkeypatch.setattr(update, "sys", SimpleNamespace(prefix=str(tmp_path), executable="python", stderr=io.StringIO()))
    package_dir = Path(update.__file__).resolve().parent
    monkeypatch.setattr(update.importlib.metadata, "distribution",
                        lambda name: SimpleNamespace(locate_file=lambda path: package_dir))
    monkeypatch.setattr(update.importlib.util, "find_spec", lambda name: object())
    if manager == "uv":
        (tmp_path / "uv-receipt.toml").touch()
    calls = []

    def install(command, **kwargs):
        calls.append(command)
        if manager == "installer_failed":
            raise subprocess.CalledProcessError(1, command)

    monkeypatch.setattr(update.subprocess, "run", install)
    monkeypatch.chdir(tmp_path)
    with pytest.raises(SystemExit) as exc:
        main(["update"])
    assert exc.value.code == expected_exit
    response = json.loads(capsys.readouterr().out)
    assert response["ok"] == (expected_exit == 0)
    if current != "0.1.0":
        assert not calls and response["data"]["version"] == current and not response["data"]["updated"]
    elif not expected_exit:
        command = (["uv", "pip", "install", "--python", "python", "--upgrade-package", "framediff"]
                   if manager == "uv" else ["python", "-m", "pip", "install", "--upgrade"])
        assert calls == [[*command, f"framediff[ui] @ {url}#sha256={digest}"]]
        assert response["data"] == {"previous_version": current, "version": "0.2.0", "updated": True}
    elif manager == "bad_digest":
        assert not calls
