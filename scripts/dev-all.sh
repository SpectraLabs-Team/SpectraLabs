#!/usr/bin/env bash
# Single-command local dev launcher (MV-010):
# Starts spectra-api, spectra-worker, and the Next.js dashboard together.
# Requires Postgres to already be running (matching DATABASE_URL in web/frontend/.env.local).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="$ROOT_DIR/web/frontend/.env.local"

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
else
  echo "Warning: $ENV_FILE not found; relying on current environment variables." >&2
fi

echo "[dev-all] Ensuring spectra-api and spectra-worker are built..."
cargo build -p spectra-api --bins --manifest-path "$ROOT_DIR/Cargo.toml"

API_BIN="$ROOT_DIR/target/debug/spectra-api"
WORKER_BIN="$ROOT_DIR/target/debug/spectra-worker"

PIDS=()
cleanup() {
  echo ""
  echo "[dev-all] Shutting down services..."
  for pid in "${PIDS[@]:-}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "[dev-all] Starting spectra-api..."
"$API_BIN" &
PIDS+=($!)

echo "[dev-all] Starting spectra-worker..."
"$WORKER_BIN" &
PIDS+=($!)

echo "[dev-all] Starting Next.js dashboard on http://localhost:3000..."
(cd "$ROOT_DIR/web/frontend" && npm run dev) &
PIDS+=($!)

wait -n "${PIDS[@]}"
