#!/usr/bin/env bash
# start_application_services.sh
#
# Start all Crate & Cargo services in the correct order using setsid.
# Kills existing services first to ensure a clean restart.
#
# Startup order:
#   1. PostgreSQL 17 (port 5433) — backend depends on it
#   2. Rust backend     (port 8008) — frontend (Inertia) depends on it
#   3. Vite frontend    (port 3003) — last, connects to backend
#
# Services are started with setsid so they survive the shell exiting.
# Logs are written to .toolchain/*.log for debugging.
#
# Usage: ./start_application_services.sh
set -euo pipefail

# ---------------------------------------------------------------------------
# Environment
# ---------------------------------------------------------------------------
export RUSTUP_HOME="$PWD/.toolchain/rustup"
export CARGO_HOME="$PWD/.toolchain/cargo"
export PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH"

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
PG_BIN_DIR="/usr/lib/postgresql/17/bin"
PGDATA="$PWD/.toolchain/pgdata"
PGSOCK="$PWD/.toolchain/pgsock"
PG_LOG="$PWD/.toolchain/pg.log"

BACKEND_BIN="$PWD/target/release/crate-and-cargo"
BACKEND_LOG="$PWD/.toolchain/backend.log"

FRONTEND_LOG="$PWD/.toolchain/frontend.log"

# ---------------------------------------------------------------------------
# Ports (from .env / vite.config.ts)
# ---------------------------------------------------------------------------
PG_PORT=5433
BACKEND_PORT=8008
FRONTEND_PORT=3003

# Source .env if present so SERVER_PORT / DATABASE_URL overrides are honored.
if [ -f .env ]; then
    set -a
    # shellcheck source=.env
    source .env
    set +a
fi

BACKEND_PORT="${SERVER_PORT:-$BACKEND_PORT}"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
log() {
    printf '[start_application_services.sh] %s\n' "$*"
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
# Step 0: Kill existing services on all ports
# ---------------------------------------------------------------------------
log "Stopping existing services for a clean restart..."

kill_by_port "$FRONTEND_PORT" "Vite frontend"
kill_by_port "$BACKEND_PORT" "Rust backend"

# PostgreSQL via pg_ctl (graceful)
if /usr/lib/postgresql/17/bin/pg_ctl -D "$PGDATA" status > /dev/null 2>&1; then
    log "Stopping existing PostgreSQL on port ${PG_PORT}..."
    /usr/lib/postgresql/17/bin/pg_ctl -D "$PGDATA" stop -m fast 2>/dev/null || true
fi

log "Waiting for ports to be released..."
for port in "$PG_PORT" "$BACKEND_PORT" "$FRONTEND_PORT"; do
    local_name=""
    case "$port" in
        "$PG_PORT")      local_name="PostgreSQL" ;;
        "$BACKEND_PORT") local_name="Rust backend" ;;
        "$FRONTEND_PORT") local_name="Vite frontend" ;;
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
# Step 1: Start PostgreSQL
# ---------------------------------------------------------------------------
log "Starting PostgreSQL 17 on port ${PG_PORT}..."
/usr/lib/postgresql/17/bin/pg_ctl \
    -D "$PGDATA" \
    -o "-p ${PG_PORT} -k ${PGSOCK} -h 127.0.0.1" \
    -l "$PG_LOG" \
    start

wait_for_port "$PG_PORT" "PostgreSQL" 30

# ---------------------------------------------------------------------------
# Step 2: Start Rust backend
# ---------------------------------------------------------------------------
log "Starting Rust backend on port ${BACKEND_PORT}..."
setsid env \
    RUSTUP_HOME="$PWD/.toolchain/rustup" \
    CARGO_HOME="$PWD/.toolchain/cargo" \
    PATH="$PWD/.toolchain/cargo/bin:$PWD/.toolchain/laravel:$PATH" \
    DATABASE_URL="postgres://postgres@127.0.0.1:${PG_PORT}/laravel" \
    "$BACKEND_BIN" > "$BACKEND_LOG" 2>&1 < /dev/null &

wait_for_port "$BACKEND_PORT" "Rust backend" 30

# ---------------------------------------------------------------------------
# Step 3: Start Vite frontend
# ---------------------------------------------------------------------------
log "Starting Vite frontend on port ${FRONTEND_PORT}..."
setsid env \
    PATH="$PATH" \
    npm run dev:vite > "$FRONTEND_LOG" 2>&1 < /dev/null &

wait_for_port "$FRONTEND_PORT" "Vite frontend" 30

# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------
log "All services are running:"
log "  PostgreSQL: 127.0.0.1:${PG_PORT}"
log "  Backend:    http://127.0.0.1:${BACKEND_PORT}"
log "  Frontend:   http://127.0.0.1:${FRONTEND_PORT}"
log ""
log "Logs:"
log "  PostgreSQL: ${PG_LOG}"
log "  Backend:    ${BACKEND_LOG}"
log "  Frontend:   ${FRONTEND_LOG}"
