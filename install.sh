#!/bin/sh
set -eu

VERSION=0.7.0
WHEEL="https://github.com/Flanor-Studio/FrameDiff/releases/download/v${VERSION}/framediff-${VERSION}-py3-none-any.whl"
uv tool install "framediff[ui] @ ${WHEEL}"
if ! "$(uv tool dir --bin)/framediff" completion --install; then
    echo "FrameDiff is installed. See 'framediff help completion' for shell setup." >&2
fi
