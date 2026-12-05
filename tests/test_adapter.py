"""Tests for adapter execution and subprocess protocol."""

from pathlib import Path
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
