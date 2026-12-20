"""Additive catalog migrations for the portable visual-history index."""

from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile

from .history_media import publish_file

LATEST_SCHEMA_VERSION = 9


def reject_newer_schema(version) -> None:
    if version is not None and version > LATEST_SCHEMA_VERSION:
        raise RuntimeError(
            f"catalog.db uses schema v{version}, newer than this FrameDiff supports "
            f"(v{LATEST_SCHEMA_VERSION}). Upgrade FrameDiff instead of opening it with an older version."
        )


def backup_before_history(path: Path) -> None:
    if not path.is_file() or not path.stat().st_size:
        return
    with closing(sqlite3.connect(path, timeout=30)) as source:
        source.execute("BEGIN")
        if source.execute("SELECT 1 FROM sqlite_master WHERE name='vh_records'").fetchone():
            version = source.execute("SELECT MAX(version) FROM schema_version").fetchone()[0]
            reject_newer_schema(version)
            version = version or 1  # same default Catalog._migrate_db uses for an empty schema_version
            if version >= LATEST_SCHEMA_VERSION:
                return
            suffix = f".pre-v{version + 1}"
        else:
            suffix = ".pre-history"
        backup = path.with_name(path.name + suffix)
        if backup.exists():
            return
        with tempfile.TemporaryDirectory(dir=path.parent) as stage:
            staged = Path(stage) / "catalog.db"
            with closing(sqlite3.connect(staged)) as destination:
                source.backup(destination)
            try:
                publish_file(staged, backup)
            except FileExistsError:
                pass


def migrate(conn: sqlite3.Connection) -> None:
    # Keep every DDL statement inside Catalog's migration transaction.
    for sql in (
        """CREATE TABLE vh_records (
            id TEXT PRIMARY KEY, sequence INTEGER UNIQUE, project TEXT NOT NULL,
            submission TEXT, fingerprint TEXT NOT NULL, UNIQUE(project, submission))""",
        """CREATE TABLE vh_projects (project TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL)""",
        """CREATE TABLE vh_revisions (project TEXT, rev TEXT, data TEXT NOT NULL, PRIMARY KEY(project, rev))""",
        """CREATE TABLE vh_refs (project TEXT, name TEXT, kind TEXT, rev TEXT NOT NULL,
            PRIMARY KEY(project, name))""",
        """CREATE TABLE vh_subjects (project TEXT, rev TEXT, id TEXT, key TEXT, data TEXT NOT NULL,
            PRIMARY KEY(project, rev, id), UNIQUE(project, rev, key))""",
        """CREATE TABLE vh_links (project TEXT, rev TEXT, subject TEXT, relation TEXT, endpoint TEXT,
            PRIMARY KEY(project, rev, subject, relation, endpoint))""",
        """CREATE TABLE vh_observations (id TEXT PRIMARY KEY, project TEXT, rev TEXT, subject TEXT,
            variant TEXT, blob TEXT, capture TEXT, data TEXT NOT NULL)""",
        """CREATE INDEX vh_subject_history ON vh_observations(project,subject,rev,variant)""",
        """CREATE TABLE vh_decisions (id TEXT PRIMARY KEY, observation TEXT, data TEXT NOT NULL)""",
        "INSERT INTO schema_version(version) VALUES (3)",
    ):
        conn.execute(sql)


def migrate_assignments(conn: sqlite3.Connection) -> None:
    conn.execute("""CREATE TABLE vh_assignments (
        project TEXT, rev TEXT, observation TEXT, subject TEXT NOT NULL, reason TEXT NOT NULL,
        PRIMARY KEY(project, rev, observation))""")
    # Keep identities whose media failed verification for validating dependent journal records.
    conn.execute("""CREATE TABLE vh_unavailable (
        id TEXT PRIMARY KEY, project TEXT NOT NULL, blob TEXT NOT NULL)""")
    conn.execute("INSERT INTO schema_version(version) VALUES (4)")


def migrate_branch_reviews(conn: sqlite3.Connection) -> None:
    # Each scope stores the parent scopes fixed when a branch first visits a revision.
    conn.execute("""CREATE TABLE vh_review_scopes (
        sequence INTEGER PRIMARY KEY, project TEXT NOT NULL, branch TEXT NOT NULL,
        rev TEXT NOT NULL, parents TEXT NOT NULL, UNIQUE(project,rev,branch))""")
    conn.execute("""CREATE TABLE vh_branch_reviews (
        id TEXT PRIMARY KEY, project TEXT NOT NULL, scope INTEGER NOT NULL,
        sequence INTEGER UNIQUE NOT NULL, data TEXT NOT NULL)""")
    conn.execute("CREATE INDEX vh_reviews_by_scope ON vh_branch_reviews(scope,sequence)")
    conn.execute("""CREATE TABLE vh_pixel_policies (id TEXT PRIMARY KEY, project TEXT NOT NULL,
        rev TEXT NOT NULL, subject TEXT NOT NULL, variant TEXT, data TEXT NOT NULL)""")
    conn.execute("CREATE INDEX vh_policies_by_subject ON vh_pixel_policies(project,subject,rev,variant)")
    conn.execute("INSERT INTO schema_version(version) VALUES (5)")


