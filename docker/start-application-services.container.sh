#!/usr/bin/env bash
# start-application-services.container.sh
#
# Container-adapted version of start_application_services.sh.
#
# Differences vs. the host script:
#   - Runs inside the single Docker container; paths are absolute
#     (/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust).
#   - PostgreSQL is the image's own postgres:17 binaries; if the copied
#     .toolchain/pgdata is missing or uninitialised, it is created with
#     initdb (idempotent), and the `laravel` database is ensured to exist.
#   - pgdata is chmod 700'd (Postgres refuses looser permissions).
#   - The backend is told to bind 0.0.0.0 (SERVER_HOST) so the published
#     container port is reachable from outside; the framework defaults to
#     127.0.0.1, which works on the host but not through docker-proxy.
#   - Ends with `wait` on the backend so the container stays in the
#     foreground instead of exiting after starting services.
#
# Startup order (unchanged):
#   1. PostgreSQL 17 (port 5433) — backend depends on it
#   2. Rust backend     (port 8008) — serves app + built frontend assets
set -euo pipefail

# ---------------------------------------------------------------------------
# Environment
# ---------------------------------------------------------------------------
APP_DIR="${APP_DIR:-/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust}"
cd "$APP_DIR"

# Legacy images ship the rootless toolchain under .toolchain/; the multi-stage
# image ships only the release binary. Export the toolchain only when present.
if [ -d "$PWD/.toolchain/cargo" ]; then
    export RUSTUP_HOME="$PWD/.toolchain/rustup"
    export CARGO_HOME="$PWD/.toolchain/cargo"
    export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"
fi

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
PG_BIN_DIR="/usr/lib/postgresql/17/bin"
PGDATA="$PWD/.toolchain/pgdata"
PGSOCK="$PWD/.toolchain/pgsock"
PG_LOG="$PWD/.toolchain/pg.log"

BACKEND_BIN="${BACKEND_BIN:-$PWD/target/release/crate-and-cargo}"
# Multi-stage image ships the binary at the app root.
if [ ! -x "$BACKEND_BIN" ] && [ -x "$PWD/crate-and-cargo" ]; then
    BACKEND_BIN="$PWD/crate-and-cargo"
fi
mkdir -p "$PWD/.toolchain"
BACKEND_LOG="${BACKEND_LOG:-$PWD/.toolchain/backend.log}"

# ---------------------------------------------------------------------------
# Ports (from .env / vite.config.ts)
# ---------------------------------------------------------------------------
PG_PORT=5433
BACKEND_PORT=8008

# NOTE: .env is deliberately NOT sourced here. Sourcing it as shell code is
# an injection risk, and the framework reads .env itself. Only the port the
# script health-checks is taken from the environment (SERVER_PORT), which the
# operator can export before running this script or set in compose.
BACKEND_PORT="${SERVER_PORT:-$BACKEND_PORT}"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
log() {
    printf '[start-application-services] %s\n' "$*"
}

wait_for_port() {
    local port="$1"
    local name="$2"
    local max_wait="${3:-30}"
    local i=0
    while [ "$i" -lt "$max_wait" ]; do
        if ss -tln | grep -q ":${port} "; then
            log "$name is listening on port ${port}."
            return 0
        fi
        i=$((i + 1))
        sleep 1
    done
    log "ERROR: ${name} is not listening on port ${port} after ${max_wait}s." >&2
    return 1
}

kill_by_port() {
    local port="$1"
    local name="$2"
    local pid
    pid=$(ss -tlnp | awk -v port=":${port}" '$4 ~ port {gsub(/.*pid=/, ""); gsub(/,.*/, ""); print; exit}')
    if [ -n "$pid" ]; then
        log "Stopping existing ${name} (PID ${pid}) on port ${port}..."
        kill "$pid" 2>/dev/null || true
        # Wait briefly for it to release the port
        local i=0
        while [ "$i" -lt 15 ]; do
            if ! ss -tln | grep -q ":${port} "; then
                return 0
            fi
            i=$((i + 1))
            sleep 1
        done
        log "WARNING: ${name} (PID ${pid}) did not release port ${port}; forcing kill."
        kill -9 "$pid" 2>/dev/null || true
    fi
}

# ---------------------------------------------------------------------------
# Step 0: Kill existing services on all ports (clean restart inside container)
# ---------------------------------------------------------------------------
log "Stopping existing services for a clean restart..."

kill_by_port "$BACKEND_PORT" "Rust backend"
# A stale SSR server serves stale component code after a rebuild; it must
# not outlive its backend (audit F-17).
kill_by_port 13714 "Inertia SSR server" 2>/dev/null || true

if [ -x "$PG_BIN_DIR/pg_ctl" ] && "$PG_BIN_DIR/pg_ctl" -D "$PGDATA" status > /dev/null 2>&1; then
    log "Stopping existing PostgreSQL on port ${PG_PORT}..."
    "$PG_BIN_DIR/pg_ctl" -D "$PGDATA" stop -m fast 2>/dev/null || true
fi

