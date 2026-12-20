from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sqlite3

import pytest

from framediff.catalog import Catalog
from framediff.history import VisualHistory
from framediff.history_models import Submission
from framediff.history_review import ReviewChange, ReviewConflict, approved, decision, review, review_queue
from framediff.store import ArtifactStore

FIXTURES = Path(__file__).parent / "fixtures/visual-history"
VARIANT = {"viewport": [96, 64]}


def publish(history, revision, **fields):
    return history.apply(Submission(revision=revision, **fields), FIXTURES)


def observe(history, revision, **fields):
    return publish(history, revision, observations=[dict(subject="game", file="game.png", **fields)])["observations"][0]


@pytest.fixture
def history(tmp_path):
    store = ArtifactStore(tmp_path)
    history = VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "demo")
    publish(history, "a", branch="main", subjects=[dict(kind="screen", key="game")])
    return history


def change(history, branch, revision, observation, action="approve", expected=()):
    return review(history, branch, revision, ReviewChange(action=action, observation=observation,
                  reviewer="tester", reason="Reviewed exact evidence", expected=list(expected)))


def test_shared_revision_scopes_and_explicit_merge_resolution(history):
    one = observe(history, "a")
    first = change(history, "main", "a", one)
    publish(history, "a", branch="feature")
    two = observe(history, "a")
    feature = change(history, "feature", "a", two, "supersede", [first["id"]])
    assert approved(history, "main", "game", VARIANT)["reference"] == first
    publish(history, "b", branch="main", parents=["a"])
    main_obs = observe(history, "b")
    main = change(history, "main", "b", main_obs, "supersede", [first["id"]])
    publish(history, "c", branch="feature", parents=["a"])
    assert approved(history, "feature", "game", VARIANT)["reference"] == feature
    publish(history, "merge", branch="main", parents=["b", "c"], map_parent="b")
    conflict = approved(history, "main", "game", VARIANT)
    assert conflict["status"] == "conflict" and conflict["reference"] is None
    assert set(conflict["expected"]) == {main["id"], feature["id"]}
    assert all(i["status"] == "conflict" for i in review_queue(history, "main")["items"])
    with pytest.raises(ReviewConflict) as exc:
        change(history, "main", "merge", two, "supersede", [main["id"]])
    assert exc.value.detail["actual"] == conflict["expected"]
    resolved = change(history, "main", "merge", two, "supersede", conflict["expected"])
    assert resolved["artifact"] == history.observation(two)["media"]["sha256"]
    assert resolved["address"] != conflict["address"]
    assert approved(history, "main", "game", VARIANT)["reference"] == resolved
    assert approved(history, "main", "game", VARIANT, revision="b")["reference"] == main
    assert approved(history, "feature", "game", VARIANT)["reference"] == feature
    history.rebuild()
    assert approved(history, "main", "game", VARIANT)["reference"] == resolved
    assert decision(history, first["id"]) == first
    assert decision(history, main["id"]) == main


def test_concurrent_cas_returns_winner_and_stale_reference(history):
    original = change(history, "main", "a", observe(history, "a"))
    candidates = [observe(history, "a") for _ in range(2)]

    def approve_one(obs):
        try:
            return change(history, "main", "a", obs, "supersede", [original["id"]])
        except ReviewConflict as err:
            return err.detail

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(approve_one, candidates))
    winner, = [r for r in results if "id" in r]
    stale, = [r for r in results if "code" in r]
    assert stale["expected"] == [original["id"]] and stale["actual"] == [winner["id"]]
    assert {stale["observation"], winner["observation"]} == set(candidates)
    assert history.rebuild()["records"] == 6
    assert approved(history, "main", "game", VARIANT)["reference"] == winner


