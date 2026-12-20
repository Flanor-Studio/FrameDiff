import json
from pathlib import Path
import subprocess

from PIL import Image
from fastapi.testclient import TestClient
import pytest

from framediff.catalog import Catalog
from framediff.history import VisualHistory
from framediff.history_models import ReviewChange, Submission
from framediff.history_pixels import compare_with_pixels
from framediff.server import create_app
from framediff.store import ArtifactStore


def make_still(path, point=None, value=255, size=(16, 12)):
    image = Image.new("RGB", size)
    if point is not None:
        image.putpixel(point, (value, 0, 0))
    image.save(path, format="PNG")


def test_native_pixel_policies_repeats_and_incompatible_viewports(tmp_path):
    history = VisualHistory(ArtifactStore(tmp_path), Catalog(tmp_path / "catalog.db"), "demo")
    make_still(tmp_path / "base.png")
    make_still(tmp_path / "repeat.png", (3, 5), value=175)
    make_still(tmp_path / "head.png", (5, 6))
    make_still(tmp_path / "wide.png", size=(20, 12))
    region = [3, 4, 5, 6]

    def apply(**data):
        return history.apply(Submission.model_validate(data), tmp_path)

    apply(revision="one", subjects=[dict(key="game", kind="screen")], observations=[
        dict(subject="game", file="repeat.png", run="repeat", region=region),
        dict(subject="game", file="base.png", run="base", region=region)])
    apply(revision="two", parents=["one"], branch="main", observations=[
        dict(subject="game", file="head.png", run="feature", region=region)])
    apply(revision="wide", parents=["two"], observations=[dict(subject="game", file="wide.png")])

    def pixels(head="two", crop=False):
        return compare_with_pixels(history, "game", head, base="one", crop=crop)["pixels"]

    cropped = compare_with_pixels(history, "game", "two", base="one")["pixels"]
    assert cropped["dimensions"] == [5, 6] and cropped["changed_ratio"] == pytest.approx(1 / 30)
    result = pixels()
    assert result["dimensions"] == [16, 12]
    assert result["changed_pixels"] == 1 and result["nominate_for_review"]
    assert result["variation"]["baseline"] == dict(repeats=1, min_changed_ratio=1 / 192, max_changed_ratio=1 / 192)
    assert len(list(history.media.cache.glob("pixels-*.png"))) == 4
    assert pixels("wide")["status"] == "incompatible_viewports"

    apply(revision="two", policies=[dict(subject="game", reason="Known particle area", masks=[[5, 6, 1, 1]],
          channel_tolerance=0, allowed_changed_ratio=0.04)])
    result = pixels(crop=True)
    assert result["dimensions"] == [5, 6] and result["changed_pixels"] == 0
    assert result["global_luminance_ssim"] == pytest.approx(1)
    assert result["masked_pixels"] == 1 and not result["nominate_for_review"]
    assert result["policy"]["reason"] == "Known particle area"
    apply(revision="two", policies=[dict(subject="game", reason="Tolerate isolated particles",
          variant={"viewport": [16, 12]}, channel_tolerance=16, allowed_changed_ratio=0.04)])
    result = pixels(crop=True)
    assert result["changed_pixels"] == 1 and result["compared_pixels"] == 30
    assert not result["nominate_for_review"]
    history.rebuild()
    assert pixels(crop=True) == result


def test_observed_viewport_uses_native_size_and_keeps_the_declaration(tmp_path):
    store = ArtifactStore(tmp_path)
    history = VisualHistory(store, Catalog(tmp_path / "catalog.db"), "demo")
    exif = Image.Exif()
    exif[274] = 6
    Image.new("RGB", (16, 12)).save(tmp_path / "rotated.jpg", exif=exif)
    receipt = history.apply(Submission.model_validate(dict(revision="one", branch="main",
        subjects=[dict(key="game", kind="screen")], observations=[dict(subject="game", file="rotated.jpg",
            variant={"viewport": [1920, 1080]}, region=[1, 12, 3, 4])])), tmp_path)
    obs = history.observation(receipt["observations"][0])
    assert obs["declared_viewport"] == [1920, 1080]
    assert obs["variant"] == {"viewport": [12, 16]}
    image, _ = history.media.frame(obs, 0, crop=True)
    with Image.open(image) as crop:
        assert crop.size == (3, 4)


