#!/usr/bin/env bash
# Starts a throwaway local backend. Everything is named gym-* and bound to this computer only.
set -euo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"; WIN="$(cygpath -m "$HERE")"; APP="$(cd "$HERE/../.." && pwd)"
PGIMG=supabase/postgres:17.12.0.010
tag() { curl -fsS "https://hub.docker.com/v2/repositories/$1/tags?page_size=100&ordering=last_updated" | python -I -c "
import json,sys,re
t=[x['name'] for x in json.load(sys.stdin)['results'] if re.fullmatch(r'v\d+\.\d+(\.\d+)?', x['name'])]
print(max(t,key=lambda v:[int(n) for n in v[1:].split('.')]))"; }
# The versions that are known to work. Delete a.tag and r.tag to use the newest ones.
[ -s "$HERE/a.tag" ] || tag supabase/gotrue > "$HERE/a.tag"
[ -s "$HERE/r.tag" ] || tag postgrest/postgrest > "$HERE/r.tag"
AUTH=supabase/gotrue:$(cat "$HERE/a.tag"); REST=postgrest/postgrest:$(cat "$HERE/r.tag")
echo "using $AUTH and $REST"
for i in "$AUTH" "$REST"; do docker image inspect "$i" >/dev/null 2>&1 || docker pull -q "$i"; done
docker start gym-dev >/dev/null

docker rm -f gym-db gym-auth gym-rest gym-web >/dev/null 2>&1 || true
docker network inspect gym-net >/dev/null 2>&1 || docker network create gym-net >/dev/null
docker network connect gym-net gym-dev 2>/dev/null || true
PW=$(openssl rand -hex 16); SECRET=$(openssl rand -hex 32)

docker run -d --name gym-db --network gym-net --memory 1g --cpus 4 -e POSTGRES_PASSWORD="$PW" $PGIMG >/dev/null
q() { docker exec -i -e PGPASSWORD="$PW" gym-db psql -h 127.0.0.1 -U "$1" -d postgres -v ON_ERROR_STOP=1 -qAt "${@:2}"; }
until_ok() { local n=0; until "$@" >/dev/null 2>&1; do n=$((n+1)); [ $n -gt 120 ] && { echo "timed out: $*"; return 1; }; sleep 0.5; done; }
until_ok q postgres -c "select 1 from auth.users limit 1"
q supabase_admin -c "alter user supabase_auth_admin password '$PW'; alter user authenticator password '$PW';"

docker run -d --name gym-auth --network gym-net --memory 256m \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL=http://localhost:4173/auth/v1 \
  -e GOTRUE_DB_DRIVER=postgres -e "GOTRUE_DB_DATABASE_URL=postgres://supabase_auth_admin:$PW@gym-db:5432/postgres" \
  -e GOTRUE_SITE_URL=http://localhost:4173 -e GOTRUE_JWT_SECRET="$SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
  "$AUTH" >/dev/null
until_ok docker exec gym-dev node -e "fetch('http://gym-auth:9999/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))" || { docker logs --tail 20 gym-auth; exit 1; }
# After the auth service has set up its own tables, as on a real project.
for m in "$APP"/supabase/migrations/*.sql; do q postgres < "$m"; echo "applied $(basename "$m")"; done

docker run -d --name gym-rest --network gym-net --memory 256m \
  -e "PGRST_DB_URI=postgres://authenticator:$PW@gym-db:5432/postgres" -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET="$SECRET" "$REST" >/dev/null
until_ok docker exec gym-dev node -e "fetch('http://gym-rest:3000/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))" || { docker logs --tail 20 gym-rest; exit 1; }

KEY=$(docker exec -e S="$SECRET" gym-dev node -e "
const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const h=b({alg:'HS256',typ:'JWT'})+'.'+b({role:'anon',iss:'supabase',exp:4102444800});
console.log(h+'.'+c.createHmac('sha256',process.env.S).update(h).digest('base64url'))")
echo "$KEY" > "$HERE/anon.key"
mkdir -p "$HERE/dist"
docker exec -e VITE_SUPABASE_URL=http://localhost:4173 -e VITE_SUPABASE_PUBLISHABLE_KEY="$KEY" gym-dev npx vite build --outDir /tmp/webdist --emptyOutDir --logLevel error
rm -rf "$HERE/dist"; docker cp -q gym-dev:/tmp/webdist "$WIN/dist"
docker run -d --name gym-web --init --network gym-net --memory 256m -p 127.0.0.1:4173:4173 -v "$WIN/serve.mjs:/serve.mjs:ro" -v "$WIN/dist:/dist:ro" node:26-slim node /serve.mjs >/dev/null
until_ok curl -fsS http://localhost:4173/
invite() { q postgres -c "select private.create_invite('$1')"; }
echo "stack ready on http://localhost:4173"
docker exec -e TEST_SUPABASE_URL=http://gym-web:4173 -e TEST_SUPABASE_KEY="$KEY" -e TEST_INVITES="$(invite a),$(invite b)" gym-dev npx vitest run