log "Waiting for ports to be released..."
for port in "$PG_PORT" "$BACKEND_PORT" 13714; do
    local_name=""
    case "$port" in
        "$PG_PORT")      local_name="PostgreSQL" ;;
        "$BACKEND_PORT") local_name="Rust backend" ;;
        13714)           local_name="Inertia SSR server" ;;
    esac
    i=0
    while [ "$i" -lt 30 ]; do
        if ! ss -tln | grep -q ":${port} "; then
            log "Port ${port} (${local_name}) is free."
            break
        fi
        if [ "$i" -eq 29 ]; then
            log "ERROR: Port ${port} (${local_name}) still in use after 30s." >&2
            exit 1
        fi
        i=$((i + 1))
        sleep 1
    done
done

# ---------------------------------------------------------------------------
# Step 1: PostgreSQL — initialise pgdata if needed, then start
# ---------------------------------------------------------------------------
if [ ! -s "$PGDATA/PG_VERSION" ]; then
    log "No initialised pgdata found — running initdb at ${PGDATA}..."
    "$PG_BIN_DIR/initdb" -D "$PGDATA" --auth=trust -U postgres
fi

chmod 700 "$PGDATA"
mkdir -p "$PGSOCK"

log "Starting PostgreSQL 17 on port ${PG_PORT}..."
"$PG_BIN_DIR/pg_ctl" \
    -D "$PGDATA" \
    -o "-p ${PG_PORT} -k ${PGSOCK} -h 127.0.0.1" \
    -l "$PG_LOG" \
    start

wait_for_port "$PG_PORT" "PostgreSQL" 30

# Ensure the `laravel` database exists (idempotent; the copied pgdata may
# already contain it, or may have been freshly created by initdb).
if ! "$PG_BIN_DIR/psql" -h 127.0.0.1 -p "$PG_PORT" -U postgres \
        -tAc "SELECT 1 FROM pg_database WHERE datname = 'laravel'" | grep -q 1; then
    log "Creating database 'laravel'..."
    "$PG_BIN_DIR/psql" -h 127.0.0.1 -p "$PG_PORT" -U postgres \
        -c "CREATE DATABASE laravel"
fi

# ---------------------------------------------------------------------------
# Step 2: Inertia SSR server (before the backend, which probes it once at
# startup). Non-fatal — the backend falls back to client-side rendering if
# this process is missing or dies.
#
# The environment variable wins (ENV INERTIA_SSR=true in the image, or the
# compose/`docker run` environment); the .env grep covers deployments that
# configure through a file instead. A clean image has no .env, so the env
# check is what actually enables SSR there.
# ---------------------------------------------------------------------------
SSR_ENABLED="${INERTIA_SSR:-false}"
if [ "$SSR_ENABLED" != "true" ] && grep -q "^INERTIA_SSR=true" "$APP_DIR/.env" 2>/dev/null; then
    SSR_ENABLED=true
fi

if [ "$SSR_ENABLED" = "true" ] && [ -f "$APP_DIR/bootstrap/ssr/app.js" ]; then
    log "Starting Inertia SSR server on port 13714..."
    setsid env NODE_ENV=production \
        node "$APP_DIR/bootstrap/ssr/app.js" > "$APP_DIR/.toolchain/ssr.log" 2>&1 < /dev/null &
    sleep 2
    if curl -sf -o /dev/null --max-time 3 http://127.0.0.1:13714/404; then
        log "Inertia SSR server is up."
    else
        log "WARNING: Inertia SSR server did not answer; the backend will render on the client." >&2
    fi
else
    log "INERTIA_SSR not enabled or bundle missing; rendering on the client."
fi

# ---------------------------------------------------------------------------
# Step 3: Migrations + seed (both idempotent), then start Rust backend
# ---------------------------------------------------------------------------
export DATABASE_URL="${DATABASE_URL:-postgres://postgres@127.0.0.1:${PG_PORT}/laravel}"

log "Running migrations (idempotent)..."
"$BACKEND_BIN" migrate --force --no-interaction

log "Seeding catalog (idempotent; returns early if products exist)..."
"$BACKEND_BIN" db:seed store --force --no-interaction

# ---------------------------------------------------------------------------
# Step 4: Start Rust backend
# ---------------------------------------------------------------------------
log "Starting Rust backend on port ${BACKEND_PORT}..."
setsid env \
    SERVER_HOST="${SERVER_HOST:-0.0.0.0}" \
    DATABASE_URL="$DATABASE_URL" \
    "$BACKEND_BIN" serve > "$BACKEND_LOG" 2>&1 < /dev/null &
BACKEND_PID=$!

wait_for_port "$BACKEND_PORT" "Rust backend" 30

# ---------------------------------------------------------------------------
# Summary + keep the container alive
# ---------------------------------------------------------------------------
log "All services are running:"
log "  PostgreSQL: 127.0.0.1:${PG_PORT}"
log "  Backend:    http://127.0.0.1:${BACKEND_PORT}"
log ""
log "Logs:"
log "  PostgreSQL: ${PG_LOG}"
log "  Backend:    ${BACKEND_LOG}"

# On the host the script exits after starting services; inside a container
# the main process must stay alive, so wait on the backend.
wait "$BACKEND_PID"