def test_request_changes_withdrawal_variant_and_legacy_isolation(history):
    first = observe(history, "a")
    second = observe(history, "a", variant={"locale": "FA"})
    publish(history, "a", decisions=[dict(decision="accepted", observation=first, reviewer="old", reason="0.5 review")])
    assert approved(history, "main", "game", VARIANT)["expected"] == []
    current = change(history, "main", "a", first)
    other = change(history, "main", "a", second)
    assert approved(history, "main", "game", {**VARIANT, "locale": "fa"})["reference"] == other
    requested = change(history, "main", "a", first, "request_changes", [current["id"]])
    queue = review_queue(history, "main")
    item, = [i for i in queue["items"] if i["observation"]["id"] == first]
    assert item["decision"] == requested and item["status"] == "request_changes"
    assert item["approved"]["reference"] == current
    withdrawn = change(history, "main", "a", first, "withdraw", [current["id"]])
    state = approved(history, "main", "game", VARIANT)
    assert state["status"] == "withdrawn" and state["reference"] is None
    with pytest.raises(ReviewConflict):
        change(history, "main", "a", first, "approve", [])
    change(history, "main", "a", first, "approve", [withdrawn["id"]])
    publish(history, "b", branch="main", parents=["a"])
    with pytest.raises(ReviewConflict) as error:
        change(history, "main", "a", first, "withdraw", [current["id"]])
    assert error.value.detail["actual_revision"] == "b"
    assert approved(history, "main", "game", {**VARIANT, "locale": "fa"})["reference"] == other


def test_branch_freezes_parent_reviews_and_ignores_unreachable_observations(history):
    original = observe(history, "a")
    first = change(history, "main", "a", original)
    publish(history, "b", branch="feature", parents=["a"])
    feature_obs = observe(history, "b")
    later = change(history, "main", "a", observe(history, "a"), "supersede", [first["id"]])
    assert approved(history, "feature", "game", VARIANT)["reference"] == first
    assert approved(history, "main", "game", VARIANT)["reference"] == later
    assert feature_obs not in {i["observation"]["id"] for i in review_queue(history, "main")["items"]}
    with pytest.raises(ValueError, match="ancestry"):
        change(history, "main", "a", feature_obs, "supersede", [later["id"]])
    publish(history, "merge", branch="main", parents=["a", "b"], map_parent="a")
    assert approved(history, "main", "game", VARIANT)["reference"] == later


def test_missing_original_preserves_immutable_review(history):
    obs = observe(history, "a")
    original = change(history, "main", "a", obs)
    history.media.path(original["artifact"]).unlink()
    assert history.rebuild()["unavailable_observations"] == [obs]
    assert decision(history, original["id"]) == original
    assert approved(history, "main", "game", VARIANT)["reference"] == original
    withdrawn = change(history, "main", "a", obs, "withdraw", [original["id"]])
    history.rebuild()
    assert approved(history, "main", "game", VARIANT)["alternatives"] == [withdrawn]


def test_upgrade_v4_backfills_branch_snapshots_and_preserves_legacy_reviews(tmp_path):
    store = ArtifactStore(tmp_path)
    db = store.base_dir / "catalog.db"
    h = VisualHistory(store, Catalog(db), "demo")
    publish(h, "a", branch="main", subjects=[dict(kind="screen", key="game")])
    obs = observe(h, "a")
    publish(h, "a", decisions=[dict(decision="accepted", observation=obs, reviewer="old", reason="v4")])
    publish(h, "a", branch="feature")
    with sqlite3.connect(db) as conn:
        conn.execute("DELETE FROM schema_version WHERE version>=5")
        for index in ("vh_observations_at_revision", "vh_assignments_by_subject", "vh_links_by_endpoint"):
            conn.execute(f"DROP INDEX {index}")
        for fts in ("vh_subject_search", "vh_note_search", "vh_branch_note_search"):
            for event in ("insert", "delete", "update"):
                conn.execute(f"DROP TRIGGER {fts}_{event}")
            conn.execute(f"DROP TABLE {fts}")
        conn.execute("DROP TABLE vh_record_edges")
        conn.execute("DROP TRIGGER vh_record_tip_insert")
        conn.execute("DROP TRIGGER vh_record_tip_delete")
        conn.execute("DROP TABLE vh_record_tips")
        for table in ("vh_branch_reviews", "vh_review_scopes", "vh_pixel_policies"):
            conn.execute(f"DROP TABLE {table}")
    h = VisualHistory(store, Catalog(db), "demo")
    with sqlite3.connect(db.with_name(db.name + ".pre-v5")) as backup:
        assert backup.execute("SELECT MAX(version) FROM schema_version").fetchone()[0] == 4
    assert approved(h, "main", "game", VARIANT)["status"] == "unapproved"
    feature = change(h, "feature", "a", obs)
    assert approved(h, "main", "game", VARIANT)["status"] == "unapproved"
    h.rebuild()
    assert approved(h, "feature", "game", VARIANT)["reference"] == feature
    with h.catalog._get_connection() as conn:
        assert conn.execute("SELECT count(*) FROM vh_decisions").fetchone()[0] == 1


