#!/usr/bin/env bash
docker stop -t 3 gym-web gym-rest gym-auth gym-db gym-dev >/dev/null && echo stopped
