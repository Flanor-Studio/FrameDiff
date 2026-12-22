"""Tests for adapter execution and subprocess protocol."""

from pathlib import Path
from types import SimpleNamespace

import pytest

from framediff import process
from framediff.adapters import AdapterClient
from framediff.contracts import ProjectConfig


def test_adapter_capabilities(mock_project: Path):
    cfg = ProjectConfig(
        project_id="test",
        adapter_command=["python3", "devtools/mock_adapter.py"],
    )
    client = AdapterClient(cfg, project_dir=mock_project)
    assert client.has_adapter is True

    res = client.capabilities()
    assert res.ok is True
    assert res.supported is True
    assert "operations" in res.data
    assert "reward_glow" in res.data["supported_objects"]


def test_adapter_capture(mock_project: Path, tmp_path: Path):
    cfg = ProjectConfig(
        project_id="test",
        adapter_command=["python3", "devtools/mock_adapter.py"],
    )
    client = AdapterClient(cfg, project_dir=mock_project)

    out_dir = tmp_path / "cap_test_output"
    res = client.capture(scenario="reward_popup", output_dir=out_dir)

    assert res.ok is True
    assert (out_dir / "manifest.json").is_file()
    assert (out_dir / "events.jsonl").is_file()
    assert (out_dir / "runtime.json").is_file()


def test_adapter_inspect(mock_project: Path):
    cfg = ProjectConfig(
        project_id="test",
        adapter_command=["python3", "devtools/mock_adapter.py"],
    )
    client = AdapterClient(cfg, project_dir=mock_project)

    # Supported object
    res = client.inspect("reward_glow")
    assert res.ok is True
    assert res.supported is True
    assert res.data["intensity"] == 2.5

    # Explicitly unsupported object
    res_unsupp = client.inspect("unsupported_shader_debug")
    assert res_unsupp.ok is False
    assert res_unsupp.supported is False


@pytest.mark.parametrize("darwin_denies_final_signal", [False, True])
def test_adapter_timeout_terminates_child_process(tmp_path, monkeypatch, darwin_denies_final_signal):
    import os
    import signal
    import sys
    import time

    if os.name != "posix":
        pytest.skip("requires POSIX process groups")
    if darwin_denies_final_signal:
        killpg = os.killpg

        def signal_group(pid, sig):
            if sig == signal.SIGKILL:
                raise PermissionError
            killpg(pid, sig)

        monkeypatch.setattr(process, "sys", SimpleNamespace(platform="darwin"))
        monkeypatch.setattr(process.os, "killpg", signal_group)
    child = "import time; from pathlib import Path; Path('started').touch(); time.sleep(1); Path('orphan').touch()"
    script = f"import subprocess, sys, time; subprocess.Popen([sys.executable, '-c', {child!r}]); time.sleep(10)"
    cfg = ProjectConfig(adapter_command=[sys.executable, "-c", script])
    response = AdapterClient(cfg, tmp_path).capabilities(timeout=0.4)
    assert not response.ok and "timed out" in response.error
    assert (tmp_path / "started").exists()
    time.sleep(1)
    assert not (tmp_path / "orphan").exists()
