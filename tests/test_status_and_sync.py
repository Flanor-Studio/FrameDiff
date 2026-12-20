"""Tests for unified status semantics, CLI <-> HTTP approval sync, and live SSE events."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
import threading
import time

from fastapi.testclient import TestClient
from PIL import Image

from framediff import cli
from framediff.history import VisualHistory
from framediff.history_models import Submission
from framediff.init_wizard import run_init
from framediff.server import create_app
from framediff.snapshot import snapshot_path
from framediff.status import approve_subjects, compute_status, retire_subject, store_fingerprint


def _make_png(path: Path, color: tuple[int, int, int], size: tuple[int, int] = (24, 24)) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", size, color).save(path)
    return path


def _run_cli(project: Path, *args: str, expect_code: int = 0) -> subprocess.CompletedProcess:
    proc = subprocess.run(
        [sys.executable, "-m", "framediff.cli", "--project", str(project), *args],
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == expect_code, f"stdout={proc.stdout!r}\nstderr={proc.stderr!r}"
    return proc


def test_status_cli_api_and_verify_agree_across_all_buckets(tmp_path: Path, monkeypatch, capsys):
    run_init(tmp_path, template="folder", source_dir="captures")
    cap_dir = tmp_path / "captures"

    # Rev 1: initial 4 visuals
    _make_png(cap_dir / "pages" / "home.png", (20, 20, 20))
    _make_png(cap_dir / "pages" / "settings.png", (40, 40, 40))
    _make_png(cap_dir / "buttons" / "cta-hover.png", (60, 60, 60))
    _make_png(cap_dir / "effects" / "sparkle.png", (80, 80, 80))

    r1 = json.loads(_run_cli(tmp_path, "snapshot", "--rev", "r1", "--branch", "main", "--json").stdout)["data"]
    assert r1["status"]["counts"]["added"] == 4

    # Approve all at r1
    _run_cli(tmp_path, "approve", "--all", "--branch", "main", "--json")

    # Rev 2:
    # - pages/home: unchanged
    # - buttons/cta-hover: modified (within tolerance after policy)
    # - pages/settings: modified (real change)
    # - effects/sparkle: retired -> removed
    # - overlays/toast: newly added
    # - pages/missing-screen: declared without observation -> missing
    _make_png(cap_dir / "buttons" / "cta-hover.png", (65, 65, 65))
    _make_png(cap_dir / "pages" / "settings.png", (240, 10, 10))
    (cap_dir / "effects" / "sparkle.png").unlink()
    _make_png(cap_dir / "overlays" / "toast.png", (100, 180, 220))

    _run_cli(tmp_path, "snapshot", "--rev", "r2", "--branch", "main", "--retire-missing", "--json")

    # Add pixel policy on buttons/cta-hover and a missing subject on r2
    _, config, store, catalog = cli.get_environment(str(tmp_path))
    history = VisualHistory(store, catalog, config.project_id)
    history.apply(
        Submission(
            revision="r2",
            subjects=[{"op": "create", "key": "pages/missing-screen", "kind": "screen"}],
            policies=[{"subject": "buttons/cta-hover", "channel_tolerance": 10, "reason": "Subtle hover AA"}],
        ),
        tmp_path,
    )

    # 1. Direct Python compute_status
    py_status = compute_status(history, head="r2", against="r1")
    assert py_status["counts"] == {
        "modified": 1,
        "added": 1,
        "removed": 1,
        "missing": 1,
        "attention": 0,
        "within_tolerance": 1,
        "unchanged": 1,
    }

    # 2. CLI `framediff status --against r1 --json`
    cli_status = json.loads(_run_cli(tmp_path, "status", "--head", "r2", "--against", "r1", "--json").stdout)["data"]
    assert cli_status["counts"] == py_status["counts"]
    assert [it["key"] for it in cli_status["items"]] == [it["key"] for it in py_status["items"]]

    # 3. HTTP `GET /api/v1/status`
    app = create_app(tmp_path)
    client = TestClient(app, base_url="http://localhost")
    api_resp = client.get("/api/v1/status", params={"head": "r2", "against": "r1"})
    assert api_resp.status_code == 200
    api_status = api_resp.json()
    assert api_status["counts"] == py_status["counts"]
    assert api_status["state_version"] == py_status["state_version"]

    # 4. `framediff verify --against r1` agrees on changed/new/within_tolerance/unchanged
    ver = json.loads(_run_cli(tmp_path, "verify", "--head", "r2", "--against", "r1", expect_code=2).stdout)["data"]
    assert ver["counts"]["changed"] == py_status["counts"]["modified"]
    assert ver["counts"]["new"] == py_status["counts"]["added"]
    assert ver["counts"]["within_tolerance"] == py_status["counts"]["within_tolerance"]
    assert ver["counts"]["unchanged"] == py_status["counts"]["unchanged"]

    piped = json.loads(_run_cli(tmp_path, "status", "--head", "r2", "--against", "r1").stdout)
    assert piped["schema_version"] == 1 and piped["data"]["counts"] == py_status["counts"]
    import pytest
    monkeypatch.setattr(sys.stdout, "isatty", lambda: True)
    with pytest.raises(SystemExit) as result:
        cli.main(["--project", str(tmp_path), "status", "--head", "r2", "--against", "r1"])
    assert result.value.code == 0
    human_status = capsys.readouterr().out
    assert "Modified (1):" in human_status
    assert "Added (1):" in human_status
    assert "Removed (1):" in human_status
    assert "Within tolerance (1):" in human_status


def test_bidirectional_cli_and_http_approval_and_retire_sync(tmp_path: Path):
    run_init(tmp_path, template="folder", source_dir="captures")
    cap_dir = tmp_path / "captures"
    _make_png(cap_dir / "pages" / "home.png", (10, 20, 30))
    _make_png(cap_dir / "buttons" / "play-hover.png", (30, 120, 30))

    _run_cli(tmp_path, "snapshot", "--json")

    app = create_app(tmp_path)
    client = TestClient(app, base_url="http://localhost")
    session = client.get("/api/v1/session").json()
    token = session["csrf_token"]
    assert session["project"]["capture"]["mode"] == "folder"
    assert session["project"]["capture"]["source_dir"] == "captures"
    headers = {"X-CSRF-Token": token}

    # Initially 2 Added in HTTP status
    st0 = client.get("/api/v1/status").json()
    assert st0["counts"]["added"] == 2
    fp0 = client.get("/api/v1/sync-state").json()["state_version"]

    # Approve via CLI
    _run_cli(tmp_path, "approve", "pages/home", "--json")
    st1 = client.get("/api/v1/status").json()
    fp1 = client.get("/api/v1/sync-state").json()["state_version"]
    assert fp1 != fp0
    assert st1["counts"]["unchanged"] == 1
    assert st1["counts"]["added"] == 1

    # Approve remaining item via HTTP API
    resp_app = client.post(
        "/api/v1/status/approve",
        json={"subjects": ["buttons/play-hover"], "reason": "Looks good in Inspector"},
        headers=headers,
    )
    assert resp_app.status_code == 200
    assert resp_app.json()["status"]["clean"] is True

    # CLI immediately sees clean workspace!
    cli_clean = json.loads(_run_cli(tmp_path, "status", "--json").stdout)["data"]
    assert cli_clean["clean"] is True
    assert cli_clean["counts"]["unchanged"] == 2

    # Edit play-hover, re-snapshot via HTTP POST /api/v1/snapshot job
    _make_png(cap_dir / "buttons" / "play-hover.png", (250, 200, 10))
    snap_resp = client.post("/api/v1/snapshot", json={}, headers=headers)
    assert snap_resp.status_code == 202
    job_id = snap_resp.json()["job_id"]
    for _ in range(50):
        job = client.get(f"/api/v1/jobs/{job_id}").json()["job"]
        if job["status"] in ("succeeded", "failed"):
            break
        time.sleep(0.05)
    assert job["status"] == "succeeded", job

    # Both HTTP and CLI see 1 Modified
    assert client.get("/api/v1/status").json()["counts"]["modified"] == 1
    assert json.loads(_run_cli(tmp_path, "status", "--json").stdout)["data"]["counts"]["modified"] == 1

    # Supersede approval on modified visual via HTTP
    resp_sup = client.post("/api/v1/status/approve", json={"all": True}, headers=headers)
    assert resp_sup.status_code == 200
    assert resp_sup.json()["approved"][0]["action"] == "supersede"
    assert resp_sup.json()["status"]["clean"] is True

    # Retire via HTTP and confirm CLI sees Removed
    resp_ret = client.post("/api/v1/status/retire", json={"subject": "buttons/play-hover"}, headers=headers)
    assert resp_ret.status_code == 200
    cli_after_retire = json.loads(_run_cli(tmp_path, "status", "--json").stdout)["data"]
    assert cli_after_retire["counts"]["removed"] == 1


def test_sse_events_emit_state_changed_on_external_cli_write(tmp_path: Path, monkeypatch):
    run_init(tmp_path, template="folder", source_dir="captures")
    cap_dir = tmp_path / "captures"
    _make_png(cap_dir / "pages" / "home.png", (15, 25, 35))

    app = create_app(tmp_path)
    client = TestClient(app, base_url="http://localhost")

    baseline_read = threading.Event()

    def fingerprint(catalog, store):
        result = store_fingerprint(catalog, store)
        baseline_read.set()
        return result

    monkeypatch.setattr("framediff.server.store_fingerprint", fingerprint)

    def external_write():
        assert baseline_read.wait(5)
        _run_cli(tmp_path, "snapshot", "--json")

    writer = threading.Thread(target=external_write, daemon=True)
    writer.start()

    events: list[tuple[str, dict]] = []
    with client.stream("GET", "/api/v1/events", params={"poll_interval": 0.05, "max_events": 2}) as resp:
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers["content-type"]
        current_event = None
        for line in resp.iter_lines():
            if line.startswith("event: "):
                current_event = line.split("event: ", 1)[1].strip()
            elif line.startswith("data: ") and current_event:
                events.append((current_event, json.loads(line.split("data: ", 1)[1])))
                current_event = None

    writer.join(timeout=5)
    assert len(events) == 2
    assert events[0][0] == "hello"
    assert events[1][0] == "state-changed"
    assert events[1][1]["state_version"] != events[0][1]["state_version"]
    assert events[1][1]["vh_sequence"] > events[0][1]["vh_sequence"]


def test_http_reads_do_not_wait_for_catalog_writer(tmp_path):
    from concurrent.futures import ThreadPoolExecutor

    run_init(tmp_path, template="folder", source_dir="captures")
    _make_png(tmp_path / "captures" / "home.png", (0, 0, 0))
    _run_cli(tmp_path, "snapshot", "--rev", "r1", "--branch", "main", "--json")
    _, _, _, catalog = cli.get_environment(str(tmp_path))
    with TestClient(create_app(tmp_path), base_url="http://localhost") as client, ThreadPoolExecutor(max_workers=1) as pool:
        with catalog.capture_index_rebuild():
            for route in ("/api/v1/history/query/map", "/api/v1/status", "/api/v1/sync-state"):
                response = pool.submit(client.get, route).result(timeout=3)
                assert response.status_code == 200

def test_cli_approves_selected_variant_only(tmp_path):
    run_init(tmp_path)
    _, config, store, catalog = cli.get_environment(str(tmp_path))
    history = VisualHistory(store, catalog, config.project_id)
    _make_png(tmp_path / "menu.png", (80, 90, 100))
    history.apply(Submission(revision="initial", branch="main",
                             subjects=[dict(key="menu", kind="screen")],
                             observations=[dict(subject="menu", file="menu.png", variant={"locale": locale})
                                           for locale in ("en", "fa")]), tmp_path)
    en = json.dumps({"locale": "en", "viewport": [24, 24]})
    fa = json.dumps({"locale": "fa", "viewport": [24, 24]})
    selected = json.loads(_run_cli(tmp_path, "approve", "menu", "--variant", en).stdout)["data"]
    assert len(selected["approved"]) == 1
    assert compute_status(history, branch="main", variant=en)["items"][0]["approved"]
    assert not compute_status(history, branch="main", variant=fa)["items"][0]["approved"]
