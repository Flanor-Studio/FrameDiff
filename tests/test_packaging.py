"""Tests verifying release packaging metadata, assets, and documentation."""

from pathlib import Path
import framediff


def test_version_metadata():
    assert framediff.__version__ == "0.9.0"


def test_license_and_notices_exist():
    root = Path(__file__).resolve().parent.parent
    license_file = root / "LICENSE"
    notice_file = root / "NOTICE"

    assert license_file.is_file(), "LICENSE file must exist"
    assert "Apache License" in license_file.read_text(encoding="utf-8")

    assert notice_file.is_file(), "NOTICE file must exist"
    assert "framediff" in notice_file.read_text(encoding="utf-8")


def test_release_documentation_exist():
    root = Path(__file__).resolve().parent.parent
    changelog = root / "CHANGELOG.md"
    compatibility = root / "COMPATIBILITY.md"

    assert changelog.is_file(), "CHANGELOG.md must exist"
    assert "0.2.0" in changelog.read_text(encoding="utf-8")

    assert compatibility.is_file(), "COMPATIBILITY.md must exist"
    assert "Compatibility Policy" in compatibility.read_text(encoding="utf-8")


def test_ui_dist_assets_packaged():
    ui_dist = Path(framediff.__file__).resolve().parent / "ui_dist"
    index_html = ui_dist / "index.html"
    assets_dir = ui_dist / "assets"

    assert index_html.is_file(), "ui_dist/index.html must exist"
    assert assets_dir.is_dir(), "ui_dist/assets must exist"
    css_files = list(assets_dir.glob("*.css"))
    js_files = list(assets_dir.glob("*.js"))
    assert len(css_files) > 0, "Pre-compiled CSS asset must exist"
    assert len(js_files) > 0, "Pre-compiled JS asset must exist"
