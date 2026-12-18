#!/usr/bin/env bash
# Tries the Update now button with a real update on the local copy. Needs start.sh and a build from check.sh.
set -uo pipefail
export MSYS_NO_PATHCONV=1
H="$(cd "$(dirname "$0")" && pwd)"; S="$H/stack"; mkdir -p "$H/shots/update"
PW=$(docker inspect gym-db --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n 's/^POSTGRES_PASSWORD=//p')
inv() { docker exec -e PGPASSWORD="$PW" gym-db psql -h 127.0.0.1 -U postgres -d postgres -qAt -c "select private.create_invite('upd')"; }
timeout 200 docker run --rm --name gym-upd --init --ipc=host --memory 4g --cpus 6 --network container:gym-web \
  -v "$(cygpath -m "$S/live/update.mjs"):/w/update.mjs:ro" -v gym_node_modules:/w/node_modules:ro -v "$(cygpath -m "$S/dist"):/dist" -v "$(cygpath -m "$H/shots/update"):/out" -w /w \
  -e E2E_INVITES="$(inv),$(inv),$(inv)" "mcr.microsoft.com/playwright:v$(cat "$S/pw.version")-noble" node update.mjs 2>&1 | grep -v "npm notice"
exit "${PIPESTATUS[0]}"