def test_fast_forward_preserves_independent_decisions_on_target_branch(history):
    first = change(history, "main", "a", observe(history, "a"))
    publish(history, "b", branch="feature", parents=["a"])
    feature = change(history, "feature", "b", observe(history, "b"), "supersede", [first["id"]])
    publish(history, "c", branch="feature", parents=["b"])
    main = change(history, "main", "a", observe(history, "a"), "supersede", [first["id"]])
    publish(history, "c", branch="main")
    state = approved(history, "main", "game", VARIANT)
    assert state["status"] == "conflict"
    assert set(state["expected"]) == {feature["id"], main["id"]}
    assert approved(history, "feature", "game", VARIANT)["reference"] == feature


def test_corrected_assignment_must_match_subject_seen_by_reviewer(history):
    obs = observe(history, "a")
    second = publish(history, "a", subjects=[dict(kind="screen", key="second")])["subjects"][0]
    publish(history, "a", corrections=[dict(observation=obs, subject=second, reason="Corrected assignment")])
    with pytest.raises(ReviewConflict) as stale:
        change(history, "main", "a", obs)
    assert stale.value.detail["code"] == "assignment_conflict" and stale.value.detail["actual_subject"] == second
    d = review(history, "main", "a", ReviewChange(action="approve", observation=obs, subject=second,
               reviewer="tester", reason="Checked corrected assignment", expected=[]))
    assert approved(history, "main", "second", VARIANT)["reference"] == d
    history.rebuild()
    assert decision(history, d["id"]) == d


def test_merge_adopts_subject_identity_and_approval_from_other_parent(history):
    feature = publish(history, "feature-1", branch="feature", parents=["a"], subjects=[
        dict(kind="screen", key="reward"),
        dict(kind="transition", key="claim", source="game", target="reward"),
    ], observations=[dict(subject="reward", file="game.png")])
    reward, claim = feature["subjects"]
    observation, = feature["observations"]
    original = change(history, "feature", "feature-1", observation)
    merge = dict(branch="main", parents=["a", "feature-1"], map_parent="a")
    with pytest.raises(ValueError, match="Adopt or relink"):
        publish(history, "merge", **merge, subjects=[dict(op="adopt", subject=claim, source_revision="feature-1")])
    receipt = publish(history, "merge", **merge, subjects=[
        dict(op="adopt", subject=reward, source_revision="feature-1", key="prize"),
        dict(op="adopt", subject=claim, source_revision="feature-1"),
    ])
    assert receipt["subjects"] == [reward, claim]
    assert approved(history, "main", "prize", VARIANT)["reference"] == original
    history.rebuild()
    assert approved(history, "main", reward, VARIANT)["reference"] == original
    assert history.observation(observation)["subject"] == reward


def test_review_items_page_pins_exact_observations_and_submission(history):
    from framediff.history_reader import HistoryClient, HistoryQueryError

    before = observe(history, "a", run="before")
    reference = change(history, "main", "a", before)
    receipt = publish(history, "b", parents=["a"], branch="main", observations=[
        dict(subject="game", file="game.png", run="one"),
        dict(subject="game", file="game.png", run="two"),
    ])
    reader = HistoryClient.from_history(history)
    page = reader.review_items(branch="main", limit=1, record=receipt["record"])
    item, = page["items"]
    assert item["baseline_decision"] == reference["id"]
    assert item["baseline"]["id"] == before
    assert item["comparison"] == "unchanged"
    next_page = reader.review_items(branch="main", limit=1, record=receipt["record"], cursor=page["next_cursor"])
    assert [item["observation"]["id"], next_page["items"][0]["observation"]["id"]] == receipt["observations"]
    observe(history, "b", run="new")
    with pytest.raises(HistoryQueryError, match="changed"):
        reader.review_items(branch="main", limit=1, record=receipt["record"], cursor=page["next_cursor"])


