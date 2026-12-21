"""Install and update the bundled FrameDiff agent skill."""

from hashlib import sha256
import os
from pathlib import Path
import shutil
from stat import S_ISREG
from tempfile import TemporaryDirectory


AGENTS = ("claude", "codex", "opencode", "antigravity")
SKILL_PATH = "skills/framediff/SKILL.md"
MANAGED = b"\n<!-- framediff-managed-sha256: "
MAX_SKILL_BYTES = 1024 * 1024


def _managed_skill(content: bytes) -> bytes:
    return content + MANAGED + sha256(content).hexdigest().encode("ascii") + b" -->\n"


def _read_skill(path: Path) -> bytes | None:
    try:
        if not S_ISREG(path.lstat().st_mode):
            raise ValueError("Skill path is not a regular file")
        with path.open("rb") as source:
            content = source.read(MAX_SKILL_BYTES + 1)
    except FileNotFoundError:
        return None
    if len(content) > MAX_SKILL_BYTES:
        raise ValueError("Existing skill exceeds the size limit")
    return content


def sync_skills(target: str = "auto", *, content: bytes | None = None) -> dict:
    home = Path.home()
    claude = Path(os.environ.get("CLAUDE_CONFIG_DIR") or home / ".claude").expanduser()
    codex = Path(os.environ.get("CODEX_HOME") or home / ".codex").expanduser()
    config = Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config").expanduser()
    gemini = home / ".gemini"
    targets = {
        "claude": (claude, (claude,), ("claude",)),
        "codex": (home / ".agents", (codex,), ("codex",)),
        "opencode": (config / "opencode", (config / "opencode",), ("opencode",)),
        "antigravity": (gemini / "config", (gemini / "config", gemini / "antigravity", gemini / "antigravity-cli"),
                        ("antigravity", "agy", "antigravity-cli")),
    }
    if content is None:
        content = (Path(__file__).parent / SKILL_PATH).read_bytes()
    bundled = _managed_skill(content)
    result = {}
    for agent, (base, config_dirs, executables) in targets.items():
        path = base / SKILL_PATH
        if target == "auto":
            if not (path.parent.exists() or any(directory.is_dir() for directory in config_dirs)
                    or any(shutil.which(exe) for exe in executables)):
                continue
        elif target not in (agent, "all"):
            continue

        entry = result[agent] = {"path": str(path)}
        try:
            existing = _read_skill(path)
            if existing == bundled:
                entry["status"] = "current"
                continue
            if existing not in (None, content) and existing != _managed_skill(existing.rpartition(MANAGED)[0]):
                raise ValueError("Skill has local changes or was installed outside FrameDiff")
            path.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=path.parent) as stage:
                staged = Path(stage) / path.name
                staged.write_bytes(bundled)
                if existing is None:
                    path.hardlink_to(staged)
                else:
                    if _read_skill(path) != existing:
                        raise ValueError("Skill changed during sync")
                    staged.replace(path)
            entry["status"] = "installed" if existing is None else "updated"
        except (OSError, ValueError) as exc:
            entry.update(status="error", error=str(exc))
    return result
