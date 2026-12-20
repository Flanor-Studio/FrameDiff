"""Integration tests for FrameDiff Inspector server API, media range requests, security, and reviews."""

import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from framediff.catalog import Catalog
from framediff.contracts import CaptureManifest, GameplayEvent
from framediff.server import create_app
from framediff.store import ArtifactStore


@pytest.fixture
def mock_ui_env(tmp_path: Path, sample_video: Path):
    """Create a configured test project environment with mock capture."""
    proj_dir = tmp_path / "test_project"
    proj_dir.mkdir(parents=True)

    art_dir = proj_dir / ".game-observer"
    art_dir.mkdir(parents=True)

    obs_config = {
        "schema_version": 1,
        "project_id": "test_game",
        "artifact_dir": ".game-observer",
    }
    (proj_dir / "observer.json").write_text(json.dumps(obs_config))

    store = ArtifactStore(base_dir=art_dir)
    catalog = Catalog(art_dir / "catalog.db")

    manifest = CaptureManifest(
        capture_id="cap_test_100",
        project_id="test_game",
        scenario="test_scene",
        resolution=(640, 480),
        frames=[
            {"frame_index": 0, "sim_tick": 0, "sim_time_ms": 0, "encoded_pts_ms": 0},
            {"frame_index": 1, "sim_tick": 3, "sim_time_ms": 50, "encoded_pts_ms": 50},
        ],
    )
    events = [
        GameplayEvent(timestamp_ms=0, event="spawn", sim_tick=0, sim_time_ms=0),
        GameplayEvent(timestamp_ms=500, event="target_hit", sim_tick=30, sim_time_ms=500),
    ]
    runtime = {
        "timestamp_ms": 500,
        "sim_tick": 30,
        "objects": {"player": {"position": {"x": 1, "y": 2, "z": 3}}},
    }

    store.create_capture_bundle(
        capture_id="cap_test_100",
        video_src=sample_video,
        manifest=manifest,
        events=events,
        runtime_data=runtime,
    )

    return proj_dir, store, catalog


def test_session_bootstrap_and_host_validation(mock_ui_env):
    proj_dir, _, _ = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    # 1. Valid host
    res = client.get("/api/v1/session", headers={"Host": "127.0.0.1:8484"})
    assert res.status_code == 200
    data = res.json()
    assert data["ok"] is True
    assert "csrf_token" in data
    assert data["project"]["project_id"] == "test_game"

    # 2. Invalid host rejection (must be loopback only)
    res_bad_host = client.get("/api/v1/session", headers={"Host": "evil.com"})
    assert res_bad_host.status_code == 403
    assert "Loopback only" in res_bad_host.json()["error"]


def test_csrf_protection_and_origin_validation(mock_ui_env):
    proj_dir, _, _ = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    # Get valid CSRF token
    session_data = client.get("/api/v1/session", headers={"Host": "127.0.0.1:8484"}).json()
    csrf_token = session_data["csrf_token"]

    # Mutation without CSRF token must fail with 403
    res_no_csrf = client.post(
        "/api/v1/derivations/frame",
        headers={"Host": "127.0.0.1:8484"},
        json={"capture_id": "cap_test_100", "at_ms": 100},
    )
    assert res_no_csrf.status_code == 403
    assert "X-CSRF-Token" in res_no_csrf.json()["error"]

    # Mutation with invalid Origin must fail with 403
    res_bad_origin = client.post(
        "/api/v1/derivations/frame",
        headers={
            "Host": "127.0.0.1:8484",
            "Origin": "http://malicious-site.com",
            "X-CSRF-Token": csrf_token,
        },
        json={"capture_id": "cap_test_100", "at_ms": 100},
    )
    assert res_bad_origin.status_code == 403
    assert "Cross-origin mutation rejected" in res_bad_origin.json()["error"]

    # Valid mutation succeeds
    res_valid = client.post(
        "/api/v1/derivations/frame",
        headers={
            "Host": "127.0.0.1:8484",
            "Origin": "http://127.0.0.1:8484",
            "X-CSRF-Token": csrf_token,
        },
        json={"capture_id": "cap_test_100", "at_ms": 100},
    )
    assert res_valid.status_code == 200
    assert res_valid.json()["ok"] is True
    assert "artifact" in res_valid.json()


