"""SQLite + FTS5 metadata catalog for captures, events, artifacts, and assets."""

from __future__ import annotations

from collections import defaultdict
from contextlib import contextmanager, nullcontext
import datetime
import json
import os
from pathlib import Path
import socket
import sqlite3
import time
from typing import Any, Dict, List, Optional, Tuple

from framediff.contracts import (
    Artifact,
    CaptureManifest,
    GameplayEvent,
    OperationRecord,
    ReviewRecord,
    ReviewRevision,
)


_EVENT_UPDATE_TRIGGER = """CREATE TRIGGER IF NOT EXISTS events_au
    AFTER UPDATE OF capture_id,event,data_json ON events BEGIN
    INSERT INTO events_fts(events_fts, rowid, capture_id, event, data_text)
    VALUES('delete', old.id, old.capture_id, old.event, old.data_json);
    INSERT INTO events_fts(rowid, capture_id, event, data_text)
    VALUES (new.id, new.capture_id, new.event, new.data_json);
    END"""


def is_process_alive(pid: int) -> bool:
    """Check whether a process with the given PID is running on this machine."""
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
        kernel.WaitForSingleObject.restype = wintypes.DWORD
        kernel.CloseHandle.argtypes = (wintypes.HANDLE,)
        handle = kernel.OpenProcess(0x00100000, False, pid)
        if not handle:
            return ctypes.get_last_error() == 5
        try:
            return kernel.WaitForSingleObject(handle, 0) == 258
        finally:
            kernel.CloseHandle(handle)
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except Exception:
        return False


