"""Project adapter interface using the stdin/stdout JSON protocol."""

from __future__ import annotations

import json
import logging
from pathlib import Path
import subprocess
from typing import Any, Dict, List, Optional

from framediff.contracts import AdapterRequest, AdapterResponse, ProjectConfig

logger = logging.getLogger(__name__)


class AdapterError(Exception):
    """Raised when an adapter command execution fails."""
    pass


class AdapterClient:
    """Client for invoking project adapters over subprocess stdin/stdout."""

    def __init__(self, config: ProjectConfig, project_dir: Optional[Path] = None):
        self.config = config
        self.project_dir = (project_dir or Path.cwd()).resolve()

    @property
    def has_adapter(self) -> bool:
        """Check whether an adapter command is configured."""
        return bool(self.config.adapter_command)

    def _resolve_command(self) -> List[str]:
        if not self.config.adapter_command:
            raise AdapterError("No adapter_command specified in project configuration.")

        cmd = list(self.config.adapter_command)
        # If the second argument is a relative script path, resolve it relative to project_dir
        if len(cmd) >= 2 and not Path(cmd[1]).is_absolute():
            cand = self.project_dir / cmd[1]
            if cand.exists():
                cmd[1] = str(cand)
        elif len(cmd) == 1 and not Path(cmd[0]).is_absolute():
            cand = self.project_dir / cmd[0]
            if cand.exists():
                cmd[0] = str(cand)

        return cmd

    def invoke(self, request: AdapterRequest, timeout: Optional[float] = 60.0) -> AdapterResponse:
        """Send a JSON request to the adapter on stdin and parse response from stdout."""
        if not self.has_adapter:
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error="No adapter configured for this project.",
            )

        cmd = self._resolve_command()
        payload = request.model_dump_json()

        try:
            res = subprocess.run(
                cmd,
                input=payload,
                capture_output=True,
                text=True,
                cwd=str(self.project_dir),
                check=False,
                timeout=timeout,
            )
        except subprocess.TimeoutExpired:
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error=f"Adapter process timed out after {timeout} seconds",
            )
        except Exception as e:
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error=f"Failed to execute adapter process: {e}",
            )

        if res.returncode != 0:
            err_msg = res.stderr.strip() or res.stdout.strip() or f"Process exited with status {res.returncode}"
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error=f"Adapter process failed with code {res.returncode}: {err_msg}",
            )

        try:
            resp_data = json.loads(res.stdout)
            resp = AdapterResponse.model_validate(resp_data)
        except Exception as e:
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error=f"Adapter output was not valid JSON: {res.stdout.strip()[:200]} (Error: {e})",
            )

        if resp.schema_version != request.schema_version or resp.operation != request.operation:
            return AdapterResponse(
                ok=False,
                supported=False,
                operation=request.operation,
                error=f"Mismatched adapter response: expected {request.operation!r} (schema {request.schema_version}), got {resp.operation!r} (schema {resp.schema_version})",
            )

        return resp

    def capabilities(self, timeout: Optional[float] = 30.0) -> AdapterResponse:
        """Query supported capabilities of the project adapter."""
        req = AdapterRequest(operation="capabilities")
        return self.invoke(req, timeout=timeout)

    def capture(
        self,
        scenario: str,
        output_dir: Path,
        parameters: Optional[Dict[str, Any]] = None,
        timeout: Optional[float] = 120.0,
    ) -> AdapterResponse:
        """Request the adapter to run a scenario capture and export bundle."""
        req = AdapterRequest(
            operation="capture",
            scenario=scenario,
            output_dir=str(output_dir.resolve()),
            parameters=parameters,
        )
        return self.invoke(req, timeout=timeout)

    def assets(self, timeout: Optional[float] = 60.0) -> AdapterResponse:
        """Request asset list and metadata from the adapter."""
        req = AdapterRequest(
            operation="assets",
            parameters={"asset_roots": self.config.asset_roots},
        )
        return self.invoke(req, timeout=timeout)

    def inspect(
        self,
        object_name: str,
        parameters: Optional[Dict[str, Any]] = None,
        timeout: Optional[float] = 30.0,
    ) -> AdapterResponse:
        """Request runtime object inspection from the adapter."""
        req = AdapterRequest(
            operation="inspect",
            object_name=object_name,
            parameters=parameters,
        )
        return self.invoke(req, timeout=timeout)