def test_media_range_requests_and_path_traversal(mock_ui_env, tmp_path: Path):
    proj_dir, store, catalog = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    vid_art_id = "cap_test_100_video"

    # 1. Full content media request
    res_full = client.get(f"/api/v1/media/{vid_art_id}", headers={"Host": "127.0.0.1:8484"})
    assert res_full.status_code == 200
    assert res_full.headers["accept-ranges"] == "bytes"
    assert "video/mp4" in res_full.headers["content-type"]
    total_size = len(res_full.content)
    assert total_size > 0

    # 2. HTTP 206 Partial Content byte range request
    res_range = client.get(
        f"/api/v1/media/{vid_art_id}",
        headers={"Host": "127.0.0.1:8484", "Range": "bytes=0-199"},
    )
    assert res_range.status_code == 206
    assert res_range.headers["content-range"] == f"bytes 0-199/{total_size}"
    assert len(res_range.content) == 200

    # 3. Path traversal attack rejection
    # Register an artifact pointing outside the project root
    outside_file = tmp_path / "secret.txt"
    outside_file.write_text("SUPER_SECRET_TOKEN")
    from framediff.contracts import Artifact
    bad_art = Artifact(
        id="bad_traversal_art",
        kind="data",
        path=str(outside_file.resolve()),
    )
    catalog.register_artifact(bad_art)

    res_traversal = client.get("/api/v1/media/bad_traversal_art", headers={"Host": "127.0.0.1:8484"})
    assert res_traversal.status_code == 403
    assert "outside project boundaries" in res_traversal.json()["detail"]


def test_captures_listing_and_detail(mock_ui_env):
    proj_dir, _, _ = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    # List captures
    res = client.get("/api/v1/captures", headers={"Host": "127.0.0.1:8484"})
    assert res.status_code == 200
    data = res.json()
    assert data["ok"] is True
    assert data["total"] == 1
    assert data["captures"][0]["capture_id"] == "cap_test_100"
    assert data["captures"][0]["scenario"] == "test_scene"
    assert data["captures"][0]["review_status"] == "unreviewed"
    assert data["scenarios"] == ["test_scene"]

    # Get capture detail
    res_detail = client.get("/api/v1/captures/cap_test_100", headers={"Host": "127.0.0.1:8484"})
    assert res_detail.status_code == 200
    detail = res_detail.json()["data"]
    assert detail["manifest"]["scenario"] == "test_scene"
    assert len(detail["events"]) == 2
    assert detail["runtime_snapshot_timestamped"] is True
    assert detail["runtime"]["objects"]["player"]["position"]["x"] == 1


def test_crop_derivation_nested_coords_and_operation_history(mock_ui_env):
    proj_dir, _, catalog = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    session_data = client.get("/api/v1/session", headers={"Host": "127.0.0.1:8484"}).json()
    csrf_token = session_data["csrf_token"]
    headers = {
        "Host": "127.0.0.1:8484",
        "Origin": "http://127.0.0.1:8484",
        "X-CSRF-Token": csrf_token,
    }

    # 1. Extract frame
    f_res = client.post(
        "/api/v1/derivations/frame",
        headers=headers,
        json={"capture_id": "cap_test_100", "at_ms": 200},
    ).json()
    assert f_res["ok"] is True
    frame_id = f_res["artifact"]["id"]

    # 2. Crop from frame
    c1_res = client.post(
        "/api/v1/derivations/crop",
        headers=headers,
        json={"frame_ref": frame_id, "rect": [50, 60, 200, 150]},
    ).json()
    assert c1_res["ok"] is True
    crop1 = c1_res["artifact"]
    assert crop1["crop_rect"] == [50, 60, 200, 150]
    assert crop1["source_artifact_id"] == frame_id

    # 3. Nested Crop: crop from crop1 (local 10, 20, 50, 50 should map to 60, 80 in original coordinates)
    c2_res = client.post(
        "/api/v1/derivations/crop",
        headers=headers,
        json={"frame_ref": crop1["id"], "rect": [10, 20, 50, 50]},
    ).json()
    assert c2_res["ok"] is True
    crop2 = c2_res["artifact"]
    assert crop2["crop_rect"] == [60, 80, 50, 50]  # Accumulated original coords
    assert crop2["source_artifact_id"] == crop1["id"]

    # 4. Verify Operation History
    ops_res = client.get("/api/v1/operations", headers={"Host": "127.0.0.1:8484"})
    assert ops_res.status_code == 200
    ops = ops_res.json()["operations"]
    crop_ops = [op for op in ops if op["name"] == "crop_image"]
    assert len(crop_ops) >= 2
    assert crop_ops[0]["caller"] == "ui"
    assert crop_ops[0]["status"] == "succeeded"


