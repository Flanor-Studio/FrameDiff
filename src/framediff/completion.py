"""Install argcomplete scripts in user shell completion directories."""

import os
from pathlib import Path

from argcomplete import shellcode


def login_shell() -> str | None:
    shell = Path(os.environ.get("SHELL") or ("powershell" if os.name == "nt" else "bash")).name
    if shell == "pwsh":
        return "powershell"
    return shell if shell in ("bash", "zsh", "fish", "powershell") else None


def install_completion(shell: str) -> Path:
    home = Path.home()
    if shell == "bash":
        data_home = Path(os.environ.get("XDG_DATA_HOME") or home / ".local/share")
        user_dir = os.environ.get("BASH_COMPLETION_USER_DIR", "").split(os.pathsep, 1)[0]
        target = Path(user_dir or data_home / "bash-completion") / "completions/framediff"
    elif shell == "zsh":
        target = home / ".zfunc/_framediff"
    elif shell == "fish":
        config_home = Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config")
        target = config_home / "fish/completions/framediff.fish"
    else:
        raise ValueError(f"Unsupported shell for automatic completion: {shell}")

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(shellcode(["framediff"], shell=shell), encoding="utf-8")
    return target
