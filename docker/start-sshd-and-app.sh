#!/usr/bin/env bash
# start-sshd-and-app.sh
#
# Starts sshd on port 2222 (key-based auth only) in the background, then
# launches the Crate & Cargo application services (PostgreSQL + Rust backend).
#
# Intended as the container CMD for the SSH-enabled image built from
# Dockerfile.ssh.
set -euo pipefail

APP_DIR="${APP_DIR:-/app/crate-Cargo-a-POC-store-built-on-Laravel-Rust}"
cd "$APP_DIR"

# Remove stale postmaster.pid from previous runs (common when image is committed
# while PostgreSQL was running)
if [ -f "$APP_DIR/.toolchain/pgdata/postmaster.pid" ]; then
    echo "[start-sshd-and-app] Removing stale postmaster.pid..."
    rm -f "$APP_DIR/.toolchain/pgdata/postmaster.pid"
fi

# ---------------------------------------------------------------------------
# Start sshd in the background (pete can bind to port 2222, >1024)
# ---------------------------------------------------------------------------
if [ -x /usr/sbin/sshd ]; then
    # Host keys live in a pete-owned directory and are generated on first
    # start, so each container gets its own host identity instead of sharing
    # keys baked into the image.
    HOST_KEY_DIR="$HOME/.ssh/host_keys"
    if [ ! -f "$HOST_KEY_DIR/ssh_host_ed25519_key" ]; then
        echo "[start-sshd-and-app] Generating SSH host keys..."
        mkdir -p "$HOST_KEY_DIR"
        chmod 700 "$HOST_KEY_DIR"
        ssh-keygen -t rsa -b 3072 -f "$HOST_KEY_DIR/ssh_host_rsa_key" -N "" -q
        ssh-keygen -t ecdsa -b 256 -f "$HOST_KEY_DIR/ssh_host_ecdsa_key" -N "" -q
        ssh-keygen -t ed25519 -f "$HOST_KEY_DIR/ssh_host_ed25519_key" -N "" -q
    fi
    echo "[start-sshd-and-app] Starting sshd on port 2222..."
    /usr/sbin/sshd -f /etc/ssh/sshd_config -D &
    SSHD_PID=$!
    echo "[start-sshd-and-app] sshd started (PID ${SSHD_PID})."
else
    echo "[start-sshd-and-app] WARNING: /usr/sbin/sshd not found." >&2
fi

# ---------------------------------------------------------------------------
# Run the application services (this blocks; sshd keeps running in bg)
# ---------------------------------------------------------------------------
exec start-application-services.sh