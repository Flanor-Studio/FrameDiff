"""Install the latest stable FrameDiff wheel from GitHub Releases."""

from hashlib import sha256
import importlib.metadata
import importlib.util
import json
import os
from pathlib import Path
import re
import site
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import Request, urlopen

from . import __version__


REPOSITORY = "Flanor-Studio/FrameDiff"


def update() -> dict:
    request = Request(f"https://api.github.com/repos/{REPOSITORY}/releases/latest",
                      headers={"Accept": "application/vnd.github+json"})
    with urlopen(request, timeout=15) as response:
        release = json.load(response)
    tag = release.get("tag_name", "")
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError(f"Unexpected FrameDiff release tag: {tag!r}")
    version = tag[1:]
    current = __version__
    result = dict(previous_version=current, version=current, updated=False)
    if tuple(map(int, version.split("."))) <= tuple(map(int, current.split("."))):
        return result

    wheel = f"framediff-{version}-py3-none-any.whl"
    url = f"https://github.com/{REPOSITORY}/releases/download/{tag}/{wheel}"
    asset = next((item for item in release.get("assets", []) if item["name"] == wheel), {})
    checksum = asset.get("digest") or ""
    if asset.get("browser_download_url") != url or not re.fullmatch(r"sha256:[0-9a-f]{64}", checksum):
        raise ValueError(f"Release {tag} has no verified FrameDiff wheel")

    package_dir = Path(__file__).resolve().parent
    try:
        dist = importlib.metadata.distribution("framediff")
    except importlib.metadata.PackageNotFoundError:
        dist = None
    if dist is None or Path(dist.locate_file("framediff")).resolve() != package_dir:
        raise ValueError("Install a FrameDiff release before using update on a source checkout")
    extras = "[ui]" if all(importlib.util.find_spec(name) for name in ("fastapi", "uvicorn")) else ""

    with urlopen(url, timeout=30) as response:
        contents = response.read()
    if "sha256:" + sha256(contents).hexdigest() != checksum:
        raise ValueError(f"FrameDiff wheel checksum does not match release {tag}")

    prefix = Path(sys.prefix)
    uv_tool = (prefix / "uv-receipt.toml").is_file()
    # uv records the wheel path for future tool upgrades.
    cache = prefix.parent / ".framediff-releases" if uv_tool else None
    if cache is not None:
        cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache) as stage:
        downloaded = Path(stage) / wheel
        downloaded.write_bytes(contents)
        if uv_tool:
            verified_wheel = cache / wheel
            downloaded.replace(verified_wheel)
            env = os.environ | {"UV_TOOL_DIR": str(prefix.parent)}
            command = ["uv", "tool", "install", "--python", sys.executable]
            cwd = prefix.parent
        else:
            verified_wheel = downloaded
            env = None
            command = [sys.executable, "-m", "pip", "install", "--upgrade"]
            if package_dir.is_relative_to(Path(site.getusersitepackages()).resolve()):
                command.append("--user")
            cwd = package_dir.parent
        requirement = f"framediff{extras} @ {verified_wheel.as_uri()}"
        subprocess.run([*command, requirement], env=env, cwd=cwd, stdout=sys.stderr, check=True)
    return dict(previous_version=current, version=version, updated=True)
