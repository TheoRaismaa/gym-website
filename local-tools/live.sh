#!/usr/bin/env bash
# Tests the live site in Chromium and WebKit. Creates no accounts and changes nothing.
set -uo pipefail
export MSYS_NO_PATHCONV=1
S="$(cd "$(dirname "$0")" && pwd)/stack"
timeout 150 docker run --rm --name gym-live --init --ipc=host --memory 4g --cpus 8 -v "$(cygpath -m "$S/live/live.mjs"):/w/live.mjs:ro" -v gym_node_modules:/w/node_modules:ro -w /w \
  "mcr.microsoft.com/playwright:v$(cat "$S/pw.version")-noble" node live.mjs 2>&1 | grep -v "npm notice"
L=${PIPESTATUS[0]}; echo "live test exit $L"; exit "$L"