class Catalog:
    """Manages SQLite storage and FTS5 search index."""

    def __init__(self, db_path: Path):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        from framediff.history_schema import backup_before_history
        backup_before_history(self.db_path)
        self._init_db()

    @contextmanager
    def _get_connection(self):
        conn = sqlite3.connect(str(self.db_path), timeout=30)
        try:
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            with conn:
                yield conn
        finally:
            conn.close()

    def _init_db(self) -> None:
        with self._get_connection() as conn:
            deadline = time.monotonic() + 30
            while True:
                try:
                    conn.execute("PRAGMA journal_mode = WAL").fetchone()
                    break
                except sqlite3.OperationalError as exc:
                    # SQLite can bypass its busy handler when the first two openers both try to switch modes.
                    if "locked" not in str(exc) or time.monotonic() >= deadline:
                        raise
                    time.sleep(0.05)
            conn.executescript(
                """
                BEGIN IMMEDIATE;
                CREATE TABLE IF NOT EXISTS schema_version (
                    version INTEGER PRIMARY KEY
                );

                CREATE TABLE IF NOT EXISTS captures (
                    capture_id TEXT PRIMARY KEY,
                    project_id TEXT,
                    scenario TEXT,
                    build TEXT,
                    seed INTEGER,
                    created_at TEXT,
                    manifest_json TEXT
                );

                CREATE TABLE IF NOT EXISTS events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    capture_id TEXT,
                    timestamp_ms INTEGER,
                    event TEXT,
                    source_order INTEGER,
                    occurrence INTEGER,
                    sim_tick INTEGER,
                    sim_time_ms INTEGER,
                    data_json TEXT,
                    extra_json TEXT,
                    FOREIGN KEY (capture_id) REFERENCES captures(capture_id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_events_capture_ts ON events(capture_id, timestamp_ms);
                CREATE INDEX IF NOT EXISTS idx_events_name ON events(capture_id, event);

                CREATE TABLE IF NOT EXISTS artifacts (
                    id TEXT PRIMARY KEY,
                    capture_id TEXT,
                    source_artifact_id TEXT,
                    kind TEXT,
                    path TEXT,
                    width INTEGER,
                    height INTEGER,
                    duration_ms INTEGER,
                    timestamp_ms INTEGER,
                    crop_rect_json TEXT,
                    transform_params_json TEXT,
                    derivation_version INTEGER,
                    legacy INTEGER,
                    tool_version TEXT,
                    content_hash TEXT,
                    created_at TEXT
                );
                CREATE INDEX IF NOT EXISTS idx_artifacts_capture ON artifacts(capture_id);
                CREATE INDEX IF NOT EXISTS idx_artifacts_path ON artifacts(path);

                CREATE TABLE IF NOT EXISTS assets (
                    asset_id TEXT PRIMARY KEY,
                    path TEXT,
                    asset_type TEXT,
                    dependencies_json TEXT,
                    metadata_json TEXT
                );

                -- FTS5 Full-Text Search virtual tables
                CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
                    asset_id,
                    path,
                    asset_type,
                    metadata_text,
                    content='assets',
                    content_rowid='rowid'
                );

                CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
                    capture_id,
                    event,
                    data_text,
                    content='events',
                    content_rowid='id'
                );

                -- Triggers to keep FTS5 in sync with assets
                CREATE TRIGGER IF NOT EXISTS assets_ai AFTER INSERT ON assets BEGIN
                    INSERT INTO assets_fts(rowid, asset_id, path, asset_type, metadata_text)
                    VALUES (new.rowid, new.asset_id, new.path, new.asset_type, new.metadata_json);
                END;
                CREATE TRIGGER IF NOT EXISTS assets_ad AFTER DELETE ON assets BEGIN
                    INSERT INTO assets_fts(assets_fts, rowid, asset_id, path, asset_type, metadata_text)
                    VALUES('delete', old.rowid, old.asset_id, old.path, old.asset_type, old.metadata_json);
                END;
                CREATE TRIGGER IF NOT EXISTS assets_au AFTER UPDATE ON assets BEGIN
                    INSERT INTO assets_fts(assets_fts, rowid, asset_id, path, asset_type, metadata_text)
                    VALUES('delete', old.rowid, old.asset_id, old.path, old.asset_type, old.metadata_json);
                    INSERT INTO assets_fts(rowid, asset_id, path, asset_type, metadata_text)
                    VALUES (new.rowid, new.asset_id, new.path, new.asset_type, new.metadata_json);
                END;

                -- Triggers to keep FTS5 in sync with events
                CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
                    INSERT INTO events_fts(rowid, capture_id, event, data_text)
                    VALUES (new.id, new.capture_id, new.event, new.data_json);
                END;
                CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
                    INSERT INTO events_fts(events_fts, rowid, capture_id, event, data_text)
                    VALUES('delete', old.id, old.capture_id, old.event, old.data_json);
                END;
                CREATE TABLE IF NOT EXISTS operations (
                    id TEXT PRIMARY KEY,
                    parent_id TEXT,
                    name TEXT NOT NULL,
                    caller TEXT NOT NULL,
                    project_id TEXT,
                    capture_id TEXT,
                    artifact_ids_json TEXT,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    duration_ms INTEGER,
                    status TEXT NOT NULL,
                    stage TEXT,
                    inputs_json TEXT,
                    outputs_json TEXT,
                    error TEXT,
                    owner_pid INTEGER,
                    owner_host TEXT,
                    updated_at TEXT,
                    timeout_s INTEGER
                );
                CREATE INDEX IF NOT EXISTS idx_ops_capture ON operations(capture_id);
                CREATE INDEX IF NOT EXISTS idx_ops_started ON operations(started_at DESC);

                CREATE TABLE IF NOT EXISTS reviews (
                    id TEXT PRIMARY KEY,
                    target_type TEXT NOT NULL,
                    target_id TEXT NOT NULL,
                    reviewer TEXT NOT NULL,
                    decision TEXT NOT NULL,
                    observations TEXT,
                    hypotheses TEXT,
                    limitations TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);

                CREATE TABLE IF NOT EXISTS review_revisions (
                    revision_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    review_id TEXT NOT NULL,
                    reviewer TEXT NOT NULL,
                    decision TEXT NOT NULL,
                    observations TEXT,
                    hypotheses TEXT,
                    limitations TEXT,
                    timestamp TEXT NOT NULL,
                    FOREIGN KEY (review_id) REFERENCES reviews(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_rev_revisions ON review_revisions(review_id);
                """
            )
            self._migrate_db(conn)
            conn.execute(_EVENT_UPDATE_TRIGGER)

    def _migrate_db(self, conn: sqlite3.Connection) -> None:
        """Apply versioned schema migrations for pre-existing databases."""
        row = conn.execute("SELECT MAX(version) as v FROM schema_version").fetchone()
        from framediff.history_schema import reject_newer_schema
        reject_newer_schema(row["v"] if row else None)
        current_version = row["v"] if row and row["v"] is not None else 1

        def get_columns(table_name: str) -> set[str]:
            cur = conn.execute(f"PRAGMA table_info({table_name})")
            return {r["name"] for r in cur.fetchall()}

        event_cols = get_columns("events")
        if "source_order" not in event_cols:
            conn.execute("ALTER TABLE events ADD COLUMN source_order INTEGER")
        if "occurrence" not in event_cols:
            conn.execute("ALTER TABLE events ADD COLUMN occurrence INTEGER")
        if "sim_tick" not in event_cols:
            conn.execute("ALTER TABLE events ADD COLUMN sim_tick INTEGER")
        if "sim_time_ms" not in event_cols:
            conn.execute("ALTER TABLE events ADD COLUMN sim_time_ms INTEGER")
        if "extra_json" not in event_cols:
            conn.execute("ALTER TABLE events ADD COLUMN extra_json TEXT")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_events_source_order ON events(capture_id, source_order)")

        art_cols = get_columns("artifacts")
        if "derivation_version" not in art_cols:
            conn.execute("ALTER TABLE artifacts ADD COLUMN derivation_version INTEGER")
        if "legacy" not in art_cols:
            conn.execute("ALTER TABLE artifacts ADD COLUMN legacy INTEGER")

        op_cols = get_columns("operations")
        if "owner_pid" not in op_cols:
            conn.execute("ALTER TABLE operations ADD COLUMN owner_pid INTEGER")
        if "owner_host" not in op_cols:
            conn.execute("ALTER TABLE operations ADD COLUMN owner_host TEXT")
        if "updated_at" not in op_cols:
            conn.execute("ALTER TABLE operations ADD COLUMN updated_at TEXT")
        if "timeout_s" not in op_cols:
            conn.execute("ALTER TABLE operations ADD COLUMN timeout_s INTEGER")

        if current_version < 2:
            conn.execute("INSERT OR REPLACE INTO schema_version (version) VALUES (2)")

        if current_version < 3:
            from framediff.history_schema import migrate
            migrate(conn)

        if current_version < 4:
            from framediff.history_schema import migrate_assignments
            migrate_assignments(conn)

        if current_version < 5 and conn.execute("SELECT 1 FROM schema_version WHERE version=4").fetchone():
            from framediff.history_schema import migrate_branch_reviews

            conn.execute("DROP TRIGGER IF EXISTS events_au")
            if conn.execute("SELECT 1 FROM events WHERE source_order IS NULL OR occurrence IS NULL LIMIT 1").fetchone():
                conn.execute("INSERT INTO events_fts(events_fts) VALUES('delete-all')")
                conn.execute("""INSERT INTO events_fts(rowid,capture_id,event,data_text)
                                SELECT id,capture_id,event,data_json FROM events""")
            conn.execute("""WITH legacy AS (
                SELECT id,
                    row_number() OVER (PARTITION BY capture_id ORDER BY id) - 1 AS position,
                    row_number() OVER (PARTITION BY capture_id,event ORDER BY id) - 1 AS occurrence
                FROM events WHERE capture_id IN (
                    SELECT capture_id FROM events WHERE source_order IS NULL OR occurrence IS NULL
                )
            ) UPDATE events SET
                source_order=coalesce(source_order,(SELECT position FROM legacy WHERE legacy.id=events.id)),
                occurrence=coalesce(occurrence,(SELECT occurrence FROM legacy WHERE legacy.id=events.id))
            WHERE source_order IS NULL OR occurrence IS NULL""")
            migrate_branch_reviews(conn)

        if current_version < 6 and conn.execute("SELECT 1 FROM schema_version WHERE version=5").fetchone():
            from framediff.history_schema import migrate_history_queries

            migrate_history_queries(conn)

        if current_version < 7 and conn.execute("SELECT 1 FROM schema_version WHERE version=6").fetchone():
            from framediff.history_schema import migrate_history_event_index

            migrate_history_event_index(conn)

        if current_version < 8 and conn.execute("SELECT 1 FROM schema_version WHERE version=7").fetchone():
            from framediff.history_schema import migrate_history_annotations

            migrate_history_annotations(conn)

        if current_version < 9 and conn.execute("SELECT 1 FROM schema_version WHERE version=8").fetchone():
            from framediff.history_schema import migrate_subject_search

            migrate_subject_search(conn, rebuild=current_version >= 6)

    def register_capture_index(
        self, manifest: CaptureManifest, events: list[GameplayEvent], artifacts: list[Artifact],
        *, connection: sqlite3.Connection | None = None,
    ) -> None:
        """Register all searchable records for a published capture in one transaction."""
        with nullcontext(connection) if connection is not None else self._get_connection() as conn:
            self.register_capture(manifest, connection=conn)
            self.register_events(manifest.capture_id, events, connection=conn)
            for artifact in artifacts:
                self.register_artifact(artifact, connection=conn)

    @contextmanager
    def capture_index_rebuild(self):
        """Take the writer lock before an index rebuild scans the artifact filesystem."""
        with self._get_connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            yield conn

    def replace_capture_index(
        self, entries: list[tuple[CaptureManifest, list[GameplayEvent], list[Artifact]]],
        standalone: list[Artifact], *, connection: sqlite3.Connection,
    ) -> None:
        """Replace the disk-derived tables while retaining review and operation history."""
        connection.execute("DELETE FROM events")
        connection.execute("DELETE FROM artifacts")
        connection.execute("DELETE FROM captures")
        for manifest, events, artifacts in entries:
            self.register_capture_index(manifest, events, artifacts, connection=connection)
        for artifact in standalone:
            self.register_artifact(artifact, connection=connection)

    def register_capture(
        self, manifest: CaptureManifest, *, connection: sqlite3.Connection | None = None,
    ) -> None:
        """Register or update a capture in the catalog."""
        with nullcontext(connection) if connection is not None else self._get_connection() as conn:
            conn.execute(
                """
                INSERT INTO captures (
                    capture_id, project_id, scenario, build, seed, created_at, manifest_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(capture_id) DO UPDATE SET
                    project_id=excluded.project_id, scenario=excluded.scenario, build=excluded.build,
                    seed=excluded.seed, created_at=excluded.created_at, manifest_json=excluded.manifest_json
                """,
                (
                    manifest.capture_id,
                    manifest.project_id,
                    manifest.scenario,
                    manifest.build,
                    manifest.seed,
                    manifest.created_at,
                    manifest.model_dump_json(),
                ),
            )

    def register_events(
        self, capture_id: str, events: List[GameplayEvent], *, connection: sqlite3.Connection | None = None,
    ) -> None:
        """Register gameplay events for a capture with source_order and occurrence tracking."""
        occ_counts: Dict[str, int] = defaultdict(int)
        prepared_rows = []
        for source_order, ev in enumerate(events):
            occ = occ_counts[ev.event]
            occ_counts[ev.event] += 1
            extra_data = ev.model_extra or {}
            prepared_rows.append((
                capture_id,
                ev.timestamp_ms,
                ev.event,
                source_order,
                occ,
                ev.sim_tick,
                ev.sim_time_ms,
                json.dumps(ev.data or {}) if ev.data is not None else None,
                json.dumps(extra_data) if extra_data else None,
            ))

        with nullcontext(connection) if connection is not None else self._get_connection() as conn:
            conn.execute("DELETE FROM events WHERE capture_id = ?", (capture_id,))
            conn.executemany(
                """
                INSERT INTO events (
                    capture_id, timestamp_ms, event, source_order, occurrence,
                    sim_tick, sim_time_ms, data_json, extra_json
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                prepared_rows,
            )

    def register_artifact(
        self, artifact: Artifact, *, connection: sqlite3.Connection | None = None,
    ) -> None:
        """Register an artifact in the catalog."""
        legacy_int = 1 if artifact.legacy else (0 if artifact.legacy is False else None)
        with nullcontext(connection) if connection is not None else self._get_connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO artifacts (
                    id, capture_id, source_artifact_id, kind, path, width, height,
                    duration_ms, timestamp_ms, crop_rect_json, transform_params_json,
                    derivation_version, legacy, tool_version, content_hash, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    artifact.id,
                    artifact.capture_id,
                    artifact.source_artifact_id,
                    artifact.kind,
                    artifact.path,
                    artifact.width,
                    artifact.height,
                    artifact.duration_ms,
                    artifact.timestamp_ms,
                    json.dumps(artifact.crop_rect) if artifact.crop_rect else None,
                    json.dumps(artifact.transform_params) if artifact.transform_params else None,
                    artifact.derivation_version,
                    legacy_int,
                    artifact.tool_version,
                    artifact.content_hash,
                    time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                ),
            )

    def get_artifact(self, artifact_id: str) -> Optional[Artifact]:
        """Fetch an artifact by ID."""
        with self._get_connection() as conn:
            row = conn.execute("SELECT * FROM artifacts WHERE id = ?", (artifact_id,)).fetchone()
            if not row:
                return None
            return self._row_to_artifact(row)

    def find_artifact_by_path(self, path: Path) -> Optional[Artifact]:
        """Fetch an artifact by file path."""
        norm_path = str(path.resolve())
        with self._get_connection() as conn:
            row = conn.execute("SELECT * FROM artifacts WHERE path = ?", (norm_path,)).fetchone()
            if not row:
                return None
            return self._row_to_artifact(row)

    def list_artifacts_for_capture(self, capture_id: str) -> List[Artifact]:
        """List all artifacts generated from a capture."""
        with self._get_connection() as conn:
            rows = conn.execute("SELECT * FROM artifacts WHERE capture_id = ?", (capture_id,)).fetchall()
            return [self._row_to_artifact(r) for r in rows]

    def _row_to_artifact(self, row: sqlite3.Row) -> Artifact:
        crop_rect = json.loads(row["crop_rect_json"]) if row["crop_rect_json"] else None
        transform_params = (
            json.loads(row["transform_params_json"]) if row["transform_params_json"] else None
        )
        legacy = bool(row["legacy"]) if ("legacy" in row.keys() and row["legacy"] is not None) else None
        derivation_version = row["derivation_version"] if "derivation_version" in row.keys() else None
        return Artifact(
            id=row["id"],
            kind=row["kind"],
            path=row["path"],
            width=row["width"],
            height=row["height"],
            duration_ms=row["duration_ms"],
            timestamp_ms=row["timestamp_ms"],
            capture_id=row["capture_id"],
            source_artifact_id=row["source_artifact_id"],
            crop_rect=tuple(crop_rect) if crop_rect else None,
            transform_params=transform_params,
            derivation_version=derivation_version,
            legacy=legacy,
            tool_version=row["tool_version"] or "0.1.0",
            content_hash=row["content_hash"],
        )

    def get_capture(self, capture_id: str) -> Optional[CaptureManifest]:
        """Retrieve capture manifest by ID."""
        with self._get_connection() as conn:
            row = conn.execute("SELECT manifest_json FROM captures WHERE capture_id = ?", (capture_id,)).fetchone()
            if not row or not row["manifest_json"]:
                return None
            return CaptureManifest.model_validate_json(row["manifest_json"])

    def list_captures(self) -> List[Dict[str, Any]]:
        """List all registered captures."""
        with self._get_connection() as conn:
            rows = conn.execute("SELECT capture_id, project_id, scenario, build, seed, created_at FROM captures ORDER BY created_at DESC").fetchall()
            return [dict(r) for r in rows]

    def capture_page(self, scenario, query, review_status, sort_by, sort_desc, limit, offset):
        order = {"created_at": "c.created_at", "duration_ms": "v.duration_ms",
                 "scenario": "c.scenario", "capture_id": "c.capture_id", "project_id": "c.project_id",
                 "build": "c.build", "seed": "c.seed", "events_count": "events_count",
                 "derived_count": "derived_count", "thumbnail_artifact_id": "thumb"}.get(sort_by, "c.created_at")
        direction = "DESC" if sort_desc else "ASC"
        filters = ["c.manifest_json IS NOT NULL"]
        values = []
        if scenario:
            filters.append("c.scenario = ?")
            values.append(scenario)
        if review_status:
            filters.append(f"""coalesce((SELECT decision FROM reviews WHERE target_type='capture'
                AND target_id=c.capture_id ORDER BY {self._REVIEW_ORDER} LIMIT 1),'unreviewed') = ?""")
            values.append(review_status)
        if query:
            filters.append("""(instr(fold(c.manifest_json), ?) OR
                coalesce(json_extract(c.manifest_json,'$.resolution[0]'),v.width) || 'x' ||
                coalesce(json_extract(c.manifest_json,'$.resolution[1]'),v.height) = ? OR
                EXISTS (SELECT 1 FROM events e WHERE e.capture_id=c.capture_id AND
                    instr(fold(coalesce(e.event,'') || ' ' || coalesce(e.data_json,'') || ' ' || coalesce(e.extra_json,'')), ?)))""")
            term = query.strip().casefold()
            values.extend((term, term.replace("×", "x").replace(" ", ""), term))
        source = " FROM captures c LEFT JOIN artifacts v ON v.id=c.capture_id || '_video' WHERE " + " AND ".join(filters)
        with self._get_connection() as conn:
            conn.create_function("fold", 1, str.casefold)
            scenarios = [r[0] for r in conn.execute("SELECT DISTINCT scenario FROM captures WHERE scenario != '' ORDER BY scenario")]
            total = conn.execute("SELECT count(*)" + source, values).fetchone()[0]
            rows = conn.execute("""SELECT c.manifest_json,v.width,v.height,v.duration_ms,
                (SELECT count(*) FROM events WHERE capture_id=c.capture_id) AS events_count,
                (SELECT count(*) FROM artifacts WHERE capture_id=c.capture_id AND id!=c.capture_id || '_video') AS derived_count,
                (SELECT id FROM artifacts WHERE capture_id=c.capture_id AND kind IN ('contact_sheet','image') LIMIT 1) AS thumb"""
                + source + f" ORDER BY {order} {direction},c.created_at DESC,c.capture_id LIMIT ? OFFSET ?",
                [*values, limit, offset]).fetchall()
            return rows, total, scenarios

    def get_events(self, capture_id: str, event_name: Optional[str] = None) -> List[GameplayEvent]:
        """Retrieve gameplay events for a capture in source order, optionally filtered by event name."""
        with self._get_connection() as conn:
            if event_name:
                rows = conn.execute(
                    """
                    SELECT timestamp_ms, event, source_order, occurrence,
                           sim_tick, sim_time_ms, data_json, extra_json
                    FROM events
                    WHERE capture_id = ? AND event = ?
                    ORDER BY COALESCE(source_order, id) ASC, id ASC
                    """,
                    (capture_id, event_name),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT timestamp_ms, event, source_order, occurrence,
                           sim_tick, sim_time_ms, data_json, extra_json
                    FROM events
                    WHERE capture_id = ?
                    ORDER BY COALESCE(source_order, id) ASC, id ASC
                    """,
                    (capture_id,),
                ).fetchall()

            result = []
            for r in rows:
                ev_data = json.loads(r["data_json"]) if r["data_json"] else None
                extra_data = json.loads(r["extra_json"]) if r["extra_json"] else {}
                kwargs = {
                    "timestamp_ms": r["timestamp_ms"],
                    "event": r["event"],
                    "source_order": r["source_order"],
                    "occurrence": r["occurrence"],
                    "sim_tick": r["sim_tick"],
                    "sim_time_ms": r["sim_time_ms"],
                    "data": ev_data,
                }
                kwargs.update(extra_data)
                result.append(GameplayEvent(**kwargs))
            return result

    def register_assets(self, assets: List[Dict[str, Any]]) -> None:
        """Register or update game assets and sync with FTS5."""
        if not assets:
            return
        with self._get_connection() as conn:
            conn.executemany(
                """
                INSERT OR REPLACE INTO assets (asset_id, path, asset_type, dependencies_json, metadata_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                [
                    (
                        item.get("id") or item.get("asset_id") or str(item.get("path")),
                        str(item.get("path", "")),
                        item.get("type") or item.get("asset_type") or "unknown",
                        json.dumps(item.get("dependencies", [])),
                        json.dumps(item.get("metadata", item)),
                    )
                    for item in assets
                ],
            )

    def search_assets(self, query: str, limit: int = 50) -> List[Dict[str, Any]]:
        """Search assets using FTS5 full-text search with fallback to LIKE."""
        cleaned_query = query.strip()
        if not cleaned_query:
            return []

        results: List[Dict[str, Any]] = []
        with self._get_connection() as conn:
            # Try FTS5 first
            try:
                # Sanitize query for FTS5 (escape quotes or match phrase)
                fts_query = f'"{cleaned_query}"' if " " in cleaned_query and not cleaned_query.startswith('"') else cleaned_query
                rows = conn.execute(
                    """
                    SELECT a.asset_id, a.path, a.asset_type, a.dependencies_json, a.metadata_json, rank
                    FROM assets_fts(?)
                    JOIN assets a ON a.rowid = assets_fts.rowid
                    ORDER BY rank
                    LIMIT ?
                    """,
                    (fts_query, limit),
                ).fetchall()
                for r in rows:
                    results.append({
                        "asset_id": r["asset_id"],
                        "path": r["path"],
                        "asset_type": r["asset_type"],
                        "dependencies": json.loads(r["dependencies_json"]) if r["dependencies_json"] else [],
                        "metadata": json.loads(r["metadata_json"]) if r["metadata_json"] else {},
                    })
                if results:
                    return results
            except Exception:
                pass

            # Fallback to standard LIKE matching
            pattern = f"%{cleaned_query}%"
            rows = conn.execute(
                """
                SELECT asset_id, path, asset_type, dependencies_json, metadata_json
                FROM assets
                WHERE asset_id LIKE ? OR path LIKE ? OR metadata_json LIKE ?
                LIMIT ?
                """,
                (pattern, pattern, pattern, limit),
            ).fetchall()
            for r in rows:
                results.append({
                    "asset_id": r["asset_id"],
                    "path": r["path"],
                    "asset_type": r["asset_type"],
                    "dependencies": json.loads(r["dependencies_json"]) if r["dependencies_json"] else [],
                    "metadata": json.loads(r["metadata_json"]) if r["metadata_json"] else {},
                })
        return results

    # -----------------------------------------------------------------------
    # Operation Tracking
    # -----------------------------------------------------------------------

    def record_operation_start(
        self,
        op_id: str,
        name: str,
        caller: str = "cli",
        project_id: Optional[str] = None,
        capture_id: Optional[str] = None,
        inputs: Optional[Dict[str, Any]] = None,
        parent_id: Optional[str] = None,
        status: str = "running",
        stage: Optional[str] = None,
        owner_pid: Optional[int] = None,
        owner_host: Optional[str] = None,
        timeout_s: Optional[int] = 300,
    ) -> str:
        """Record the start of an operation with owner tracking."""
        now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        resolved_pid = owner_pid
        resolved_host = owner_host if owner_host is not None else (socket.gethostname() if owner_pid is not None else None)
        with self._get_connection() as conn:
            conn.execute(
                """
                INSERT OR REPLACE INTO operations (
                    id, parent_id, name, caller, project_id, capture_id,
                    artifact_ids_json, started_at, status, stage, inputs_json, outputs_json,
                    owner_pid, owner_host, updated_at, timeout_s
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    op_id,
                    parent_id,
                    name,
                    caller,
                    project_id,
                    capture_id,
                    json.dumps([]),
                    now_iso,
                    status,
                    stage or "started",
                    json.dumps(inputs or {}),
                    json.dumps({}),
                    resolved_pid,
                    resolved_host,
                    now_iso,
                    timeout_s,
                ),
            )
        return op_id

    def heartbeat_operation(self, op_id: str) -> None:
        """Update heartbeat timestamp for a running operation."""
        now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        with self._get_connection() as conn:
            conn.execute("UPDATE operations SET updated_at = ? WHERE id = ?", (now_iso, op_id))

    def update_operation_stage(self, op_id: str, stage: str, status: Optional[str] = None) -> None:
        """Update the progress stage of a running operation."""
        now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        with self._get_connection() as conn:
            if status:
                conn.execute(
                    "UPDATE operations SET stage = ?, status = ?, updated_at = ? WHERE id = ?",
                    (stage, status, now_iso, op_id),
                )
            else:
                conn.execute(
                    "UPDATE operations SET stage = ?, updated_at = ? WHERE id = ?",
                    (stage, now_iso, op_id),
                )

    def record_operation_end(
        self,
        op_id: str,
        status: str = "succeeded",
        outputs: Optional[Dict[str, Any]] = None,
        error: Optional[str] = None,
        artifact_ids: Optional[List[str]] = None,
    ) -> None:
        """Mark an operation as completed or failed and compute duration."""
        now_dt = datetime.datetime.now(datetime.timezone.utc)
        now_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        with self._get_connection() as conn:
            row = conn.execute("SELECT started_at FROM operations WHERE id = ?", (op_id,)).fetchone()
            duration_ms = None
            if row and row["started_at"]:
                try:
                    start_dt = datetime.datetime.fromisoformat(row["started_at"].replace("Z", "+00:00"))
                    duration_ms = max(0, int((now_dt - start_dt).total_seconds() * 1000))
                except Exception:
                    pass

            conn.execute(
                """
                UPDATE operations
                SET ended_at = ?, duration_ms = ?, status = ?, stage = ?, outputs_json = ?, error = ?, artifact_ids_json = ?, updated_at = ?
                WHERE id = ?
                """,
                (
                    now_iso,
                    duration_ms,
                    status,
                    "finished" if status == "succeeded" else "failed",
                    json.dumps(outputs or {}),
                    error,
                    json.dumps(artifact_ids or []),
                    now_iso,
                    op_id,
                ),
            )

    def list_operations(
        self,
        limit: int = 100,
        offset: int = 0,
        capture_id: Optional[str] = None,
    ) -> List[OperationRecord]:
        """List recorded operations ordered by start time descending."""
        with self._get_connection() as conn:
            if capture_id:
                rows = conn.execute(
                    """
                    SELECT * FROM operations
                    WHERE capture_id = ?
                    ORDER BY started_at DESC
                    LIMIT ? OFFSET ?
                    """,
                    (capture_id, limit, offset),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT * FROM operations
                    ORDER BY started_at DESC
                    LIMIT ? OFFSET ?
                    """,
                    (limit, offset),
                ).fetchall()

            return [self._row_to_operation(r) for r in rows]

    def get_operation(self, op_id: str) -> Optional[OperationRecord]:
        """Retrieve single operation by ID."""
        with self._get_connection() as conn:
            row = conn.execute("SELECT * FROM operations WHERE id = ?", (op_id,)).fetchone()
            if not row:
                return None
            return self._row_to_operation(row)

    def reconcile_interrupted_operations(self, timeout_s: Optional[int] = None) -> int:
        """Recover expired work without marking actively running processes interrupted."""
        now_dt = datetime.datetime.now(datetime.timezone.utc)
        current_host = socket.gethostname()

        recovered_count = 0
        with self._get_connection() as conn:
            rows = conn.execute(
                "SELECT * FROM operations WHERE status IN ('running', 'queued')"
            ).fetchall()

            for r in rows:
                op_id = r["id"]
                owner_pid = r["owner_pid"] if "owner_pid" in r.keys() else None
                owner_host = r["owner_host"] if "owner_host" in r.keys() else None
                started_at = r["started_at"]
                updated_at = (r["updated_at"] if "updated_at" in r.keys() and r["updated_at"] else started_at)
                op_timeout = (r["timeout_s"] if "timeout_s" in r.keys() and r["timeout_s"] is not None else (timeout_s or 300))

                elapsed_s = 0.0
                if updated_at:
                    try:
                        last_dt = datetime.datetime.fromisoformat(updated_at.replace("Z", "+00:00"))
                        elapsed_s = max(0.0, (now_dt - last_dt).total_seconds())
                    except Exception:
                        pass

                should_interrupt = False
                reason = "Process terminated before completion"

                if owner_pid is None:
                    # Unowned operation from previous run or restart
                    should_interrupt = True
                    reason = "Process terminated before completion"
                elif owner_host == current_host:
                    if not is_process_alive(owner_pid):
                        should_interrupt = True
                        reason = f"Process {owner_pid} terminated before completion"
                    elif owner_pid == os.getpid() and op_timeout is not None and elapsed_s > op_timeout:
                        should_interrupt = True
                        reason = f"Operation timed out after {int(elapsed_s)}s"
                else:
                    # Different host
                    if op_timeout is not None and elapsed_s > op_timeout:
                        should_interrupt = True
                        reason = f"Operation on host {owner_host} expired after {int(elapsed_s)}s"

                if should_interrupt:
                    now_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
                    changed = conn.execute(
                        """
                        UPDATE operations
                        SET status = 'interrupted',
                            stage = 'interrupted',
                            ended_at = ?,
                            error = ?
                        WHERE id = ? AND status IN ('running', 'queued')
                          AND updated_at IS ?
                        """,
                        (now_iso, reason, op_id, r["updated_at"]),
                    )
                    recovered_count += changed.rowcount

        return recovered_count

    def _row_to_operation(self, row: sqlite3.Row) -> OperationRecord:
        artifact_ids = json.loads(row["artifact_ids_json"]) if row["artifact_ids_json"] else []
        inputs = json.loads(row["inputs_json"]) if row["inputs_json"] else {}
        outputs = json.loads(row["outputs_json"]) if row["outputs_json"] else {}
        return OperationRecord(
            id=row["id"],
            parent_id=row["parent_id"],
            name=row["name"],
            caller=row["caller"] or "cli",
            project_id=row["project_id"],
            capture_id=row["capture_id"],
            artifact_ids=artifact_ids,
            started_at=row["started_at"],
            ended_at=row["ended_at"],
            duration_ms=row["duration_ms"],
            status=row["status"],
            stage=row["stage"],
            inputs=inputs,
            outputs=outputs,
            error=row["error"],
        )

    # -----------------------------------------------------------------------
    # Reviews
    # -----------------------------------------------------------------------

    def save_review(
        self,
        review_id: str,
        target_type: str,
        target_id: str,
        reviewer: str,
        decision: str,
        observations: Optional[str] = None,
        hypotheses: Optional[str] = None,
        limitations: Optional[str] = None,
    ) -> ReviewRecord:
        """Save a new review or append a revision to an existing review."""
        now_iso = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        # Validate before writing: a committed invalid row would make every later get_review/list_reviews fail.
        ReviewRecord(
            id=review_id, target_type=target_type, target_id=target_id, reviewer=reviewer, decision=decision,
            observations=observations, hypotheses=hypotheses, limitations=limitations,
            created_at=now_iso, updated_at=now_iso,
        )
        with self._get_connection() as conn:
            conn.execute("BEGIN IMMEDIATE")
            existing = conn.execute("SELECT created_at FROM reviews WHERE id = ?", (review_id,)).fetchone()
            if existing:
                conn.execute(
                    """
                    UPDATE reviews
                    SET target_type = ?, target_id = ?, reviewer = ?, decision = ?,
                        observations = ?, hypotheses = ?, limitations = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        target_type,
                        target_id,
                        reviewer,
                        decision,
                        observations,
                        hypotheses,
                        limitations,
                        now_iso,
                        review_id,
                    ),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO reviews (
                        id, target_type, target_id, reviewer, decision, observations,
                        hypotheses, limitations, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        review_id,
                        target_type,
                        target_id,
                        reviewer,
                        decision,
                        observations,
                        hypotheses,
                        limitations,
                        now_iso,
                        now_iso,
                    ),
                )

            conn.execute(
                """
                INSERT INTO review_revisions (
                    review_id, reviewer, decision, observations, hypotheses, limitations, timestamp
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    review_id,
                    reviewer,
                    decision,
                    observations,
                    hypotheses,
                    limitations,
                    now_iso,
                ),
            )

            saved = self._read_review(conn, review_id)
            assert saved is not None
            return saved

    def get_review(self, review_id: str) -> Optional[ReviewRecord]:
        """Fetch a review record with all its historical revisions."""
        with self._get_connection() as conn:
            conn.execute("BEGIN")
            return self._read_review(conn, review_id)

    @staticmethod
    def _read_review(conn, review_id):
        row = conn.execute("SELECT * FROM reviews WHERE id = ?", (review_id,)).fetchone()
        if not row:
            return None

        rev_rows = conn.execute(
            "SELECT * FROM review_revisions WHERE review_id = ? ORDER BY revision_id ASC",
            (review_id,),
        ).fetchall()

        revisions = [
            ReviewRevision(
                revision_id=r["revision_id"],
                review_id=r["review_id"],
                reviewer=r["reviewer"],
                decision=r["decision"],
                observations=r["observations"],
                hypotheses=r["hypotheses"],
                limitations=r["limitations"],
                timestamp=r["timestamp"],
            )
            for r in rev_rows
        ]

        return ReviewRecord(
            id=row["id"],
            target_type=row["target_type"],
            target_id=row["target_id"],
            reviewer=row["reviewer"],
            decision=row["decision"],
            observations=row["observations"],
            hypotheses=row["hypotheses"],
            limitations=row["limitations"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            revisions=revisions,
        )

    # Revisions record save order when multiple reviews share a timestamp.
    _REVIEW_ORDER = """
        updated_at DESC,
        (SELECT MAX(revision_id) FROM review_revisions WHERE review_id = reviews.id) DESC,
        id DESC
    """

    def capture_review_decisions(self) -> Dict[str, str]:
        """Return the latest verdict per capture without loading review histories."""
        with self._get_connection() as conn:
            rows = conn.execute(f"""
                SELECT target_id, decision FROM reviews WHERE target_type = 'capture'
                ORDER BY {self._REVIEW_ORDER}
            """)
            decisions: Dict[str, str] = {}
            for row in rows:
                decisions.setdefault(row["target_id"], row["decision"])
            return decisions

    def list_reviews(
        self,
        target_type: Optional[str] = None,
        target_id: Optional[str] = None,
    ) -> List[ReviewRecord]:
        """List reviews matching target_type and/or target_id."""
        with self._get_connection() as conn:
            if target_type and target_id:
                rows = conn.execute(
                    f"SELECT id FROM reviews WHERE target_type = ? AND target_id = ? ORDER BY {self._REVIEW_ORDER}",
                    (target_type, target_id),
                ).fetchall()
            elif target_type:
                rows = conn.execute(
                    f"SELECT id FROM reviews WHERE target_type = ? ORDER BY {self._REVIEW_ORDER}",
                    (target_type,),
                ).fetchall()
            elif target_id:
                rows = conn.execute(
                    f"SELECT id FROM reviews WHERE target_id = ? ORDER BY {self._REVIEW_ORDER}",
                    (target_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    f"SELECT id FROM reviews ORDER BY {self._REVIEW_ORDER}"
                ).fetchall()

            reviews: List[ReviewRecord] = []
            for r in rows:
                rev = self.get_review(r["id"])
                if rev:
                    reviews.append(rev)
            return reviews
