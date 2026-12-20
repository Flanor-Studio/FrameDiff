from io import BytesIO
from pathlib import Path
import json
import subprocess
import sys

from PIL import Image
import pytest

from framediff.history_models import Submission
from framediff.history_reader import HistoryClient, HistoryQueryError
from framediff.history_review import ReviewChange, review

FIXTURE = Path(__file__).parent / "fixtures" / "visual-history"
VARIANT = {"viewport": [96, 64], "locale": "fa-IR"}


@pytest.fixture
def reader(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"phone"}')
    client = HistoryClient(tmp_path)
    history = client._history
    history.apply(Submission(revision="release", branch="main", subjects=[
        dict(kind="screen", key="arena", flow="campaign"),
        dict(kind="effect", key="victory.reveal", label="Victory Reveal", flow="rewards",
             inside=["arena"], aliases=["narrow-screen"]),
    ], observations=[
        dict(subject="victory.reveal", file="flow.mp4", at_ms=0, end_ms=700, event="reward",
             variant={"locale": "fa_IR"}),
        dict(subject="arena", file="game.png", region=[2, 4, 20, 30]),
        dict(subject="arena", file="game.png", region=[2, 4, 20, 30]),
    ]), FIXTURE)
    original = client.history("narrow-screen", rev="main")["items"][0]["id"]
    review(history, "main", "release", ReviewChange(action="approve", observation=original,
           reviewer="QA", reason="Portrait confetti matched the release", expected=[]))
    history.apply(Submission(revision="candidate", parents=["release"], branch="main"), FIXTURE)
    return client


def test_history_pages_and_search(reader):
    first = reader.history("arena", rev="main", limit=1)
    second = reader.history("arena", rev="main", limit=1, cursor=first["next_cursor"])
    assert first["items"][0]["id"] != second["items"][0]["id"]
    assert first["items"][0]["match"] == "ancestor"
    assert second["next_cursor"] is None
    with pytest.raises(HistoryQueryError, match="changed") as exc:
        reader.history("narrow-screen", cursor=first["next_cursor"])
    assert exc.value.code == "stale_cursor"
    assert reader.search("narrow-screen", rev="main")["items"][0]["key"] == "victory.reveal"
    assert reader.search("confetti", rev="main")["items"][0]["matched"] == "review_note"
    assert reader.neighbors("arena", rev="main")["items"][0]["relation"] == "inside"
    assert reader.map(rev="main", flow="rewards")["items"][0]["coverage"] == "missing"
    assert reader.changes(head="main", base="release", flow="rewards")["items"][0]["status"] == "missing"
    assert reader.history("narrow-screen", variant=VARIANT, event="reward")["items"]


def test_missing_candidate_retrieves_the_approved_interval(reader):
    result = reader.evidence("narrow-screen", rev="main", against="approved", variant=VARIANT, format="clip")
    assert result["status"] == "missing_candidate"
    assert result["candidate"]["match"] == "ancestor"
    assert result["approved_reference"]["status"] == "approved"
    assert not result.get("artifact_errors"), result
    artifact = result["artifacts"][0]
    assert artifact["role"] == "approved" and artifact["mime"] == "video/mp4"
    assert artifact["source_start_ms"] == 0 and artifact["source_end_ms"] == 700
    assert artifact["duration_ms"] > 0 and artifact["bytes"] <= result["limits"]["max_bytes"]
    assert reader.artifact_bytes(artifact["id"])[4:8] == b"ftyp"
    assert result["baseline"]["address"].endswith(result["baseline"]["id"])
    result = reader.evidence("narrow-screen", rev="main", against="approved", variant={"locale": "en"})
    assert result["status"] == "missing_candidate"
    assert result["candidate"]["match"] == "alternate_variant"
    assert result["approved_reference"]["status"] == "unapproved"
    missing_event = reader.evidence("narrow-screen", rev="main", event="not-recorded")
    assert missing_event["status"] == "missing_candidate"
    assert missing_event["candidate"] is None
    assert missing_event["address"].startswith("#/map?")


def test_repl_region_bounds_and_cache_follow_source_bytes(reader):
    ids = [o["id"] for o in reader.history("arena", rev="release")["items"]]
    previews = [reader.evidence("arena", rev="release", observation=obs, format="region")["artifacts"][0] for obs in ids]
    assert previews[0]["id"] == previews[1]["id"] and previews[0]["observation"] != previews[1]["observation"]
    assert [previews[0]["width"], previews[0]["height"]] == [20, 30]
    assert reader.artifact_bytes(previews[0]["id"]).startswith(b"\x89PNG")
    assert reader.evidence("arena", rev="release", format="region", max_size=20)["artifact_errors"][0]["code"] == "limit_exceeded"
    assert reader.evidence("arena", rev="release", format="preview", max_bytes=1)["artifact_errors"][0]["code"] == "limit_exceeded"
    sheet = reader.evidence("narrow-screen", rev="release", format="sheet", max_size=40, items=4)["artifacts"][0]
    assert len(sheet["frames"]) == 4 and max(sheet["width"], sheet["height"]) <= 40


