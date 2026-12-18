# Local test tools

The scripts are in Git; keys, logs, screenshots and builds are not (see `.gitignore`). Run with Git Bash; Docker Desktop must be running. Nothing here touches the real database.

1. `start.sh`: start the local services.
2. `check.sh <name>`: type check, unit tests and the three-browser test. Screenshots go to `shots/<name>`.
3. `fill.sh <name>`: screens with ten months of made-up training. `update.sh`: tries the Update now button.
4. `stop.sh`: stop the services.
5. `publish.sh`: only after the user approves the change. `live.sh`: test the live site.

`stack/up.sh` rebuilds the local services from scratch with every migration, then runs the unit and privacy tests.
If `gym-dev` itself is gone, from the project folder with `MSYS_NO_PATHCONV=1` set: `docker run -d --name gym-dev --memory 4g --cpus 8 -w /app -p 127.0.0.1:5173:5173 -v "$(cygpath -m "$PWD"):/app" -v gym_node_modules:/app/node_modules node:26-slim sleep infinity`, then `npm ci` inside it.
