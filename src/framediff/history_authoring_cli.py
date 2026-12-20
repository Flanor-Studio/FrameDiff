"""Command-line registration for project-owned visual history authoring and CI."""

import json
import sqlite3
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlencode

from .history_authoring import Coverage, Declaration, Policy, Session, read_model
from .history_authoring_suggestions import AuthorDecisions, author, inbox, suggest
from .history_ci import ci, submission, summarize
from .history_media import digest, variant_key
from .history_models import Submission
from .store import find_project_root


ACTIONS = {"declare", "ci", "ci-evaluate", "suggest", "author", "inbox"}


def add_parsers(actions):
    declare = actions.add_parser("declare", help="Apply a project-owned visual map declaration")
    declare.add_argument("file", type=Path)
    declare.add_argument("--rev", required=True)
    declare.add_argument("--branch")
    declare.add_argument("--parent", action="append", default=None)
    declare.add_argument("--map-parent")
    run_ci = actions.add_parser("ci", help="Publish a producer session and evaluate coverage and review policy")
    run_ci.add_argument("--shard", action="append", type=Path, default=[], help="Validate and merge a worker shard")
    run_ci.add_argument("--scope", type=Path, help="JSON list of required subject/variant pairs in a partial run")
    run_ci.add_argument("--report-dir", type=Path, help="Write a complete JSON and Markdown review report")
    evaluate = actions.add_parser("ci-evaluate", help="Reevaluate a published CI report against current branch decisions")
    evaluate.add_argument("report", type=Path)
    evaluate.add_argument("--report-dir", type=Path)
    propose = actions.add_parser("suggest", help="Propose matches for stable intervals in a recorded walkthrough")
    for parser in (run_ci, propose):
        parser.add_argument("manifest", type=Path)
        parser.add_argument("--declaration", type=Path, help="Defaults to visual-history.json in the project root")
        parser.add_argument("--producer-checkout", type=Path)
    propose.add_argument("--output", type=Path, required=True)
    decide = actions.add_parser("author", help="Accept, split or reject a published suggestion report")
    decide.add_argument("proposals", type=Path)
    decide.add_argument("decisions", type=Path)
    unassigned = actions.add_parser("inbox", help="Page through unassigned markers and suggestion records")
    unassigned.add_argument("--rev")
    unassigned.add_argument("--limit", type=int, default=50)
    unassigned.add_argument("--offset", type=int, default=0)


def run(args, history):
    if args.action == "declare":
        declaration = read_model(Declaration, args.file)
        context = dict(revision=args.rev, parents=args.parent, map_parent=args.map_parent, branch=args.branch)
        sub = Submission(**context, subjects=declaration.changes(),
                         submission="declare-" + digest([context, declaration.model_dump()]))
        return history.apply(sub, args.file.parent)
    if args.action == "author":
        return author(history, json.loads(args.proposals.read_text(encoding="utf-8")),
                      read_model(AuthorDecisions, args.decisions))
    if args.action == "inbox":
        return inbox(history, args.rev, args.limit, args.offset)
    if args.action == "ci-evaluate":
        try:
            previous = json.loads(args.report.read_text(encoding="utf-8"))
            if isinstance(previous, dict) and "ok" in previous:
                previous = previous.get("data")
            if (not isinstance(previous, dict) or not isinstance(previous.get("policy"), dict)
                    or not isinstance(previous.get("record"), str) or not previous.get("record")
                    or not isinstance(previous.get("project"), str)):
                raise ValueError("A published CI report with its policy and record is required")
            policy = Policy.model_validate(previous["policy"])
            with history.catalog._get_connection() as conn:
                rec = submission(history, conn, previous["record"])
            if rec["project_id"] != previous["project"] or not rec["branch"]:
                raise ValueError("Report does not address a branch submission in this project")
            result = summarize(history, history.receipt(rec), rec, policy, rec.get("inbox", []), full=bool(args.report_dir))
        except (ValueError, OSError, RuntimeError, sqlite3.Error, subprocess.SubprocessError) as exc:
            return finish_report(args.report_dir, dict(schema_version=1, status="recording_failure", reason=str(exc), exit_code=2))
        if "out_of_scope" in previous:
            result["out_of_scope"] = previous["out_of_scope"]
        return finish_report(args.report_dir, result)
    root = find_project_root(Path(args.project_dir) if args.project_dir else None)
    try:
        declaration = read_model(Declaration, args.declaration or root / "visual-history.json")
        session = read_model(Session, args.manifest)
    except (ValueError, OSError) as exc:
        if args.action != "ci":
            raise
        return finish_report(args.report_dir, dict(schema_version=1, status="recording_failure", reason=str(exc), exit_code=2))
    if args.action == "ci":
        excluded = None
        try:
            if args.scope:
                def key(item):
                    return item.subject, variant_key(item.variant)

                entries = json.loads(args.scope.read_text(encoding="utf-8"))
                if not isinstance(entries, list):
                    raise ValueError("Partial scope must be a list of coverage requirements")
                scope = {key(Coverage.model_validate(item)) for item in entries}
                required = declaration.policy.required
                if not scope or not scope <= {key(item) for item in required}:
                    raise ValueError("Partial scope must name at least one declared coverage requirement")
                excluded = [item.model_dump() for item in required if key(item) not in scope]
                declaration.policy = declaration.policy.model_copy(update={
                    "required": [item for item in required if key(item) in scope]})
            if args.shard:
                from .history_shards import assemble

                session = assemble(session, args.shard)
        except (ValueError, OSError) as exc:
            return finish_report(args.report_dir, dict(schema_version=1, status="recording_failure", reason=str(exc), exit_code=2))
        result = ci(history, session, declaration, args.manifest.resolve().parent, args.producer_checkout,
                    full=bool(args.report_dir))
        if excluded is not None:
            result["out_of_scope"] = excluded
        return finish_report(args.report_dir, result)
    result = suggest(history, session, declaration, args.manifest.resolve().parent, args.producer_checkout)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    return dict(project=result["project"], revision=result["revision"], record=result["record"],
                suggestions=sum("suggestion" in item for item in result["suggestions"]), output=str(args.output))


def finish_report(directory, result):
    if not directory:
        return result
    directory.mkdir(parents=True, exist_ok=True)
    lines = ["# FrameDiff visual review", "", f"Outcome: **{result['status'].replace('_', ' ')}**", ""]
    if result.get("record") and result.get("branch"):
        q = urlencode(dict(project=result["project"], branch=result["branch"], rev=result["revision"],
                           submission=result["record"]))
        lines.extend(["Open the Inspector and append this fragment.", "", f"`#/review?{q}`", "",
                      "Import the matching history pack first when reviewing on another machine.", ""])
    if result.get("reason"):
        lines.extend([result["reason"].replace("<", "&lt;"), ""])
    lines.extend(f"- {key.replace('_', ' ')}: {value}" for key, value in result.get("counts", {}).items())
    if "missing_coverage" in result:
        lines.extend(["", f"Required coverage missing: **{len(result['missing_coverage'])}**",
                      f"Observations pending review: **{result['pending_review']}**", "",
                      "See the JSON report for the full observation list and evaluated policy."])
    with TemporaryDirectory(dir=directory) as stage:
        for filename, body in (("review.md", "\n".join(lines) + "\n"),
                               ("review.json", json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n")):
            staged = Path(stage) / filename
            staged.write_text(body, encoding="utf-8")
            staged.replace(directory / filename)
    return result | {"observations": result["observations"][:30]} if "observations" in result else result
