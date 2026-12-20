"""Native-pixel comparisons and their revision-scoped, portable policies."""

import json
import os
from pathlib import Path
import tempfile
from urllib.parse import urlencode
from uuid import uuid4

from PIL import Image, ImageChops, ImageDraw, ImageOps, ImageStat

from .media import get_decoder_version

from .history_media import digest, packed, variant_key


def prepare_policies(policies, subjects, revision):
    from .history import lookup

    prepared = []
    for policy in policies:
        subject = lookup(subjects, policy.subject)
        if subject["retired"]:
            raise ValueError("Cannot set a comparison policy for a retired subject")
        prepared.append(dict(policy.model_dump(exclude={"subject"}), id=f"policy_{uuid4().hex}",
                             subject=subject["id"], revision=revision,
                             variant_key=variant_key(policy.variant) if policy.variant is not None else None))
    if len({(p["subject"], p["variant_key"]) for p in prepared}) != len(prepared):
        raise ValueError("Submit one comparison policy per subject and variant scope")
    return prepared


def index_policies(conn, project, revision, policies):
    for policy in policies:
        if policy["revision"] != revision or not conn.execute(
            "SELECT 1 FROM vh_subjects WHERE project=? AND rev=? AND id=?", (project, revision, policy["subject"]),
        ).fetchone():
            raise ValueError("Comparison policy refers to an unknown revision or subject")
        conn.execute("INSERT INTO vh_pixel_policies VALUES (?,?,?,?,?,?)",
                     (policy["id"], project, revision, policy["subject"], policy["variant_key"], packed(policy)))


def pixel_policy(conn, project, revision, subject, variant):
    while revision:
        row = conn.execute("""SELECT data FROM vh_pixel_policies WHERE project=? AND rev=? AND subject=?
            AND (variant=? OR variant IS NULL) ORDER BY variant IS NULL, rowid DESC LIMIT 1""",
            (project, revision, subject, variant)).fetchone()
        if row:
            return json.loads(row[0])
        row = conn.execute("SELECT data FROM vh_revisions WHERE project=? AND rev=?", (project, revision)).fetchone()
        revision = json.loads(row[0])["map_parent"] if row else None
    return None


def pixel_artifact(history, artifact):
    if len(artifact) != 64 or any(c not in "0123456789abcdef" for c in artifact):
        raise ValueError("Unknown comparison image")
    path: Path = history.media.cache / f"pixels-{artifact}.png"
    if path.is_symlink() or not path.resolve().is_relative_to(history.store.base_dir):
        raise ValueError("Derived media path is outside the artifact store")
    return path


def _save_visual(history, key, mode, image):
    artifact = digest([*key, mode])
    path = pixel_artifact(history, artifact)
    if not path.is_file():
        with tempfile.TemporaryDirectory(dir=path.parent) as stage:
            tmp = Path(stage) / "image.png"
            image.save(tmp)
            os.replace(tmp, path)
    return "/api/v1/history/pixels/" + artifact + "?" + urlencode({"project": history.project})


def _frame(history, observation, crop):
    ordinal = observation.get("frame", {}).get("identity", {}).get("ordinal", 0)
    path, _ = history.media.frame(observation, ordinal, crop)
    with Image.open(path) as im:
        return ImageOps.exif_transpose(im).convert("RGBA")


def _pixel_delta(base, head, mask, tolerance):
    # Compare alpha as well as color. Ignore invisible RGB under fully transparent pixels.
    if base.getextrema()[3][0] == head.getextrema()[3][0] == 255:
        red, green, blue, alpha = ImageChops.difference(base, head).split()
    else:
        a = Image.alpha_composite(Image.new("RGBA", base.size, (0, 0, 0, 255)), base)
        b = Image.alpha_composite(Image.new("RGBA", head.size, (0, 0, 0, 255)), head)
        red, green, blue, _ = ImageChops.difference(a, b).split()
        alpha = ImageChops.difference(base.getchannel("A"), head.getchannel("A"))
    delta = ImageChops.lighter(ImageChops.lighter(red, green), ImageChops.lighter(blue, alpha))
    delta = ImageChops.multiply(delta, mask)
    return delta, sum(delta.histogram()[tolerance + 1:])