def test_rest_cli_sdk_parity(reader, tmp_path):
    pytest.importorskip("fastapi")
    from fastapi.testclient import TestClient
    from framediff.server import create_app

    expected = reader.evidence("arena", rev="release", format="preview", max_size=20)
    with TestClient(create_app(tmp_path), base_url="http://localhost") as http:
        resp = http.get("/api/v1/history/query/evidence",
                        params={"subject": "arena", "rev": "release", "format": "preview", "max_size": 20})
        assert resp.json() == expected
        artifact = http.get(expected["artifacts"][0]["url"])
        assert artifact.content == reader.artifact_bytes(expected["artifacts"][0]["id"])
        assert http.get("/api/v1/history/query/timeline", params={"subject": "unknown"}).json()["detail"]["code"] == "subject_not_found"
    cli = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(tmp_path),
                          "evidence", "arena", "--rev", "release", "--format", "preview", "--max-size", "20"],
                         check=True, capture_output=True)
    assert json.loads(cli.stdout)["data"] == expected


def test_diff_uses_previous_recorded_variant_and_opens_pixel_diff(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"diff-demo"}')
    client = HistoryClient(tmp_path)
    original = Image.new("RGB", (16, 16))
    original.save(tmp_path / "base.png")
    original.paste("red", (0, 0, 4, 4))
    original.save(tmp_path / "red.png")

    def observe(file, locale):
        return dict(subject="settings", file=file, variant={"locale": locale})

    def apply(**kwargs):
        return client._history.apply(Submission(**kwargs), tmp_path)

    apply(revision="release", subjects=[dict(key="settings", kind="screen")], observations=[
        observe("base.png", "en"), observe("base.png", "fa"),
    ])
    apply(revision="gap", parents=["release"], observations=[observe("base.png", "fa")])
    apply(revision="updated", parents=["gap"], branch="main", observations=[
        observe("red.png", "en"), observe("base.png", "fa"), observe("base.png", "de"),
    ])
    first = client.diff(limit=1)
    assert first["items"][0]["status"] == "missing"
    second = client.diff(limit=1, cursor=first["next_cursor"])
    third = client.diff(limit=1, cursor=second["next_cursor"])
    assert third["checked"] == 1 and third["items"] == [] and third["next_cursor"] is None
    expected = client.diff()
    _, changed = expected["items"]
    assert changed["status"] == "changed" and changed["baseline"]["revision"] == "release"
    assert changed["candidate"]["revision"] == "updated" and "pixelView=diff" in changed["address"]

    command = [sys.executable, "-m", "framediff.cli", "--project", str(tmp_path), "diff"]
    cli = subprocess.run(command, check=True, capture_output=True)
    assert json.loads(cli.stdout)["data"] == expected

    from fastapi.testclient import TestClient
    from framediff.server import create_app

    with TestClient(create_app(tmp_path), base_url="http://localhost") as http:
        assert http.get("/api/v1/history/query/diff", params={"head": "main"}).json() == expected
        comparison = http.get("/api/v1/history/compare", params={
            "head": "updated", "mode": "previous", "subject": changed["subject"],
            "variant": changed["candidate"]["variant_key"], "head_observation": changed["candidate"]["id"],
        }).json()
        assert comparison["pixels"]["changed_pixels"] == 16
        pixels = http.get(comparison["pixels"]["visuals"]["diff"])
        assert Image.open(BytesIO(pixels.content)).getbbox() == (0, 0, 4, 4)
    cli = subprocess.run([*command, "settings", "--variant", changed["candidate"]["variant_key"]],
                         check=True, capture_output=True)
    assert json.loads(cli.stdout)["data"] == comparison


