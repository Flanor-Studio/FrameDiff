"""CLI entry points for visual history."""

import hashlib
import json
from pathlib import Path
import subprocess

from .history import VisualHistory
from .history_models import Mark, Submission
from .history_query import resolve
from .history_reader import DEFAULT_ITEMS, HistoryClient


def add_parsers(commands):
    record = commands.add_parser("record", help="Capture a user-selected desktop target")
    record.add_argument("--capabilities", action="store_true")
    record.add_argument("--rev")
    record.add_argument("--provider", choices=["auto", "wayland", "x11"], default="auto")
    record.add_argument("--target", choices=["window", "monitor", "screen"], default="window")
    record.add_argument("--display", help="X11 display and screen (defaults to DISPLAY)")
    record.add_argument("--window-id", help="X11 window ID in decimal or hexadecimal")
    record.add_argument("--monitor", help="X11 monitor name from --capabilities")
    record.add_argument("--still", metavar="SUBJECT", help="Publish one native PNG for this subject and exit")
    history = commands.add_parser("history", help="Author and reopen revision-scoped visual evidence")
    actions = history.add_subparsers(dest="action", required=True)
    apply = actions.add_parser("apply", help="Publish a visual map submission")
    apply.add_argument("file", type=Path)
    apply.add_argument("--producer-checkout", type=Path, help="Record Git identity of the checkout used to produce this build")
    show = actions.add_parser("show", help="Resolve a subject by immutable ID, key or alias")
    show.add_argument("subject")
    show.add_argument("--branch", help="Use this branch's review decisions")
    evidence = actions.add_parser("observation", help="Resolve one immutable observation ID")
    evidence.add_argument("observation_id")
    evidence.add_argument("--project-id")
    actions.add_parser("migrate", help="Index legacy bundles and write the unassigned inbox report")
    actions.add_parser("audit", help="Verify portable history and rebuild its index")
    changes = commands.add_parser("changes", help="Compare a subject across revisions or against an approved reference")
    changes.add_argument("subject", nargs="?")
    changes.add_argument("--head")
    changes.add_argument("--head-observation", help="Select an exact candidate observation at the head revision")
    target = changes.add_mutually_exclusive_group()
    target.add_argument("--base")
    target.add_argument("--merge-base", metavar="OTHER_REVISION")
    target.add_argument("--against-approved", metavar="BRANCH")
    changes.add_argument("--variant", help="Exact observed dimensions as a JSON object")
    crop_mode = changes.add_mutually_exclusive_group()
    crop_mode.add_argument("--crop", action="store_true", default=None, help="Compare the common marked region at native scale")
    crop_mode.add_argument("--full-frame", dest="crop", action="store_false", help="Compare the full native viewport")
    changes.add_argument("--flow", help="List branch changes in a named flow")
    diff = commands.add_parser("diff", help="Inspect pixel diff, SSIM, or motion timing for changed items")
    diff.add_argument("subject", nargs="?")
    diff.add_argument("--head", help="Revision or reference (defaults to the latest indexed revision)")
    diff.add_argument("--variant", help="Exact observed dimensions as a JSON object")
    diff.add_argument("--human", action="store_true", help="Print a concise human-readable diff summary")
    regression = actions.add_parser("slowdown", help="Locate the first sampled onset delay along map ancestry")
    regression.add_argument("subject")
    regression.add_argument("--base", required=True)
    regression.add_argument("--head")
    regression.add_argument("--event", required=True)
    regression.add_argument("--occurrence", type=int, default=0)
    regression.add_argument("--threshold-ms", required=True, type=float)
    regression.add_argument("--variant")
    motion = actions.add_parser("motion", help="Compare two intervals aligned by a common event or manual anchors")
    motion.add_argument("before")
    motion.add_argument("after")
    motion.add_argument("--event")
    motion.add_argument("--trajectory", action="store_true", help="Sample the centroid of changed pixels")
    motion.add_argument("--occurrence", type=int, default=0)
    motion.add_argument("--before-anchor-ms", type=float)
    motion.add_argument("--after-anchor-ms", type=float)
    motion.add_argument("--manual-label")
    motion.add_argument("--max-gap-ms", type=float)
    approved = actions.add_parser("approved", help="Resolve the current approved evidence or its alternatives")
    approved.add_argument("branch")
    approved.add_argument("subject")
    approved.add_argument("--variant", required=True)
    queue = actions.add_parser("review-queue", help="List evidence to review at a branch revision")
    queue.add_argument("branch")
    items = actions.add_parser("review-items", help="Page the exact evidence at a branch revision")
    items.add_argument("branch")
    items.add_argument("--rev")
    items.add_argument("--variant")
    items.add_argument("--text")
    items.add_argument("--record")
    items.add_argument("--observation")
    items.add_argument("--project-id")
    items.add_argument("--limit", type=int)
    items.add_argument("--cursor")
    for reader in (approved, queue):
        reader.add_argument("--rev")
    decision = actions.add_parser("decision", help="Read an immutable branch review decision")
    decision.add_argument("decision_id")
    review = actions.add_parser("review", help="Record a branch-scoped decision with a compare-and-swap check")
    review.add_argument("branch")
    review.add_argument("revision")
    review.add_argument("action_name", choices=["approve", "request_changes", "supersede", "withdraw"])
    review.add_argument("observation")
    review.add_argument("--subject", help="Immutable subject ID shown at review time (required for reassigned evidence)")
    review.add_argument("--reviewer", required=True)
    review.add_argument("--reason", required=True)
    review.add_argument("--expected", nargs="*", required=True, metavar="DECISION_ID",
                        help="IDs returned by approved. Pass the flag alone when the list is empty.")
    for command in (changes, diff, motion, approved, queue, decision, review):
        command.add_argument("--project-id")
    map_cmd = commands.add_parser("map", help="Resolve the visual map at a revision")
    for parser in (map_cmd, show):
        parser.add_argument("--rev")
        parser.add_argument("--variant", help="Exact observed dimensions as a JSON object")
        parser.add_argument("--project-id")
    map_cmd.add_argument("--flow")
    map_cmd.add_argument("--full", action="store_true", help="Preserve the legacy unbounded map schema")
    search = commands.add_parser("search", aliases=["find"], help="Find subjects by labels, aliases or review notes")
    search.add_argument("text")
    search.add_argument("--flow")
    neighbors = commands.add_parser("neighbors", help="List relationships around a visual subject")
    timeline = actions.add_parser("timeline", help="Read a paginated subject timeline")
    timeline.add_argument("--variant")
    timeline.add_argument("--event")
    for reader in (neighbors, timeline):
        reader.add_argument("subject")
    for reader in (search, neighbors, timeline):
        reader.add_argument("--rev")
        reader.add_argument("--project-id")
    for reader in (map_cmd, search, neighbors, timeline, changes, diff):
        reader.add_argument("--limit", type=int)
        reader.add_argument("--cursor")
    from .history_previews import FORMATS, MAX_BYTES
    bounded = commands.add_parser("evidence", help="Resolve exact evidence and request bounded visual media")
    bounded.add_argument("subject")
    bounded.add_argument("--rev")
    bounded.add_argument("--variant", help="Exact observed dimensions as a JSON object")
    bounded.add_argument("--project-id")
    bounded.add_argument("--branch")
    bounded.add_argument("--against", choices=["approved"])
    bounded.add_argument("--format", choices=FORMATS, default="metadata")
    bounded.add_argument("--observation")
    bounded.add_argument("--event")
    bounded.add_argument("--frame", type=int)
    bounded.add_argument("--offset-ms", type=float, default=0)
    bounded.add_argument("--max-bytes", type=int, default=MAX_BYTES)
    bounded.add_argument("--max-size", type=int, default=720)
    bounded.add_argument("--items", type=int, default=6)
    bounded.add_argument("--output", type=Path, help="Save a flagged review PNG to a new file")
    artifact = actions.add_parser("artifact", help="Save a bounded derived artifact to a new file")
    artifact.add_argument("artifact_id")
    artifact.add_argument("--output", required=True, type=Path)
    artifact.add_argument("--project-id")
    from .history_authoring_cli import add_parsers as add_authoring
    from .history_maintenance import add_parsers as add_maintenance
    add_authoring(actions)
    add_maintenance(actions)
    observe = commands.add_parser("observe", help="Mark a still, a frame or an interval of a recording")
    observe.add_argument("subject")
    source = observe.add_mutually_exclusive_group(required=True)
    source.add_argument("--file", type=Path)
    source.add_argument("--capture")
    observe.add_argument("--rev", required=True)
    observe.add_argument("--at-ms", type=float)
    observe.add_argument("--end-ms", type=float)
    observe.add_argument("--region", type=int, nargs=4, metavar=("X", "Y", "WIDTH", "HEIGHT"))
    observe.add_argument("--variant", type=json.loads)
    observe.add_argument("--event", help="Recorded name of the event associated with the mark")
    observe.add_argument("--occurrence", type=int)
    observe.add_argument("--run")
    observe.add_argument("--setup")
    observe.add_argument("--submission")


