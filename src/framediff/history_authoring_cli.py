"""Command-line registration for project-owned visual history authoring and CI."""

import json
from pathlib import Path

from .history_authoring import Declaration, Session, read_model
from .history_authoring_suggestions import AuthorDecisions, author, inbox, suggest
from .history_ci import ci
from .history_media import digest
from .history_models import Submission
from .store import find_project_root


ACTIONS = {"declare", "ci", "suggest", "author", "inbox"}


def add_parsers(actions):
    declare = actions.add_parser("declare", help="Apply a project-owned visual map declaration")
    declare.add_argument("file", type=Path)
    declare.add_argument("--rev", required=True)
    declare.add_argument("--branch")
    declare.add_argument("--parent", action="append", default=None)
    declare.add_argument("--map-parent")
    run_ci = actions.add_parser("ci", help="Publish a producer session and evaluate coverage and review policy")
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
    root = find_project_root(Path(args.project_dir) if args.project_dir else None)
    declaration = read_model(Declaration, args.declaration or root / "visual-history.json")
    session = read_model(Session, args.manifest)
    if args.action == "ci":
        return ci(history, session, declaration, args.manifest.resolve().parent, args.producer_checkout)
    result = suggest(history, session, declaration, args.manifest.resolve().parent, args.producer_checkout)
    args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return dict(project=result["project"], revision=result["revision"], record=result["record"],
                suggestions=sum("suggestion" in item for item in result["suggestions"]), output=str(args.output))
