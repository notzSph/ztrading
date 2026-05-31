#!/usr/bin/env bash
set -euo pipefail

# repo root = .../apps/api/app/scripts/../../..
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"

ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/infra/docker-compose.yml}"

# run uvicorn from apps/api
API_DIR="$ROOT_DIR/apps/api"
WEB_DIR="$ROOT_DIR/apps/web"

UVICORN_APP="${UVICORN_APP:-app.main:app}"
UVICORN_HOST="${UVICORN_HOST:-127.0.0.1}"
UVICORN_PORT="${UVICORN_PORT:-8000}"

START_WEB="${START_WEB:-1}"
WEB_START_CMD="${WEB_START_CMD:-npm start}"

echo "ROOT_DIR=$ROOT_DIR" >&2
echo "ENV_FILE=$ENV_FILE" >&2
echo "COMPOSE_FILE=$COMPOSE_FILE" >&2
echo "API_DIR=$API_DIR" >&2
echo "WEB_DIR=$WEB_DIR" >&2

[[ -f "$ENV_FILE" ]] || { echo "ERROR: missing $ENV_FILE" >&2; exit 1; }
[[ -f "$COMPOSE_FILE" ]] || { echo "ERROR: missing $COMPOSE_FILE" >&2; exit 1; }
[[ -d "$API_DIR" ]] || { echo "ERROR: missing $API_DIR" >&2; exit 1; }

start_web_in_new_terminal() {
  local web_dir="$WEB_DIR"

  [[ -d "$web_dir" ]] || {
    echo "WARN: missing $web_dir; skipping web terminal." >&2
    return 0
  }

  if ! command -v urxvt >/dev/null 2>&1; then
    echo "WARN: urxvt not found; skipping web terminal." >&2
    return 0
  fi

  echo "Opening web app in urxvt..." >&2
  urxvt -e bash -lc "cd \"$web_dir\" && $WEB_START_CMD; exec bash" >/dev/null 2>&1 &
}

# export env vars for alembic + seed + uvicorn
set -a
# shellcheck disable=SC1090
source "$ENV_FILE"
set +a

[[ -n "${DATABASE_URL:-}" ]] || { echo "ERROR: DATABASE_URL not set" >&2; exit 1; }

echo "Starting docker services..." >&2
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d

# best-effort wait for Postgres
if command -v pg_isready >/dev/null 2>&1; then
  PGHOST="${PGHOST:-localhost}"
  PGPORT="${PGPORT:-55432}"
  PGUSER="${PGUSER:-yeparesearch}"
  PGDATABASE="${PGDATABASE:-logistics_db}"

  echo "Waiting for Postgres: $PGHOST:$PGPORT db=$PGDATABASE user=$PGUSER ..." >&2
  for _ in {1..60}; do
    if pg_isready -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" >/dev/null 2>&1; then
      echo "Postgres is ready." >&2
      break
    fi
    sleep 1
  done
fi

if [[ "$START_WEB" == "1" ]]; then
  start_web_in_new_terminal
fi

cd "$API_DIR"
source "$API_DIR/.venv/bin/activate"

echo "Running migrations..." >&2
alembic upgrade head

echo "Starting uvicorn..." >&2
exec uvicorn "$UVICORN_APP" --reload --host "$UVICORN_HOST" --port "$UVICORN_PORT"