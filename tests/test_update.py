from hashlib import sha256
import io
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace
from urllib.parse import urlparse
from urllib.request import url2pathname

import pytest

from framediff import update
from framediff.cli import main


@pytest.mark.parametrize("current,manager,expected_exit", [
    ("0.2.0", "pip", 0),
    ("0.10.0", "pip", 0),
    ("0.1.0", "pip", 0),
    ("0.1.0", "uv", 0),
    ("0.1.0", "bad_digest", 1),
    ("0.1.0", "bad_download", 1),
    ("0.1.0", "installer_failed", 1),
])
def test_update_from_release(current, manager, expected_exit, tmp_path, monkeypatch, capsys):
    tag = "v0.2.0"
    wheel = "framediff-0.2.0-py3-none-any.whl"
    url = f"https://github.com/{update.REPOSITORY}/releases/download/{tag}/{wheel}"
    contents = b"wheel bytes"
    digest = sha256(contents).hexdigest()
    release = {"tag_name": tag, "assets": [{
        "name": wheel,
        "browser_download_url": url,
        "digest": "invalid" if manager == "bad_digest" else f"sha256:{digest}",
    }]}
    def open_release(request, **kwargs):
        if request == url:
            return io.BytesIO(b"wrong wheel" if manager == "bad_download" else contents)
        return io.StringIO(json.dumps(release))

    monkeypatch.setattr(update, "urlopen", open_release)
    monkeypatch.setattr(update, "__version__", current)
    prefix = tmp_path / "framediff"
    prefix.mkdir()
    monkeypatch.setattr(update, "sys", SimpleNamespace(prefix=str(prefix), executable="python", stderr=io.StringIO()))
    package_dir = Path(update.__file__).resolve().parent
    monkeypatch.setattr(update.importlib.metadata, "distribution",
                        lambda name: SimpleNamespace(locate_file=lambda path: package_dir))
    monkeypatch.setattr(update.importlib.util, "find_spec", lambda name: object())
    if manager == "uv":
        (prefix / "uv-receipt.toml").touch()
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
    if current != "0.1.0":
        assert not calls and response["data"]["version"] == current and not response["data"]["updated"]
    elif not expected_exit:
        command = (["uv", "tool", "install", "--python", "python"]
                   if manager == "uv" else ["python", "-m", "pip", "install", "--upgrade"])
        (installed_command, package, downloaded), = calls
        assert (installed_command, package) == (command, "framediff[ui]")
        assert downloaded.exists() == (manager == "uv")
        assert response["data"] == {"previous_version": current, "version": "0.2.0", "updated": True}
    elif manager in ("bad_digest", "bad_download"):
        assert not calls
