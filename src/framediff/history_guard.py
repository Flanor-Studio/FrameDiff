"""A cross-process lease spanning media publication and its journal transaction."""

from contextlib import closing, contextmanager
from pathlib import Path
import sqlite3
from threading import local


_active = local()


@contextmanager
def publication_lease(root, *, exclusive=False):
    # Independent of catalog.db so multiple decoders can prepare originals together
    # before acquiring the catalog writer lock. A crashed process releases its lease.
    root = Path(root)
    if root.is_symlink():
        raise ValueError("History publication directory must be inside the artifact store")
    root = root.resolve()
    active = getattr(_active, "roots", {})
    if root in active:
        if exclusive and not active[root]:
            raise RuntimeError("Cannot upgrade an active publication lease")
        yield
        return
    root.mkdir(exist_ok=True)
    with closing(sqlite3.connect(root / "publication.lock.db", timeout=120)) as conn:
        conn.execute("BEGIN EXCLUSIVE" if exclusive else "BEGIN")
        conn.execute("SELECT count(*) FROM sqlite_master").fetchone()
        _active.roots = active
        active[root] = exclusive
        try:
            yield
        finally:
            del active[root]
