#!/usr/bin/env bash
# Rebuilds the app, serves it and runs the browser tests with fresh invite codes.
set -uo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"; WIN="$(cygpath -m "$HERE")"; APP="$(cd "$HERE/../.." && pwd)"
docker exec -e VITE_SUPABASE_URL=http://localhost:4173 -e VITE_SUPABASE_PUBLISHABLE_KEY="$(cat "$HERE/anon.key")" gym-dev \
  sh -c 'npx tsc --noEmit && npx vite build --outDir /tmp/webdist --emptyOutDir --logLevel error' 2>&1 | grep -v -iE "configLoader|src/config|VITE_CONFIG_NATIVE|^$"
[ "${PIPESTATUS[0]}" -eq 0 ] || exit 1
# Replace the files inside the folder, because the running server has that folder mounted.
find "$HERE/dist" -mindepth 1 -delete; docker cp -q gym-dev:/tmp/webdist/. "$WIN/dist"
PW=$(docker inspect gym-db --format '{{range .Config.Env}}{{println .}}{{end}}' | sed -n 's/^POSTGRES_PASSWORD=//p')
inv() { docker exec -e PGPASSWORD="$PW" gym-db psql -h 127.0.0.1 -U postgres -d postgres -qAt -c "select private.create_invite('e2e')"; }
rm -rf "$APP/test-results/shots"
docker run --rm --name gym-e2e --init --ipc=host --memory 5g --cpus 10 --network container:gym-web \
  -v "$(cygpath -m "$APP"):/app" -v gym_node_modules:/app/node_modules -w /app \
  -e E2E_OUTPUT=/tmp/results -e E2E_INVITES="$(inv),$(inv),$(inv)" "mcr.microsoft.com/playwright:v$(cat "$HERE/pw.version")-noble" sh -c 'npx playwright test "$@"; r=$?; [ $r = 0 ] || { rm -rf test-results/failed; cp -r /tmp/results test-results/failed; }; exit $r' sh "$@"