def luminance_similarity(before, after, mask):
    """Global luminance SSIM on unmasked pixels composited over black."""
    a, b = (ImageChops.multiply(image.convert("L"), image.getchannel("A")) for image in (before, after))
    left, right = (ImageStat.Stat(image, mask) for image in (a, b))
    x, y = left.mean[0], right.mean[0]
    variance = left.var[0] + right.var[0]
    mse = ImageStat.Stat(ImageChops.difference(a, b), mask).rms[0] ** 2
    twice_covariance = variance + (x-y)**2 - mse
    c1, c2 = (0.01 * 255)**2, (0.03 * 255)**2
    return (2*x*y + c1) * (twice_covariance + c2) / ((x*x + y*y + c1) * (variance + c2))


def _repeat_variation(history, conn, obs, subject, image, mask, tolerance, compared, crop, *, links=False):
    # A repeat must be an independent run on the same revision and build/variant.
    rows = conn.execute("""SELECT o.data FROM vh_observations o LEFT JOIN vh_assignments a
        ON a.project=o.project AND a.rev=o.rev AND a.observation=o.id
        WHERE o.project=? AND o.rev=? AND o.variant=? AND coalesce(a.subject,o.subject)=?
        ORDER BY o.rowid DESC""", (history.project, obs["revision"], obs["variant_key"], subject))
    ratios, samples, seen = [], [], {obs["run"]}
    build_fields = ("build", "build_version", "build_identity", "commit", "dirty_digest", "content_digest")
    producer = obs.get("producer_manifest", {})
    for row in rows:
        candidate = json.loads(row[0])
        other_producer = candidate.get("producer_manifest", {})
        if (candidate["run"] in seen or candidate.get("end_ms") is not None or
                any(producer.get(key) != other_producer.get(key) for key in build_fields) or
                any(candidate["media"][axis] != obs["media"][axis] for axis in ("width", "height")) or
                (crop and candidate.get("region") != obs.get("region"))):
            continue
        try:
            other = _frame(history, candidate, crop)
        except (ValueError, OSError):
            continue
        if other.size != image.size:
            continue
        _, count = _pixel_delta(image, other, mask, tolerance)
        ratios.append(count / compared)
        samples.append(candidate["id"])
        seen.add(candidate["run"])
        if len(ratios) == 8:
            break
    return dict(repeats=len(ratios), min_changed_ratio=min(ratios, default=None),
                max_changed_ratio=max(ratios, default=None), **({"observations": samples} if links else {}))


