import json
import subprocess

from PIL import Image
import pytest

from framediff.cli import create_parser, get_environment
from framediff.history_cli import git_build, run


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def init(repo):
    repo.mkdir()
    git(repo, "init", "-q", "-b", "main")
    git(repo, "config", "user.name", "Test")
    git(repo, "config", "user.email", "test@example.invalid")


def commit(repo, message):
    git(repo, "commit", "--allow-empty", "-qm", message)
    return git(repo, "rev-parse", "HEAD")


@pytest.fixture
def project(tmp_path):
    repo = tmp_path / "producer"
    init(repo)
    (tmp_path / "observer.json").write_text('{"project_id":"demo"}')
    _, config, store, catalog = get_environment(str(tmp_path))
    parser = create_parser()

    def command(*args):
        return run(parser.parse_args([str(arg) for arg in args]), config, store, catalog)

    def apply(**kwargs):
        file = tmp_path / "map.json"
        file.write_text(json.dumps(kwargs))
        return command("history", "apply", file, "--producer-checkout", repo)

    return repo, command, apply


def test_sparse_checkout_inherits_map_tracks_exact_gaps_and_accepts_later_build(project, tmp_path):
    repo, command, apply = project
    old = commit(repo, "Before observation")
    a = commit(repo, "A")
    mark = dict(subject="scene", file="scene.png")
    Image.new("RGB", (4, 4), "red").save(tmp_path / "scene.png")
    first = apply(subjects=[dict(key="scene", kind="screen")], observations=[mark])
    with pytest.raises(ValueError, match="Unknown revision"):
        command("map", "--full", "--rev", old)
    b = commit(repo, "B")
    c = commit(repo, "C")
    Image.new("RGB", (4, 4), "blue").save(tmp_path / "scene.png")
    with pytest.raises(ValueError, match="Unknown or ambiguous"):
        apply(observations=[dict(mark, subject="invalid")])
    assert command("map", "--full", "--rev", "main")["revision"] == a
    with pytest.raises(ValueError, match="Unknown revision"):
        command("map", "--full", "--rev", b)
    marked = apply(submission="candidate", observations=[mark])
    assert apply(submission="candidate", observations=[mark]) == marked
    gap = command("map", "--full", "--rev", b)
    assert gap["revision_data"]["parents"] == [a]
    assert gap["subjects"][0]["match"] == "ancestor"
    assert gap["subjects"][0]["id"] == first["subjects"][0]
    change = command("changes", "scene", "--base", a, "--head", "main")["first_observed_change"]
    assert (change["revision"], change["unobserved_revisions"]) == (c, [b])

    git(repo, "checkout", "-q", "--detach", b)
    apply(build={"build_version": "1.2.3"})
    with pytest.raises(ValueError, match="different build"):
        apply(build={"build_version": "2.0"})
    command("history", "audit")
    assert command("map", "--full", "--rev", b)["revision_data"]["build"] == dict(
        build_version="1.2.3", commit=b, parents=[a], dirty_digest=None)
    assert command("map", "--full", "--rev", "main")["revision"] == c


def test_sparse_merge_uses_declared_map_parent_and_dirty_build_links_clean_base(project):
    repo, command, apply = project
    root = commit(repo, "Root")
    apply(subjects=[dict(key="scene", kind="screen")])
    git(repo, "checkout", "-qb", "feature")
    commit(repo, "Rename")
    apply(subjects=[dict(op="rename", subject="scene", key="feature-scene")])
    feature_tip = commit(repo, "Feature gap")
    git(repo, "checkout", "-q", "main")
    main_tip = commit(repo, "Main gap")
    git(repo, "merge", "--no-ff", "-qm", "Merge feature", "feature")
    merge = git(repo, "rev-parse", "HEAD")
    with pytest.raises(ValueError, match="Select map_parent"):
        apply()
    assert command("map", "--full", "--rev", "main")["revision"] == root
    apply(map_parent=feature_tip)
    merged = command("map", "--full", "--rev", merge)
    assert merged["revision_data"]["parents"] == [main_tip, feature_tip]
    assert merged["subjects"][0]["key"] == "feature-scene"
    b = commit(repo, "Clean gap")
    c = commit(repo, "Clean base")
    (repo / "dirty.txt").write_text("unstaged")
    dirty = apply()
    command("history", "audit")
    assert dirty["revision"].startswith(c + "-dirty-")
    assert command("map", "--full", "--rev", dirty["revision"])["revision_data"]["parents"] == [c]
    assert command("map", "--full", "--rev", c)["revision_data"]["parents"] == [b]
    assert command("map", "--full", "--rev", b)["subjects"][0]["key"] == "feature-scene"