def test_rotated_video_reports_the_dimensions_used_to_decode_its_frames(tmp_path):
    original = Path(__file__).parent / "fixtures/visual-history/flow.mp4"
    rotated = tmp_path / "rotated.mp4"
    result = subprocess.run(["ffmpeg", "-v", "error", "-display_rotation:v:0", "90", "-i", str(original),
                             "-c", "copy", str(rotated)], capture_output=True, text=True)
    if "Unrecognized option 'display_rotation:v:0'" in result.stderr:
        pytest.skip("Installed FFmpeg cannot author a display matrix")
    assert result.returncode == 0, result.stderr
    store = ArtifactStore(tmp_path)
    history = VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "demo")
    first = history.apply(Submission(revision="base", subjects=[dict(key="game", kind="screen")],
                          observations=[dict(subject="game", file=str(original.resolve()), at_ms=0)]), original.parent)
    second = history.apply(Submission(revision="head", parents=["base"],
                           observations=[dict(subject="game", file="rotated.mp4", at_ms=0)]), tmp_path)
    assert history.observation(first["observations"][0])["variant"]["viewport"] == [96, 64]
    obs = history.observation(second["observations"][0])
    assert obs["variant"]["viewport"] == [64, 96]
    image, _ = history.media.frame(obs, 0)
    with Image.open(image) as frame:
        assert frame.size == (64, 96)
    assert compare_with_pixels(history, "game", "head", base="base")["pixels"]["status"] == "incompatible_viewports"


def test_http_visual_review_and_derived_artifact(tmp_path):
    project = tmp_path / "demo"
    project.mkdir()
    make_still(project / "base.png")
    make_still(project / "head.png", (1, 1))
    store = ArtifactStore(project / ".framediff")
    history = VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "demo")
    first = history.apply(Submission.model_validate(dict(revision="one", branch="main",
        subjects=[dict(key="game", kind="screen")], observations=[dict(subject="game", file="base.png")])), project)
    second = history.apply(Submission.model_validate(dict(revision="two", parents=["one"], branch="feature",
        observations=[dict(subject="game", file="head.png")])), project)

    with TestClient(create_app(project), base_url="http://localhost") as client:
        prefix = "/api/v1/history"
        token = client.get("/api/v1/session").json()["csrf_token"]
        headers = {"X-CSRF-Token": token}
        params = dict(project="demo", branch="main", rev="one")
        one = dict(action="approve", observation=first["observations"][0], reviewer="Reviewer", reason="Release", expected=[])
        response = client.post(prefix + "/review", params=params, json=one, headers=headers)
        assert response.status_code == 200, response.text
        decision = response.json()
        assert client.get(decision["address"]).json() == decision
        stale = client.post(prefix + "/review", params=params, json=one, headers=headers)
        assert stale.status_code == 409
        assert stale.json()["detail"]["expected"] == [] and stale.json()["detail"]["actual"] == [decision["id"]]

        result = client.get(prefix + "/compare", params=dict(project="demo", subject="game",
            head="feature", branch="main", mode="approved"))
        assert result.status_code == 200, result.text
        data = result.json()
        assert data["head"]["exact"]["id"] == second["observations"][0]
        assert data["base"]["exact"]["id"] == first["observations"][0]
        assert data["pixels"]["changed_pixels"] == 1
        assert client.get(data["pixels"]["visuals"]["diff"]).headers["content-type"] == "image/png"
        pointer = client.get(prefix + "/approved", params=dict(project="demo", subject="game", branch="feature",
            variant=json.dumps({"viewport": [16, 12]}))).json()
        assert pointer["status"] == "unapproved"

        # A cached comparison must never make a modified original look approved.
        original = history.media.path(data["base"]["exact"]["media"]["sha256"])
        original.chmod(0o644)
        make_still(original, (2, 2))
        saved = client.get(decision["address"])
        assert saved.json() == decision
        media = prefix + "/observations/" + decision["observation"] + "/media"
        assert client.get(media, params={"project": "demo"}).status_code == 404
        result = client.get(prefix + "/compare", params=dict(project="demo", subject="game",
            head="feature", branch="main", mode="approved"))
        assert result.json()["pixels"]["status"] == "unavailable"
        attempted = ReviewChange(action="supersede", observation=decision["observation"], reviewer="Other",
                                 reason="Verify exact bytes", expected=[decision["id"]])
        response = client.post(prefix + "/review", params=params, json=attempted.model_dump(), headers=headers)
        assert response.status_code == 400 and "published hash" in response.json()["detail"]


def test_changed_regions_merge_diagonal_runs_keep_native_coordinates():
    from framediff.history_regions import changed_regions

    mask = Image.new("L", (6, 4))
    for point in [(0, 0), (1, 1), (2, 1), (2, 2), (5, 0)]:
        mask.putpixel(point, 255)
    assert changed_regions(mask, (4, 9), limit=1) == {
        "total": 2, "truncated": True,
        "items": [{"bounds": [4, 9, 3, 3], "changed_pixels": 4}],
    }