def test_reviews_persistence_and_revision_history(mock_ui_env):
    proj_dir, _, _ = mock_ui_env
    app = create_app(proj_dir)
    client = TestClient(app, base_url="http://127.0.0.1:8484")

    session_data = client.get("/api/v1/session", headers={"Host": "127.0.0.1:8484"}).json()
    csrf_token = session_data["csrf_token"]
    headers = {
        "Host": "127.0.0.1:8484",
        "Origin": "http://127.0.0.1:8484",
        "X-CSRF-Token": csrf_token,
    }

    # 1. Post initial review
    rev_payload = {
        "review_id": "rev_cap_test_100",
        "target_type": "capture",
        "target_id": "cap_test_100",
        "reviewer": "flanor",
        "decision": "needs_work",
        "observations": "Water ripple reflection is slightly misaligned at tick 30.",
        "hypotheses": "Shader normal mapping phase difference.",
        "limitations": "Only tested at 640x480 resolution.",
    }
    res = client.post("/api/v1/reviews", headers=headers, json=rev_payload)
    assert res.status_code == 200
    rev1 = res.json()["review"]
    assert rev1["decision"] == "needs_work"
    assert len(rev1["revisions"]) == 1
    rejected = client.get("/api/v1/captures?review_status=needs_work", headers=headers).json()
    assert rejected["total"] == 1
    assert rejected["captures"][0]["review_status"] == "needs_work"

    # 2. Update a review after another reviewer records a separate verdict.
    second = dict(rev_payload, review_id="rev_second_reviewer", reviewer="second reviewer")
    assert client.post("/api/v1/reviews", headers=headers, json=second).status_code == 200
    rev_payload["decision"] = "accepted"
    rev_payload["observations"] = "Fixed shader and verified correct reflection."
    res2 = client.post("/api/v1/reviews", headers=headers, json=rev_payload)
    assert res2.status_code == 200
    rev2 = res2.json()["review"]
    assert rev2["decision"] == "accepted"
    assert len(rev2["revisions"]) == 2
    assert rev2["revisions"][0]["decision"] == "needs_work"
    assert rev2["revisions"][1]["decision"] == "accepted"

    # 3. Retrieve review via GET
    get_res = client.get("/api/v1/reviews/rev_cap_test_100", headers={"Host": "127.0.0.1:8484"})
    assert get_res.status_code == 200
    assert get_res.json()["review"]["decision"] == "accepted"

    # A review on a different target type cannot change the capture verdict.
    other = dict(rev_payload, review_id="rev_artifact", target_type="artifact", decision="needs_work")
    assert client.post("/api/v1/reviews", headers=headers, json=other).status_code == 200
    accepted = client.get("/api/v1/captures?review_status=accepted", headers=headers).json()
    assert accepted["total"] == 1
    assert accepted["captures"][0]["review_status"] == "accepted"
    for status in ("needs_work", "unreviewed"):
        filtered = client.get(f"/api/v1/captures?review_status={status}", headers=headers).json()
        assert filtered["total"] == 0
        assert filtered["scenarios"] == ["test_scene"]


def _mutation_client(proj_dir):
    client = TestClient(create_app(proj_dir), base_url="http://127.0.0.1:8484")
    token = client.get("/api/v1/session").json()["csrf_token"]
    return client, {"Origin": "http://127.0.0.1:8484", "X-CSRF-Token": token}


def test_ui_route_never_serves_files_outside_ui_dist(mock_ui_env):
    proj_dir, _, _ = mock_ui_env
    client = TestClient(create_app(proj_dir), base_url="http://127.0.0.1:8484")
    index = client.get("/").text
    for path in ("http://127.0.0.1:8484//etc/passwd", "/%2e%2e/server.py", "/..%2Fserver.py"):
        res = client.get(path)
        assert res.status_code == 200 and res.text == index, path
    assert client.get("/api/v1/does-not-exist").status_code == 404
    assert client.get("/assets/does-not-exist.js").status_code == 404


def test_ui_crop_rejects_host_paths(mock_ui_env, tmp_path):
    proj_dir, _, catalog = mock_ui_env
    from PIL import Image
    secret = tmp_path / "secret.png"
    Image.new("RGB", (8, 8)).save(secret)
    client, headers = _mutation_client(proj_dir)
    res = client.post("/api/v1/derivations/crop", headers=headers,
                      json={"frame_ref": str(secret), "rect": [0, 0, 4, 4]})
    assert res.status_code == 400
    assert res.json()["detail"]["code"] == "artifact_not_found"


def test_snapshot_api_confined_to_project_root(mock_ui_env, tmp_path):
    proj_dir, _, _ = mock_ui_env
    client, headers = _mutation_client(proj_dir)
    for path in (str(tmp_path), "../", "/etc"):
        res = client.post("/api/v1/snapshot", headers=headers, json={"path": path})
        assert res.status_code == 403, path


def test_invalid_review_is_rejected_without_poisoning_catalog(mock_ui_env):
    proj_dir, _, catalog = mock_ui_env
    client, headers = _mutation_client(proj_dir)
    bad = {"target_type": "capture", "target_id": "cap_test_100", "reviewer": "x", "decision": "lgtm"}
    assert client.post("/api/v1/reviews", headers=headers, json=bad).status_code == 422
    with pytest.raises(ValueError):
        catalog.save_review(review_id="r1", target_type="bogus", target_id="t", reviewer="x", decision="accepted")
    assert client.get("/api/v1/reviews").status_code == 200
    assert client.get("/api/v1/reviews").json()["reviews"] == []