def test_dirty_submodule_contents_change_producer_identity(tmp_path):
    source = tmp_path / "source"
    init(source)
    (source / "tracked").write_text("original")
    git(source, "add", "tracked")
    commit(source, "Source")
    repo = tmp_path / "producer"
    init(repo)
    git(repo, "-c", "protocol.file.allow=always", "submodule", "add", "-q", str(source), "module")
    commit(repo, "Add module")
    sub = repo / "module"

    def dirty():
        return git_build(repo, tmp_path / "artifacts")[0]["dirty_digest"]

    assert dirty() is None
    values = []
    for name in ("tracked", "untracked"):
        for content in ("first", "second"):
            (sub / name).write_text(content)
            values.append(dirty())
        if name == "tracked":
            git(sub, "restore", "tracked")
    assert None not in values
    assert len(set(values)) == 4


def test_reviews_keep_branch_identity_across_shared_unobserved_git_commit(project, tmp_path):
    repo, command, apply = project
    a = commit(repo, "A")
    Image.new("RGB", (4, 4), "red").save(tmp_path / "scene.png")
    mark = dict(subject="scene", file="scene.png")
    first = apply(subjects=[dict(key="scene", kind="screen")], observations=[mark])["observations"][0]

    def review(branch, action, obs, *expected):
        return command("history", "review", branch, a, action, obs, "--reviewer", "test",
                       "--reason", "Verified", "--expected", *expected)["id"]

    def reference(branch, rev):
        return command("history", "approved", branch, "scene", "--variant", '{"viewport":[4,4]}',
                       "--rev", rev)["reference"]["id"]

    main_ref = review("main", "approve", first)
    git(repo, "checkout", "-qb", "feature")
    second = apply(observations=[mark])["observations"][0]
    feature_ref = review("feature", "supersede", second, main_ref)
    git(repo, "checkout", "-q", "main")
    b = commit(repo, "Shared unobserved commit")
    c = commit(repo, "Main tip")
    apply()
    assert reference("main", c) == reference("main", b) == main_ref

    git(repo, "checkout", "-q", "feature")
    git(repo, "merge", "-q", "--ff-only", b)
    f = commit(repo, "Feature tip")
    apply()
    command("history", "audit")
    assert reference("feature", f) == reference("feature", b) == feature_ref
    assert reference("main", c) == main_ref


def test_worktree_digest_skips_embedded_repos_and_symlinked_store(tmp_path):
    repo = tmp_path / "repo"
    init(repo)
    head = commit(repo, "initial")
    init(repo / "embedded")
    commit(repo / "embedded", "nested")
    alias = tmp_path / "alias"
    alias.symlink_to(repo, target_is_directory=True)
    store = repo / ".framediff"
    store.mkdir()
    (store / "catalog.db").write_bytes(b"database")
    build, _ = git_build(alias, store)
    assert build["commit"] == head and build["dirty_digest"] is None


def test_apply_checks_revision_and_accepts_null_build(project):
    repo, _, apply = project
    head = commit(repo, "initial")
    assert apply(build=None)["revision"] == head
    with pytest.raises(ValueError, match="Declared revision differs"):
        apply(revision="unrelated")