def compare_pixels(history, conn, revision, subject, baseline, candidate, crop=None, *, diagnostics=True, regions=False):
    """Compare original frames in a shared native coordinate space."""
    if not baseline or not candidate:
        return {"status": "missing_evidence"}
    size = [candidate["media"][axis] for axis in ("width", "height")]
    if size != [baseline["media"][axis] for axis in ("width", "height")]:
        return {"status": "incompatible_viewports", "candidate_viewport": size,
                "baseline_viewport": [baseline["media"][axis] for axis in ("width", "height")]}
    if baseline["variant_key"] != candidate["variant_key"]:
        return {"status": "incompatible_variants"}
    if crop is None:
        if baseline.get("region") != candidate.get("region"):
            return {"status": "incompatible_regions"}
        crop = bool(candidate.get("region"))
    if crop and (not candidate.get("region") or baseline.get("region") != candidate["region"]):
        return {"status": "incompatible_regions"}
    x, y, w, h = candidate["region"] if crop else [0, 0, *size]
    policy = pixel_policy(conn, history.project, revision, subject, candidate["variant_key"])
    masks = policy["masks"] if policy else []
    tolerance = policy["channel_tolerance"] if policy else 0
    allowed_ratio = policy["allowed_changed_ratio"] if policy else 0
    mask = Image.new("L", (w, h), 255)
    draw = ImageDraw.Draw(mask)
    for mx, my, mw, mh in masks:
        if mx + mw > size[0] or my + mh > size[1]:
            return {"status": "mask_outside_viewport", "policy": policy}
        draw.rectangle((mx - x, my - y, mx + mw - x - 1, my + mh - y - 1), fill=0)
    compared = mask.histogram()[255]
    if not compared:
        return {"status": "fully_masked", "policy": policy}
    try:
        old, new = (_frame(history, item, crop) for item in (baseline, candidate))
    except (ValueError, OSError, RuntimeError) as exc:
        return {"status": "unavailable", "reason": str(exc)}
    if old.size != (w, h) or new.size != (w, h):
        return {"status": "incompatible_viewports", "baseline_viewport": list(old.size),
                "candidate_viewport": list(new.size)}
    delta, count = _pixel_delta(old, new, mask, tolerance)
    ratio = count / compared
    result = dict(status="compared", dimensions=[w, h], region=[x, y, w, h], policy=policy,
                  changed_pixels=count, compared_pixels=compared, masked_pixels=w * h - compared,
                  changed_ratio=ratio, within_tolerance=ratio <= allowed_ratio,
                  nominate_for_review=ratio > allowed_ratio)
    if not diagnostics:
        return result
    result["global_luminance_ssim"] = luminance_similarity(old, new, mask)
    positions = [[o["media"]["sha256"], o.get("frame", {}).get("identity", {}).get("ordinal", 0)]
                 for o in (baseline, candidate)]
    decoder = get_decoder_version() if "frame" in baseline or "frame" in candidate else None
    key = ["pixel-comparison-v3", Image.__version__, decoder, positions, [x, y, w, h], masks, tolerance]
    overlay = _save_visual(history, key, "overlay", Image.blend(old, new, 0.5))
    diff_image = delta.point(lambda v: 0 if v <= tolerance else max(48, v))
    diff = _save_visual(history, key, "diff", diff_image)
    if regions:
        from .history_regions import changed_regions

        cached = pixel_artifact(history, digest([*key, "regions-v1"])).with_suffix(".json")
        if cached.is_file() and not cached.is_symlink():
            result["regions"] = json.loads(cached.read_text(encoding="utf-8"))
        else:
            result["regions"] = changed_regions(diff_image.point([0] + [255] * 255), (x, y))
            with tempfile.TemporaryDirectory(dir=cached.parent) as stage:
                tmp = Path(stage) / "regions.json"
                tmp.write_text(packed(result["regions"]), encoding="utf-8")
                os.replace(tmp, cached)
    return dict(result, visuals=dict(overlay=overlay, diff=diff),
                variation={side: _repeat_variation(history, conn, item, subject, frame, mask, tolerance, compared, crop, links=regions)
                           for side, item, frame in (("baseline", baseline, old), ("candidate", candidate, new))})


def compare_with_pixels(history, subject, head, *, crop=None, regions=False, **kwargs):
    from .history_compare import compare_revisions

    result = compare_revisions(history, subject, head, **kwargs)
    candidate = (result.get("head") or {}).get("exact")
    baseline = (result.get("base") or {}).get("exact")
    if candidate and baseline and "end_ms" not in baseline and "end_ms" not in candidate:
        if result["status"] == "incompatible":
            if any(candidate["media"][axis] != baseline["media"][axis] for axis in ("width", "height")):
                result["pixels"] = {
                    "status": "incompatible_viewports",
                    "candidate_viewport": [candidate["media"][axis] for axis in ("width", "height")],
                    "baseline_viewport": [baseline["media"][axis] for axis in ("width", "height")],
                }
            elif candidate["variant_key"] != baseline["variant_key"]:
                result["pixels"] = {"status": "incompatible_variants"}
            else:
                result["pixels"] = {"status": "incompatible_regions"}
            return result
        with history.catalog._get_connection() as conn:
            conn.execute("BEGIN")
            result["pixels"] = compare_pixels(history, conn, result["head"]["revision"],
                                              result["subject"], baseline, candidate, crop, regions=regions)
    return result