def test_review_still_reports_policy_and_writes_one_bounded_comparison(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"review"}')
    client = HistoryClient(tmp_path)
    history = client._history
    base = Image.new("RGB", (96, 64))
    base.save(tmp_path / "base.png")
    base.putpixel((5, 6), (255, 0, 0))
    base.save(tmp_path / "changed.png")

    def apply(**data):
        return history.apply(Submission(**data), tmp_path)

    original = apply(revision="release", branch="main", subjects=[dict(key="settings", kind="screen")],
                     observations=[dict(subject="settings", file="base.png")])["observations"][0]
    approval = review(history, "main", "release", ReviewChange(action="approve", observation=original,
                      reviewer="QA", reason="Approved settings", expected=[]))
    assert client.evidence("settings", rev="main", format="review")["verdict"] == "unchanged"
    apply(revision="candidate", parents=["release"], branch="main")
    missing = client.evidence("settings", rev="main", format="review", variant={"viewport": [96, 64]})
    assert missing["verdict"] == "missing_candidate" and missing["artifacts"] == []
    assert missing["fill_gap"]["subject_key"] == "settings" and missing["baseline"]["id"] == original
    apply(revision="candidate", observations=[dict(subject="settings", file="changed.png")],
          policies=[dict(subject="settings", reason="Ignore animated light", masks=[[5, 6, 1, 1]])])
    passed = client.evidence("settings", rev="main", format="review")
    assert passed["status"] == "changed" and passed["verdict"] == "within_policy"
    assert passed["pixels"]["changed_pixels"] == 0 and passed["artifacts"] == []

    apply(revision="candidate", policies=[dict(subject="settings", reason="Lock the full screen")])
    flagged = client.evidence("settings", rev="main", format="review", max_size=180)
    assert flagged["verdict"] == "needs_review" and flagged["pixels"]["changed_pixels"] == 1
    assert flagged["decision"] == approval["id"]
    sheet, = flagged["artifacts"]
    data = client.artifact_bytes(sheet["id"])
    assert max(Image.open(BytesIO(data)).size) <= 180
    bounded = client.evidence("settings", rev="main", format="review", max_size=180, max_bytes=1)
    assert bounded["verdict"] == "needs_review"
    assert bounded["artifacts"] == [] and bounded["artifact_errors"][0]["code"] == "limit_exceeded"

    from fastapi.testclient import TestClient
    from framediff.server import create_app

    with TestClient(create_app(tmp_path), base_url="http://localhost") as http:
        response = http.get("/api/v1/history/query/evidence",
                            params=dict(subject="settings", rev="main", format="review", max_size=180))
        assert response.json() == flagged
        assert http.get(sheet["url"]).content == data
    output = tmp_path / "review.png"
    command = [sys.executable, "-m", "framediff.cli", "--project", str(tmp_path), "evidence",
               "settings", "--rev", "main", "--format", "review", "--max-size", "180", "--output", str(output)]
    cli = subprocess.run(command, check=True, capture_output=True)
    assert json.loads(cli.stdout)["data"] == dict(flagged, output=str(output))
    assert output.read_bytes() == data
    collision = subprocess.run(command, capture_output=True)
    assert collision.returncode == 1 and json.loads(collision.stdout)["error_details"]["code"] == "output_error"
    assert output.read_bytes() == data

    apply(revision="candidate", policies=[dict(subject="settings", reason="Ignore animated light", masks=[[5, 6, 1, 1]])])
    review(history, "main", "candidate", ReviewChange(action="request_changes",
           observation=flagged["candidate"]["id"], reviewer="QA", reason="Check readability", expected=[approval["id"]]))
    requested = client.evidence("settings", rev="main", format="review")
    assert requested["verdict"] == "request_changes" and requested["pixels"]["within_tolerance"]
    assert requested["review"]["reason"] == "Check readability" and requested["artifacts"]

    apply(revision="candidate", observations=[dict(subject="settings", file="base.png", event="click")])
    mismatched = client.evidence("settings", rev="main", format="review")
    assert mismatched["verdict"] == "incompatible" and mismatched["artifacts"] == []
    history.media.path(history.observation(original)["media"]["sha256"]).unlink()
    unavailable = client.evidence("settings", rev="release", branch="main", format="review")
    assert unavailable["status"] == "unchanged" and unavailable["verdict"] == "unavailable"


def test_review_intervals_show_both_original_timelines(reader):
    reader._history.apply(Submission(revision="candidate", observations=[
        dict(subject="victory.reveal", file="flow.mp4", at_ms=0, end_ms=450, event="reward",
             variant={"locale": "fa_IR"}),
    ]), FIXTURE)
    result = reader.evidence("victory.reveal", rev="main", variant=VARIANT, format="review")
    assert result["verdict"] == "needs_review" and "pixels" not in result
    sheet, = result["artifacts"]
    assert 1 < len(sheet["frames"]["approved"]) <= 3
    assert sheet["frames"]["approved"][-1]["source_ms"] > sheet["frames"]["candidate"][-1]["source_ms"]


