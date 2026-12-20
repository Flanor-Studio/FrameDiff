"""MCP tool registration and bounded previews without requiring the optional extra."""
import sys
from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from framediff import agent
from framediff.history_reader import HistoryQueryError


def test_mcp_requires_optional_extra(monkeypatch):
    monkeypatch.setitem(sys.modules, "mcp.server.fastmcp", None)
    with pytest.raises(ValueError, match=r"framediff\[mcp\]"):
        agent.serve(Mock())


def test_mcp_status_branch_and_preview_variant(monkeypatch):
    tools = {}

    class Server:
        def __init__(self, _name):
            pass

        def tool(self, name=None):
            def register(function):
                tools[name or function.__name__] = function
                return function
            return register

        def run(self):
            pass

    monkeypatch.setitem(sys.modules, "mcp.server.fastmcp", SimpleNamespace(FastMCP=Server, Image=dict))
    status = Mock(return_value={"branch": "release"})
    monkeypatch.setattr(agent, "compute_status", status)
    reader = Mock()
    agent.serve(reader)
    assert tools["status"](branch="release") == {"branch": "release"}
    status.assert_called_once_with(reader._history, head=None, against=None, variant=None, branch="release")

    reader.evidence.return_value = {"artifacts": [{"id": "preview"}]}
    reader.artifact_bytes.return_value = b"PNG"
    assert tools["preview"]("menu", variant={"locale": "en"}) == {"format": "png", "data": b"PNG"}
    reader.evidence.assert_called_once_with("menu", rev=None, observation=None, variant={"locale": "en"}, format="preview")
    reader.artifact_bytes.side_effect = HistoryQueryError("limit_exceeded", "Preview is too large")
    with pytest.raises(HistoryQueryError, match="too large"):
        tools["preview"]("menu")