@pytest.mark.parametrize("endpoint", ["/api/v1/media/range-test", "/api/v1/history/artifacts/range-test"])
def test_range_matrix(tmp_path, monkeypatch, endpoint):
    from framediff.contracts import Artifact

    (tmp_path / "framediff.json").write_text("{}")
    app = create_app(tmp_path)
    path = tmp_path / "clip.mp4"
    data = bytes(range(250))
    path.write_bytes(data)
    Catalog(tmp_path / ".framediff" / "catalog.db").register_artifact(
        Artifact(id="range-test", path=str(path), kind="video")
    )
    monkeypatch.setattr("framediff.history_routes.query_artifact", lambda *_: (path, {"mime": "video/mp4"}))
    with TestClient(app, base_url="http://localhost") as client:
        for header, expected, interval in [
            ("bytes=100-", data[100:], "100-249"),
            ("bytes=-100", data[-100:], "150-249"),
            ("Bytes=0-0", data[:1], "0-0"),
            ("bytes=248-999", data[-2:], "248-249"),
        ]:
            response = client.get(endpoint, headers={"Range": header})
            assert response.status_code == 206
            assert response.content == expected
            assert response.headers["content-range"] == f"bytes {interval}/250"
        assert client.get(endpoint, headers={"Range": "bytes=250-"}).status_code == 416
        for invalid in ("bytes=20-10", "bytes=1-9extra", "wrong"):
            assert client.get(endpoint, headers={"Range": invalid}).status_code == 400
        multipart = client.get(endpoint, headers={"Range": "bytes=0-10,20-30"})
        assert multipart.status_code == 206
        assert multipart.headers["content-type"].startswith("multipart/byteranges;")
        assert b"bytes 0-10/250" in multipart.content and b"bytes 20-30/250" in multipart.content

        head = client.head(endpoint)
        assert head.status_code == 200 and head.content == b""
        assert head.headers["accept-ranges"] == "bytes"
        assert head.headers["content-length"] == "250"
        assert head.headers["etag"] and head.headers["last-modified"]
        head = client.head(endpoint, headers={"Range": "bytes=-10"})
        assert head.status_code == 206 and head.content == b""
        assert head.headers["content-length"] == "10"
        path.write_bytes(b"")
        assert client.get(endpoint).content == b""
        assert client.get(endpoint, headers={"Range": "bytes=0-"}).status_code == 416


def test_ipv6_and_exact_browser_origin(tmp_path):
    (tmp_path / "framediff.json").write_text("{}")
    with TestClient(create_app(tmp_path), base_url="http://[::1]:8484") as client:
        token = client.get("/api/v1/session").json()["csrf_token"]
        path = "/api/v1/status/approve"
        for header, source in [
            ("Origin", "http://localhost.evil.com"),
            ("Origin", "http://[::1]:8485"),
            ("Referer", "http://127.0.0.1.evil.com/inspector"),
            ("Origin", "null"),
        ]:
            response = client.post(path, headers={header: source, "X-CSRF-Token": token}, json={})
            assert response.status_code == 403
        assert client.post(path, headers={"Origin": "http://[::1]:8484", "X-CSRF-Token": token},
                           json={}).status_code == 400
        assert client.get("/api/v1/session", headers={"Host": "testserver"}).status_code == 403
        assert client.get("/api/v1/captures", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 403
        for path in ("/api/v1/history/compare", "/api/v1/history/query/evidence",
                     "/api/v1/history/observations/example/thumbnail"):
            assert client.get(path, headers={"Sec-Fetch-Site": "same-site"}).status_code == 403
        assert client.post("/api/v1/inspect?scope=live").json()["code"] == "invalid_csrf"
        assert client.get("/api/v1/inspect?scope=live").status_code in (404, 405)


def test_recorded_inspection_requires_post(mock_ui_env):
    project, _, catalog = mock_ui_env
    with TestClient(create_app(project), base_url="http://localhost") as client:
        token = client.get("/api/v1/session").json()["csrf_token"]
        response = client.post("/api/v1/inspect", params={"capture_id": "cap_test_100", "object_name": "player"},
                               headers={"X-CSRF-Token": token})
        assert response.status_code == 200
        assert response.json()["data"]["details"]["position"]["x"] == 1
        assert catalog.list_operations()[0].status == "succeeded"
        assert client.get("/api/v1/captures/invalid!/runtime").status_code == 400
        assert client.get("/api/v1/media/invalid!_video").status_code == 400