_SUBJECT_SEARCH = (
    "vh_subjects", "vh_subject_search", "project UNINDEXED, revision UNINDEXED, subject UNINDEXED, words",
    "project,rev,id,key||' '||coalesce(json_extract(data,'$.label'),'')||' '||coalesce(json_extract(data,'$.aliases'),'')",
)


def migrate_history_queries(conn: sqlite3.Connection) -> None:
    conn.execute("""CREATE TABLE vh_record_edges (
        child TEXT NOT NULL,parent TEXT NOT NULL,PRIMARY KEY(child,parent))""")
    conn.execute("CREATE INDEX vh_record_children ON vh_record_edges(parent)")
    conn.execute("""INSERT INTO vh_record_edges SELECT id,parent FROM (
        SELECT id,lag(id) OVER (PARTITION BY project ORDER BY sequence) AS parent FROM vh_records
        ) WHERE parent IS NOT NULL""")
    conn.execute("CREATE TABLE vh_record_tips (project TEXT NOT NULL,id TEXT NOT NULL,PRIMARY KEY(project,id))")
    conn.execute("""INSERT INTO vh_record_tips SELECT project,id FROM vh_records
        WHERE NOT EXISTS (SELECT 1 FROM vh_record_edges WHERE parent=id)""")
    # v5 never indexed record parents, so lag() above is only a linear guess that flattens
    # imported/divergent/merge records. VisualHistory replays the journal for the real DAG.
    conn.execute("CREATE TABLE vh_pending_dag_rebuild (reason TEXT)")
    conn.execute("""CREATE TRIGGER vh_record_tip_insert AFTER INSERT ON vh_records BEGIN
        DELETE FROM vh_record_tips WHERE project=new.project AND id IN (
            SELECT parent FROM vh_record_edges WHERE child=new.id);
        INSERT INTO vh_record_tips VALUES (new.project,new.id);
        END""")
    conn.execute("""CREATE TRIGGER vh_record_tip_delete AFTER DELETE ON vh_records BEGIN
        DELETE FROM vh_record_tips WHERE project=old.project AND id=old.id;
        END""")
    conn.execute("CREATE INDEX vh_observations_at_revision ON vh_observations(project,rev,variant,subject)")
    conn.execute("CREATE INDEX vh_assignments_by_subject ON vh_assignments(project,rev,subject,observation)")
    conn.execute("CREATE INDEX vh_links_by_endpoint ON vh_links(project,rev,endpoint)")
    for table, index, columns, select in (
        _SUBJECT_SEARCH,
        ("vh_branch_reviews", "vh_branch_note_search", "project UNINDEXED, review_id UNINDEXED, words",
         "project,id,json_extract(data,'$.reason')"),
        ("vh_decisions", "vh_note_search", "review_id UNINDEXED, words", "id,json_extract(data,'$.reason')"),
    ):
        _create_search_index(conn, table, index, columns, select)
    conn.execute("INSERT INTO schema_version(version) VALUES (6)")


def _create_search_index(conn, table, index, columns, select):
    conn.execute(f"CREATE VIRTUAL TABLE {index} USING fts5({columns})")
    names = ", ".join(column.split()[0] for column in columns.split(","))
    conn.execute(f"INSERT INTO {index}(rowid,{names}) SELECT rowid,{select} FROM {table}")
    new_row = {
        "vh_subjects": "new.project AS project,new.rev AS rev,new.id AS id,new.key AS key,new.data AS data",
        "vh_branch_reviews": "new.project AS project,new.id AS id,new.data AS data",
        "vh_decisions": "new.id AS id,new.data AS data",
    }[table]
    remove = f"DELETE FROM {index} WHERE rowid=old.rowid;"
    insert = f"INSERT INTO {index}(rowid,{names}) SELECT new.rowid,{select} FROM (SELECT {new_row});"
    for operation, body in (("INSERT", insert), ("DELETE", remove), ("UPDATE", remove + insert)):
        conn.execute(f"CREATE TRIGGER {index}_{operation.lower()} AFTER {operation} ON {table} BEGIN {body} END")


def migrate_history_event_index(conn: sqlite3.Connection) -> None:
    conn.execute("CREATE INDEX IF NOT EXISTS vh_observations_by_event ON vh_observations(project, subject, json_extract(data, '$.event'))")
    conn.execute("INSERT INTO schema_version(version) VALUES (7)")

def migrate_history_annotations(conn: sqlite3.Connection) -> None:
    conn.execute("""CREATE TABLE IF NOT EXISTS vh_annotations (
        id TEXT PRIMARY KEY, project TEXT NOT NULL, observation TEXT NOT NULL,
        sequence INTEGER NOT NULL, data TEXT NOT NULL)""")
    conn.execute("CREATE INDEX IF NOT EXISTS vh_annotations_by_observation ON vh_annotations(project,observation,sequence)")
    conn.execute("""CREATE INDEX IF NOT EXISTS vh_annotations_by_recurrence
        ON vh_annotations(project,json_extract(data,'$.fingerprint'))""")
    conn.execute("INSERT INTO schema_version(version) VALUES (8)")


def migrate_subject_search(conn, *, rebuild):
    if rebuild:
        for operation in ("insert", "update", "delete"):
            conn.execute(f"DROP TRIGGER vh_subject_search_{operation}")
        conn.execute("DROP TABLE vh_subject_search")
        _create_search_index(conn, *_SUBJECT_SEARCH)
    conn.execute("INSERT INTO schema_version(version) VALUES (9)")
