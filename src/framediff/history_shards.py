"""Validate staged producer manifests before a single CI publication."""

import json

from pydantic import Field

from .history_authoring import Input, Session, read_model
from .history_media import digest
from .media import compute_file_hash


class Shard(Input):
    index: int = Field(ge=0)
    count: int = Field(ge=1, le=1000)
    session: str
    sha256: dict[str, str]


def assemble(session, paths):
    if session.clips or session.recording_error or not session.submission:
        raise ValueError("A shard coordinator requires a submission ID and no recordings of its own")
    group = {}
    expected_count = None
    identity = session.model_dump(exclude={"clips", "recording_error"})
    for path in paths:
        shard = read_model(Shard, path)
        if expected_count is None:
            expected_count = shard.count
        if shard.count != expected_count or shard.index >= shard.count:
            raise ValueError("Shard count or index does not match the suite")
        root = path.resolve().parent

        def checked(name, directory):
            resolved = (directory / name).resolve()
            if not resolved.is_relative_to(root):
                raise ValueError("Shard files must stay inside their artifact directory")
            relative = resolved.relative_to(root).as_posix()
            if shard.sha256.get(relative) != compute_file_hash(resolved):
                raise ValueError(f"Missing or changed shard input: {relative}")
            return resolved

        manifest = checked(shard.session, root)
        worker = read_model(Session, manifest)
        if worker.model_dump(exclude={"clips", "recording_error"}) != identity:
            raise ValueError("Shard revision, branch or submission does not match the coordinator")
        clips = []
        for clip in worker.clips:
            inputs = {"file": str(checked(clip.file, manifest.parent))}
            if isinstance(clip.events, str):
                inputs["events"] = str(checked(clip.events, manifest.parent))
            clips.append(clip.model_copy(update=inputs))
        fingerprint = digest([shard.session, shard.sha256])
        if shard.index in group and group[shard.index][0] != fingerprint:
            raise ValueError(f"Conflicting retry for shard {shard.index}")
        group[shard.index] = (fingerprint, clips, worker.recording_error)
    missing = sorted(set(range(expected_count or 0)) - group.keys())
    if missing:
        raise ValueError(f"Missing shards: {json.dumps(missing)}")
    return session.model_copy(update=dict(
        clips=[clip for index in sorted(group) for clip in group[index][1]],
        recording_error=next((part[2] for part in group.values() if part[2]), None)))
