#!/usr/bin/env bash
# ONLY after the user has approved this exact change. Commits, pushes to main, waits for the deploy and tests the live site.
# Usage: git add the files first, then publish.sh <commit message file> <new text that must be in the live app>
set -uo pipefail
H="$(cd "$(dirname "$0")" && pwd)"; R=TheoRaismaa/gym-website; U=https://theoraismaa.github.io/gym-website/
cd "$H/.." || exit 1
[ -s "${1:-}" ] && [ -n "${2:-}" ] || { echo "usage: publish.sh <message file> <text>"; exit 1; }
entry() { curl -fsS -m 15 "$U" | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1; }
OLD=$(entry); git diff --cached --name-only
git diff --cached | grep -nE "sb_(secret|publishable)_[A-Za-z0-9]|eyJ[A-Za-z0-9_-]{20}|@gmail|[a-z]{20}\.supabase\.co" && { echo "private data found, stopping"; exit 1; }
git commit -q -F "$1" || exit 1
git log -1 --format='%h %an <%ae>'; git push -q origin main || exit 1
SHA=$(git rev-parse HEAD); RUN=""
for i in $(seq 1 30); do RUN=$(gh run list -R $R --commit "$SHA" --json databaseId --jq '.[0].databaseId // empty'); [ -n "$RUN" ] && break; sleep 2; done
[ -n "$RUN" ] || { echo "no deployment started"; exit 1; }
timeout 240 gh run watch "$RUN" -R $R --exit-status --interval 5 >/dev/null 2>&1 || { gh run view "$RUN" -R $R --log-failed | tail -30; exit 1; }
NEW=$OLD; for i in $(seq 1 40); do NEW=$(entry); [ -n "$NEW" ] && [ "$NEW" != "$OLD" ] && break; sleep 3; done
[ -n "$NEW" ] && [ "$NEW" != "$OLD" ] || { echo "still serving the old version"; exit 1; }
JS=$(curl -fsS -m 20 "$U$NEW") || exit 1
[[ "$JS" == *"$2"* ]] && echo "PASS the change is live" || { echo "FAIL text missing"; exit 1; }
bash "$H/live.sh"