def test_identical_pixels_at_a_different_event_occurrence_need_review(history):
    from framediff.history_authoring import Policy
    from framediff.history_ci import summarize
    from framediff.history_reader import HistoryClient

    before = observe(history, "a", event="entered", occurrence=0)
    change(history, "main", "a", before)
    receipt = publish(history, "b", parents=["a"], branch="main", observations=[
        dict(subject="game", file="game.png", event="entered", occurrence=1),
    ])
    item, = HistoryClient.from_history(history).review_items(branch="main")["items"]
    assert item["comparison"] == "incompatible"
    assert item["approval_gate"] == "pending"
    result = summarize(history, receipt, {"branch": "main"}, Policy(require_review=True), [])
    assert result["pending_review"] == 1
    assert result["status"] == "policy_failed"


def test_portable_annotations_keep_location_and_deduplicate(history, tmp_path):
    from framediff.history_annotations import annotations
    from framediff.history_pack import export_pack, import_pack

    obs = observe(history, "a")
    approval = change(history, "main", "a", obs)
    note = Submission(revision="a", submission="note-1", annotation={
        "observation": obs, "author": "QA", "text": "HUD edge", "region": [1, 2, 3, 4], "frame": 0,
    })
    saved = history.apply(note, FIXTURES)["annotation"]
    assert history.apply(note, FIXTURES)["annotation"]["id"] == saved["id"]
    history.apply(Submission(revision="a", annotation={
        "observation": obs, "thread": saved["id"], "action": "reply", "author": "Dev", "text": "Confirmed",
    }), FIXTURES)
    with pytest.raises(ValueError, match="outside the native"):
        history.apply(Submission(revision="a", annotation={
            "observation": obs, "author": "QA", "text": "Invalid", "region": [96, 0, 1, 1],
        }), FIXTURES)
    history.rebuild()
    pack = tmp_path / "review.pack"
    export_pack(history, pack)
    store = ArtifactStore(tmp_path / "receiver")
    receiver = VisualHistory(store, Catalog(store.base_dir / "catalog.db"), "demo")
    import_pack(receiver, pack)
    thread = annotations(receiver, obs)
    assert [item["action"] for item in thread] == ["note", "reply"]
    assert thread[0]["original"] == history.observation(obs)["media"]["sha256"]
    assert thread[0]["region"] == [1, 2, 3, 4]
    assert approved(receiver, "main", "game", VARIANT)["reference"]["id"] == approval["id"]


def test_exact_recurrence_mute_excludes_new_values_and_preserves_gate(history, tmp_path):
    from PIL import Image
    from framediff.history_reader import HistoryClient

    before = observe(history, "a")
    change(history, "main", "a", before)
    with Image.open(FIXTURES / "game.png") as source:
        image = source.convert("RGBA")
    for color, name in (((255, 0, 240, 255), "one.png"), ((0, 255, 234, 255), "two.png")):
        image.putpixel((5, 6), color)
        image.save(tmp_path / name)
    absolute = str(tmp_path / "one.png")
    candidate = history.apply(Submission(revision="b", parents=["a"], branch="main", observations=[
        dict(subject="game", file=absolute, run="first"),
        dict(subject="game", file=absolute, run="repeat"),
        dict(subject="game", file=str(tmp_path / "two.png"), run="different"),
    ]), tmp_path)["observations"]
    reader = HistoryClient.from_history(history)
    original = reader.review_items(branch="main")["items"]
    first = original[0]["fingerprint"]
    assert first == original[1]["fingerprint"] != original[2]["fingerprint"]
    for action in ("mute", "unmute"):
        history.apply(Submission(revision="b", annotation={
            "action": action, "observation": candidate[0], "baseline": before, "fingerprint": first,
            "author": "reviewer", "text": "Expected color pair",
        }), tmp_path)
        current = reader.review_items(branch="main")["items"]
        assert [item["mute"] is not None for item in current] == [action == "mute", action == "mute", False]
        assert all(item["approval_gate"] == "pending" for item in current)
    assert approved(history, "main", "game", VARIANT)["reference"]["observation"] == before
