#!/usr/bin/env bash
# Starts the local test services. Docker Desktop must be running. If they are gone, run stack/up.sh.
docker start gym-dev gym-db >/dev/null || exit 1
n=0; until docker exec gym-db pg_isready -q -h 127.0.0.1; do n=$((n+1)); [ $n -gt 120 ] && exit 1; sleep 0.5; done
docker start gym-auth gym-rest gym-web >/dev/null
