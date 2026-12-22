#!/usr/bin/env bash
# One command to start the whole demo: MongoDB 9 + data browser in Docker, then the API with the
# data generator page. Picks free ports if the defaults are taken. Ctrl+C stops the API;
# `npm run db:down` stops the containers.
set -euo pipefail
cd "$(dirname "$0")/.."

listening() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
# Next port at or above $1 that nothing listens on and that is not already chosen (in $CHOSEN).
CHOSEN=" "
free_port() {
  local p=$1
  while listening "$p" || [[ "$CHOSEN" == *" $p "* ]]; do p=$((p + 1)); done
  echo "$p"
}
reserve() { CHOSEN="$CHOSEN$1 "; }

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker, then run: npm run demo" >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Installing dependencies (npm install)..."
  npm install
fi

# Reuse our own running containers; otherwise pick free ports.
if existing=$(docker compose port mongo 27017 2>/dev/null) && [ -n "$existing" ]; then
  MONGO_PORT=${existing##*:}
else
  MONGO_PORT=$(free_port "${MONGO_PORT:-27017}")
fi
reserve "$MONGO_PORT"
if existing=$(docker compose --profile ui port mongo-ui 8081 2>/dev/null) && [ -n "$existing" ]; then
  MONGO_UI_PORT=${existing##*:}
else
  MONGO_UI_PORT=$(free_port "${MONGO_UI_PORT:-8081}")
fi
reserve "$MONGO_UI_PORT"
APP_PORT=$(free_port "${PORT:-3000}")
reserve "$APP_PORT"
export MONGO_PORT MONGO_UI_PORT

docker compose --profile ui up -d --wait

export PORT="$APP_PORT"
export MONGODB_URI="mongodb://localhost:${MONGO_PORT}"

cat <<EOF

  Demo is up
    App + data generator : http://localhost:${APP_PORT}
    Data browser (Mongo) : http://localhost:${MONGO_UI_PORT}
    MongoDB URI          : ${MONGODB_URI}   (no auth)
    Bruno                : set baseUrl to http://localhost:${APP_PORT}
    Stop                 : Ctrl+C here, then: npm run db:down

EOF
exec npm run dev
