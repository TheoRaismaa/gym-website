#!/usr/bin/env bash
# Screens with ten months of made-up training. Usage: fill.sh <folder>. Needs the running local stack.
set -uo pipefail
export MSYS_NO_PATHCONV=1
H="$(cd "$(dirname "$0")" && pwd)"; S="$H/stack"; mkdir -p "$H/shots/$1"
PW=$(docker inspect gym-db --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n 's/^POSTGRES_PASSWORD=//p')
inv() { docker exec -e PGPASSWORD="$PW" gym-db psql -h 127.0.0.1 -U postgres -d postgres -qAt -c "select private.create_invite('fill')"; }
timeout 240 docker run --rm --name gym-fill --init --ipc=host --memory 4g --cpus 6 --network container:gym-web \
  -v "$(cygpath -m "$S/live/fill.mjs"):/w/fill.mjs:ro" -v gym_node_modules:/w/node_modules:ro -v "$(cygpath -m "$H/shots/$1"):/out" -w /w \
  -e E2E_INVITES="$(inv),$(inv)" "mcr.microsoft.com/playwright:v$(cat "$S/pw.version")-noble" node fill.mjs 2>&1 | grep -v "npm notice" | tail -25
exit "${PIPESTATUS[0]}"
