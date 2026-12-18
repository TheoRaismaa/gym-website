#!/usr/bin/env bash
# Type check and unit tests together, then the three-browser test. Usage: check.sh <folder for screenshots>
set -uo pipefail
export MSYS_NO_PATHCONV=1
HERE="$(cd "$(dirname "$0")" && pwd)"; S="$HERE/stack"
cd "$HERE/.." || exit 1
docker exec gym-dev bash -c 'npx tsc --noEmit > /tmp/t.log 2>&1 & a=$!; npx vitest run > /tmp/v.log 2>&1 & b=$!
wait $a; x=$?; wait $b; y=$?; echo "typecheck $x"; head -30 /tmp/t.log; echo "unit tests $y"; grep -E "Tests|FAIL|Error" /tmp/v.log; [ $x$y = 00 ]' || exit 1
ok=0
for i in $(seq 1 40); do
  docker exec gym-dev node -e "const s=AbortSignal.timeout(2000);Promise.all(['http://gym-auth:9999/health','http://gym-rest:3000/','http://gym-web:4173/'].map(u=>fetch(u,{signal:s}).then(r=>{if(r.status>=500)throw 1}))).then(()=>process.exit(0),()=>process.exit(1))" && { ok=1; break; }
  sleep 0.5
done
[ $ok = 1 ] || { echo "local services not ready"; exit 1; }
timeout 450 bash "$S/e2e.sh" > "$S/e2e.log" 2>&1; y=$?
grep -v "npm notice" "$S/e2e.log" | head -100; echo "browser tests exit $y"
mkdir -p "$HERE/shots/$1"; cp test-results/shots/*.png "$HERE/shots/$1/"
exit $y
