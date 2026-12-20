"""Optional local MCP interface. The caller fixes the project at process startup."""

from .quick import compare_subject, inspect_subject, verify
from .status import compute_status


def serve(reader):
    try:
        from mcp.server.fastmcp import FastMCP, Image
    except ImportError as exc:
        raise ValueError("Install 'framediff[mcp]' in the FrameDiff environment to use stdio MCP") from exc

    server = FastMCP("FrameDiff")

    @server.tool()
    def status(against: str | None = None, head: str | None = None, variant: dict | None = None,
               branch: str | None = None):
        """Return Git-like visual status (added, modified, removed, missing, within_tolerance, unchanged)."""
        return compute_status(reader._history, head=head, against=against, variant=variant, branch=branch)

    @server.tool()
    def changes(head: str | None = None, cursor: str | None = None):
        """List changed observations and coverage gaps. Pass next_cursor for another page."""
        return reader.diff(head=head, cursor=cursor, compact=True)

    @server.tool()
    def find(text: str, rev: str | None = None):
        """Find the first ten matching subjects by name, alias or review note."""
        return reader.find(text, rev=rev, limit=10)

    @server.tool()
    def inspect(subject: str, rev: str | None = None, variant: dict | None = None):
        """Locate a subject's latest observation and original media."""
        return inspect_subject(reader, subject, rev, variant)

    @server.tool()
    def compare(subject: str, base: str, head: str | None = None, variant: dict | None = None, event: str | None = None):
        """Compare a subject across revisions, optionally measuring event-aligned motion."""
        return compare_subject(reader, subject, base, head, variant, event)

    @server.tool(name="verify")
    def check(against: str | None = None, head: str | None = None, variant: dict | None = None):
        """Verify all mapped subjects against a reference or map parent."""
        return verify(reader, against, head, variant)

    @server.tool()
    def preview(subject: str, rev: str | None = None, observation: str | None = None, variant: dict | None = None):
        """Fetch a bounded PNG only when visual inspection is needed."""
        evidence = reader.evidence(subject, rev=rev, observation=observation, variant=variant, format="preview")
        if not evidence["artifacts"]:
            raise ValueError(evidence.get("artifact_errors") or "No preview available")
        return Image(data=reader.artifact_bytes(evidence["artifacts"][0]["id"]), format="png")

    server.run()