def git(checkout, *args):
    return subprocess.run(["git", "-C", str(checkout), *args], check=True,
                          capture_output=True, timeout=60).stdout


def working_tree_digest(checkout, artifact_dir, head):
    checkout, artifact_dir = Path(checkout).resolve(), Path(artifact_dir).resolve()
    changes = git(checkout, "diff", "--binary", "--no-ext-diff", "--no-textconv",
                  "--ignore-submodules=none", "--submodule=short", head)
    dirty = hashlib.sha256(changes)
    files = git(checkout, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0")
    untracked = False
    for name in sorted(filter(None, files)):
        path = checkout / name.decode(errors="surrogateescape")
        if path.is_relative_to(artifact_dir) or (not path.is_symlink() and not path.is_file()):
            continue
        contents = path.readlink().as_posix().encode(errors="surrogateescape") if path.is_symlink() else path.read_bytes()
        dirty.update(name + b"\0" + hashlib.sha256(contents).digest())
        untracked = True
    if changes:
        entries = git(checkout, "diff", "--raw", "-z", "--no-renames", "--ignore-submodules=none", head).split(b"\0")
        for header, name in zip(entries[::2], entries[1::2]):
            if header.split()[1] != b"160000":
                continue
            child = checkout / name.decode(errors="surrogateescape")
            if (child / ".git").exists():
                nested = working_tree_digest(child, artifact_dir, "HEAD")
                if nested:
                    dirty.update(b"submodule\0" + name + b"\0" + bytes.fromhex(nested))
    return dirty.hexdigest() if changes or untracked else None


def git_build(checkout, artifact_dir):
    checkout = Path(git(checkout, "rev-parse", "--show-toplevel").decode().strip())
    head, *parents = git(checkout, "rev-list", "--parents", "-n", "1", "HEAD").decode().strip().split()
    branch = git(checkout, "branch", "--show-current").decode().strip() or None
    return dict(commit=head, parents=parents, dirty_digest=working_tree_digest(checkout, artifact_dir, head)), branch


def git_ancestors(checkout, build, submission, indexed):
    """Yield only unindexed Git commits on paths connecting the submission to an indexed revision."""
    commit = build["commit"]
    dirty = build["dirty_digest"]
    git_parents = [commit] if dirty else build["parents"]
    roots = [p for p in git_parents if p in (submission.parents or []) and p not in indexed]
    if not roots or submission.revision in indexed:
        return
    graph = {}
    if indexed:
        output = git(checkout, "rev-list", "--parents", "--reverse", "--topo-order", *roots)
        for line in output.decode().splitlines():
            rev, *parents = line.split()
            if rev not in indexed and any(p in indexed or p in graph for p in parents):
                graph[rev] = parents
    if dirty and commit in roots:
        # A dirty build always has its clean base, even on a project's first import.
        graph[commit] = build["parents"]
    needed = set()
    pending = roots.copy()
    while pending:
        rev = pending.pop()
        if rev in graph and rev not in needed:
            needed.add(rev)
            pending.extend(graph[rev])
    for rev, parents in graph.items():
        if rev in needed:
            mapped = next((p for p in parents if p in indexed or p in needed), next(iter(parents), None))
            yield Submission(revision=rev, parents=parents, map_parent=mapped,
                             build=dict(commit=rev, parents=parents, dirty_digest=None))


def run(args, config, store, catalog):
    if args.command == "record":
        from .recorder import record
        return record(args, config, store, catalog)
    history = VisualHistory(store, catalog, getattr(args, "project_id", None) or config.project_id)
    from .history_authoring_cli import ACTIONS, run as run_authoring
    from .history_maintenance import run_maintenance
    from .history_reader import HistoryQueryError
    action = getattr(args, "action", None)
    if action in ACTIONS:
        return run_authoring(args, history)
    if action in ("pack-export", "pack-import", "backup", "retention", "verify"):
        return run_maintenance(args, history)
    reader = HistoryClient.from_history(history)
    page = {"limit": DEFAULT_ITEMS if args.limit is None else args.limit, "cursor": args.cursor} if hasattr(args, "limit") else {}
    if args.command == "find":
        return reader.find(args.text, rev=args.rev, flow=args.flow, **page)
    if args.command == "search":
        return reader.search(args.text, rev=args.rev, flow=args.flow, **page)
    if args.command == "neighbors":
        return reader.neighbors(args.subject, rev=args.rev, **page)
    if action == "timeline":
        return reader.history(args.subject, rev=args.rev, variant=args.variant, event=args.event, **page)
    if action == "review-items":
        return reader.review_items(branch=args.branch, rev=args.rev, variant=args.variant, text=args.text,
                                   record=args.record, observation=args.observation, **page)
    if args.command == "evidence":
        if args.output and args.format != "review":
            raise HistoryQueryError("invalid_format", "--output requires --format review")
        result = reader.evidence(args.subject, rev=args.rev, variant=args.variant, branch=args.branch, against=args.against,
                                 format=args.format, observation=args.observation, event=args.event, frame=args.frame,
                                 offset_ms=args.offset_ms, max_bytes=args.max_bytes, max_size=args.max_size, items=args.items)
        if args.output and result["artifacts"]:
            data = reader.artifact_bytes(result["artifacts"][0]["id"])
            try:
                with args.output.open("xb") as stream:
                    stream.write(data)
            except OSError as exc:
                raise HistoryQueryError("output_error", str(exc)) from exc
            result["output"] = str(args.output)
        return result
    if action == "artifact":
        data = reader.artifact_bytes(args.artifact_id)
        with args.output.open("xb") as stream:
            stream.write(data)
        return dict(id=args.artifact_id, bytes=len(data), output=str(args.output))
    if args.command == "map":
        if getattr(args, "full", False):
            return resolve(history, args.rev, args.variant, getattr(args, "subject", None), getattr(args, "branch", None))
        return reader.map(rev=args.rev, variant=args.variant, flow=args.flow, **page)
    if args.command in ("changes", "diff"):
        from .history_pixels import compare_with_pixels

        if args.command == "diff" or not (args.base or args.merge_base or args.against_approved):
            if args.command == "changes" and (args.flow or args.head_observation or args.crop is not None):
                raise HistoryQueryError("invalid_query", "Select a comparison target for these options")
            if not args.subject:
                return reader.diff(head=args.head, variant=args.variant, compact=args.command == "changes", **page)
            if args.limit is not None or args.cursor is not None:
                raise HistoryQueryError("invalid_query", "Pagination requires a diff without a subject")
            return compare_with_pixels(history, args.subject, args.head, mode="previous", variant=args.variant)
        if not args.subject:
            if args.base is None or args.head_observation or args.crop is not None:
                raise HistoryQueryError("invalid_query", "A branch change list requires --base and --head")
            return reader.changes(head=args.head, base=args.base, flow=args.flow, variant=args.variant, **page)
        if args.head is None:
            with reader._read() as (_, context):
                args.head = context[1]
        if args.flow is not None or args.limit is not None or args.cursor:
            raise HistoryQueryError("invalid_query", "Flow filters and pagination require a branch change list")
        mode = "merge_base" if args.merge_base else "approved" if args.against_approved else "pair"
        return compare_with_pixels(history, args.subject, args.head, base=args.merge_base or args.base,
                                   mode=mode, variant=args.variant, branch=args.against_approved, crop=args.crop,
                                   head_observation=args.head_observation)
    if action == "slowdown":
        from .history_motion import first_slowdown
        return first_slowdown(history, args.subject, args.base, args.head, args.event, args.threshold_ms,
                              args.variant, args.occurrence)
    if getattr(args, "action", None) == "motion":
        from .history_motion import compare_motion

        return compare_motion(history, args.before, args.after, event=args.event, occurrence=args.occurrence,
                              before_anchor_ms=args.before_anchor_ms, after_anchor_ms=args.after_anchor_ms,
                              manual_label=args.manual_label, max_gap_ms=args.max_gap_ms, trajectory=args.trajectory)
    if getattr(args, "action", None) in ("approved", "review-queue", "decision", "review"):
        from .history_review import ReviewChange, approved, decision, review, review_queue

        if args.action == "approved":
            return approved(history, args.branch, args.subject, args.variant, args.rev)
        if args.action == "review-queue":
            return review_queue(history, args.branch, args.rev)
        if args.action == "decision":
            return decision(history, args.decision_id)
        change = ReviewChange(action=args.action_name, observation=args.observation, subject=args.subject, reviewer=args.reviewer,
                              reason=args.reason, expected=args.expected)
        return review(history, args.branch, args.revision, change)
    if getattr(args, "action", None) == "show":
        return resolve(history, args.rev, args.variant, getattr(args, "subject", None), getattr(args, "branch", None))
    if getattr(args, "action", None) == "observation":
        return history.observation(args.observation_id)
    if args.command == "observe":
        mark = Mark(subject=args.subject, file=str(args.file) if args.file else None, capture=args.capture,
                    at_ms=args.at_ms, end_ms=args.end_ms, region=args.region, variant=args.variant or {},
                    run=args.run, setup=args.setup, event=args.event, occurrence=args.occurrence)
        base = args.file.resolve().parent if args.file else Path.cwd()
        if args.file:
            mark = mark.model_copy(update={"file": str(args.file.resolve())})
        return history.apply(Submission(revision=args.rev, submission=args.submission, observations=[mark]), base)
    if args.action == "apply":
        data = json.loads(args.file.read_text(encoding="utf-8"))
        if args.producer_checkout:
            checkout = args.producer_checkout.resolve()
            build, branch = git_build(checkout, store.base_dir)
            if data.get("build") is None:
                data["build"] = {}
            data["build"].update(build)
            commit = build["commit"]
            dirty = build["dirty_digest"]
            revision = f"{commit}-dirty-{dirty}" if dirty else commit
            if data.get("revision", revision) != revision:
                raise ValueError("Declared revision differs from the measured producer checkout")
            data["revision"] = revision
            data.setdefault("parents", [commit] if dirty else build["parents"])
            data.setdefault("branch", branch)
            submission = Submission.model_validate(data)
            return history.apply(submission, args.file.resolve().parent,
                                 git_ancestors=lambda indexed: git_ancestors(checkout, build, submission, indexed))
        return history.apply(Submission.model_validate(data), args.file.resolve().parent)
    if args.action == "migrate":
        return history.migrate()
    return history.rebuild()