def test_cli_map_bounded_default_and_legacy_full_entry_points(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"map_test"}')
    client = HistoryClient(tmp_path)
    h = client._history

    # Create 50 subjects to test bounding beyond 24 items
    subjects = [dict(kind="screen", key=f"screen_{i:02d}", flow="main_flow") for i in range(50)]
    h.apply(Submission(revision="main_rev", branch="main", subjects=subjects), FIXTURE)

    # 1. Default bounded CLI map entry point: pages at 24 items
    cli_bounded = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(tmp_path),
                                 "map", "--rev", "main"], check=True, capture_output=True, text=True)
    bounded_res = json.loads(cli_bounded.stdout)
    assert bounded_res["ok"] is True
    data_b = bounded_res["data"]
    assert data_b["schema_version"] == 1
    assert data_b["limit"] == 24
    assert len(data_b["items"]) == 24
    assert data_b["next_cursor"] is not None

    # Next page via cursor
    cli_page2 = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(tmp_path),
                                "map", "--rev", "main", "--cursor", data_b["next_cursor"]],
                               check=True, capture_output=True, text=True)
    data_b2 = json.loads(cli_page2.stdout)["data"]
    assert len(data_b2["items"]) == 24
    assert data_b2["items"][0]["key"] != data_b["items"][0]["key"]

    # 2. Legacy unbounded CLI map entry point: framediff map --full --rev main
    cli_full = subprocess.run([sys.executable, "-m", "framediff.cli", "--project", str(tmp_path),
                              "map", "--full", "--rev", "main"], check=True, capture_output=True, text=True)
    full_res = json.loads(cli_full.stdout)
    assert full_res["ok"] is True
    data_f = full_res["data"]
    assert "revision_data" in data_f
    assert "subjects" in data_f
    assert len(data_f["subjects"]) == 50


def test_search_review_note_scoped_to_branch_on_shared_commit(tmp_path):
    (tmp_path / "observer.json").write_text('{"project_id":"notes_test"}')
    client = HistoryClient(tmp_path)
    h = client._history

    # Two branches share commit "shared_rev"
    h.apply(Submission(revision="shared_rev", branch="main", subjects=[dict(kind="screen", key="login")],
                       observations=[dict(subject="login", file="game.png")]), FIXTURE)
    obs = client.history("login", rev="main")["items"][0]["id"]
    h.apply(Submission(revision="shared_rev", branch="feature"), FIXTURE)

    # Review with note created ONLY on feature branch
    review(h, "feature", "shared_rev", ReviewChange(action="approve", observation=obs,
           reviewer="feature_qa", reason="FeatureExclusiveApprovalNote", expected=[]))

    # Search on main branch: feature-only review note must NOT surface
    main_search = client.search("FeatureExclusiveApprovalNote", rev="main")
    assert not any(i.get("review_note") and "FeatureExclusiveApprovalNote" in str(i["review_note"])
                   for i in main_search["items"])
    assert len(main_search["items"]) == 0

    # Search on feature branch: review note DOES surface
    feature_search = client.search("FeatureExclusiveApprovalNote", rev="feature")
    assert len(feature_search["items"]) == 1
    assert feature_search["items"][0]["key"] == "login"
    assert feature_search["items"][0]["review_note"]["reason"] == "FeatureExclusiveApprovalNote"


def test_named_event_timeline_filters_events(reader):
    with reader._history.catalog._get_connection() as conn:
        indexes = conn.execute("PRAGMA index_list('vh_observations')")
        assert any(index["name"] == "vh_observations_by_event" for index in indexes)

    items = reader.history("victory.reveal", rev="candidate", event="reward")["items"]
    assert [(item["event"], item["match"]) for item in items] == [("reward", "ancestor")]
    assert reader.history("victory.reveal", rev="candidate", event="not-recorded")["items"] == []

def test_invalid_cursor_positions_return_client_errors(reader, tmp_path):
    from base64 import urlsafe_b64decode, urlsafe_b64encode
    from fastapi.testclient import TestClient
    from framediff.server import create_app

    def corrupt(cursor, after):
        scope, _ = json.loads(urlsafe_b64decode(cursor))
        return urlsafe_b64encode(json.dumps([scope, after]).encode()).decode()

    with TestClient(create_app(tmp_path), base_url="http://localhost") as client:
        for path, params in [
            ("map", {"rev": "main", "limit": 1}),
            ("changes", {"head": "main", "base": "release", "limit": 1}),
        ]:
            endpoint = "/api/v1/history/query/" + path
            cursor = client.get(endpoint, params=params).json()["next_cursor"]
            assert cursor
            for value in ([{}, "subject"], [False, None], [float("inf"), "key"]):
                response = client.get(endpoint, params=params | {"cursor": corrupt(cursor, value)})
                assert response.status_code == 400
                assert response.json()["detail"]["code"] == "invalid_cursor"


def test_subject_search_preserves_keys_with_null_labels(reader):
    from framediff.catalog import Catalog

    history = reader._history
    with history.catalog._get_connection() as conn:
        conn.execute("UPDATE vh_subjects SET data=json_set(data,'$.label',NULL) WHERE key='victory.reveal'")
        conn.execute("DELETE FROM schema_version WHERE version=9")
    Catalog(history.catalog.db_path)
    assert reader.search("victory", rev="main")["items"][0]["key"] == "victory.reveal"
