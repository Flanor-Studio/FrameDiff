"""Install the latest stable FrameDiff wheel from GitHub Releases."""

from hashlib import sha256
import importlib.metadata
import importlib.util
import json
import logging
import os
from pathlib import Path
import re
import site
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile

from packaging.version import Version

from . import __version__
from .agent_skills import SKILL_PATH, sync_skills
from .completion import install_completion, login_shell


REPOSITORY = "Flanor-Studio/FrameDiff"
MAX_WHEEL_BYTES = 100 * 1024 * 1024
logger = logging.getLogger(__name__)


class HTTPSRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).scheme != "https":
            raise ValueError("Release downloads require HTTPS")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


urlopen = build_opener(HTTPSRedirectHandler()).open


def update() -> dict:
    logger.info("Checking for a FrameDiff release")
    request = Request(f"https://api.github.com/repos/{REPOSITORY}/releases/latest",
                      headers={"Accept": "application/vnd.github+json"})
    with urlopen(request, timeout=15) as response:
        release = json.load(response)
    if not isinstance(release, dict):
        raise ValueError("Invalid FrameDiff release metadata")
    tag = release.get("tag_name")
    if not isinstance(tag, str) or not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag):
        raise ValueError(f"Unexpected FrameDiff release tag: {tag!r}")
    version = tag[1:]
    current = __version__
    result = dict(previous_version=current, version=current, updated=False)
    if Version(version) <= Version(current):
        result["skills"] = sync_skills()
        setup_completion()
        return result

    wheel = f"framediff-{version}-py3-none-any.whl"
    url = f"https://github.com/{REPOSITORY}/releases/download/{tag}/{wheel}"
    assets = release.get("assets")
    if not isinstance(assets, list):
        raise ValueError(f"Release {tag} has no verified FrameDiff wheel")
    asset = next((item for item in assets if isinstance(item, dict) and item.get("name") == wheel), {})
    checksum = asset.get("digest")
    if (asset.get("browser_download_url") != url or not isinstance(checksum, str)
            or not re.fullmatch(r"sha256:[0-9a-f]{64}", checksum)):
        raise ValueError(f"Release {tag} has no verified FrameDiff wheel")

    package_dir = Path(__file__).resolve().parent
    try:
        dist = importlib.metadata.distribution("framediff")
    except importlib.metadata.PackageNotFoundError:
        dist = None
    if dist is None or Path(dist.locate_file("framediff")).resolve() != package_dir:
        raise ValueError("Install a FrameDiff release before using update on a source checkout")
    extras = []
    if all(importlib.util.find_spec(name) for name in ("fastapi", "uvicorn")):
        extras.append("ui")
    if importlib.util.find_spec("playwright"):
        extras.append("web")
    extras = "[" + ",".join(extras) + "]" if extras else ""

    prefix = Path(sys.prefix)
    uv_tool = (prefix / "uv-receipt.toml").is_file()
    # uv records the wheel path for future tool upgrades.
    cache = prefix.parent / ".framediff-releases" if uv_tool else None
    if cache is not None:
        uv = shutil.which("uv")
        if not uv:
            raise ValueError("uv not found on system PATH")
        cache.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=cache) as stage:
        logger.info("Downloading FrameDiff %s", version)
        downloaded = Path(stage) / wheel
        hasher = sha256()
        size = 0
        with urlopen(url, timeout=30) as response, downloaded.open("wb") as output:
            while chunk := response.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_WHEEL_BYTES:
                    raise ValueError("FrameDiff release wheel exceeds the download limit")
                hasher.update(chunk)
                output.write(chunk)
        if "sha256:" + hasher.hexdigest() != checksum:
            raise ValueError(f"FrameDiff wheel checksum does not match release {tag}")
        if uv_tool:
            verified_wheel = cache / wheel
            downloaded.replace(verified_wheel)
            env = os.environ | {"UV_TOOL_DIR": str(prefix.parent)}
            # uv can report its own environment's Python symlink as the base executable.
            interpreter = Path(sys._base_executable).resolve()
            python = (f"{sys.version_info.major}.{sys.version_info.minor}"
                      if interpreter.is_relative_to(prefix.resolve()) else str(interpreter))
            command = [uv, "tool", "install", "--force", "--python", python]
            if importlib.util.find_spec("mcp"):
                command.extend(["--with", "mcp>=1.9,<2"])
            cwd = prefix.parent
        else:
            verified_wheel = downloaded
            env = None
            command = [sys.executable, "-m", "pip", "install", "--upgrade"]
            user_site = site.getusersitepackages()
            if user_site and package_dir.is_relative_to(Path(user_site).resolve()):
                command.append("--user")
            cwd = package_dir.parent
        requirement = f"framediff{extras} @ {verified_wheel.as_uri()}"
        logger.info("Installing FrameDiff %s", version)
        subprocess.run([*command, requirement], env=env, cwd=cwd, stdout=sys.stderr, check=True)
        try:
            with ZipFile(verified_wheel) as archive:
                content = archive.read(f"framediff/{SKILL_PATH}")
        except (BadZipFile, KeyError, OSError):
            skills = {"bundle": {"status": "error", "error": f"Release {tag} is missing the bundled FrameDiff skill"}}
        else:
            skills = sync_skills(content=content)
    setup_completion()
    return dict(previous_version=current, version=version, updated=True, skills=skills)


def setup_completion() -> None:
    shell = login_shell()
    if shell in ("bash", "zsh", "fish"):
        try:
            install_completion(shell)
        except OSError as exc:
            logger.warning("Could not install %s Tab completion: %s", shell, exc)
