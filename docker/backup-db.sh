#!/usr/bin/env bash
# Backup the container's PostgreSQL database to ./backups/ (gitignored).
#
# The demo container's pgdata is a volume now, but a volume is not a backup:
# this dumps the catalog, accounts, orders and carts so a bad migration or a
# lost container can be recovered from.
#
# Usage (from the repo root):
#   ./docker/backup-db.sh                      # dumps to ./backups/
#   ./docker/backup-db.sh | gzip > dump.sql.gz  # pipe anywhere
#
# Restore:
#   ssh -p 2222 -i ~/.ssh/id_ed25519_laravel_container pete@localhost \
#     'psql -h 127.0.0.1 -p 5433 -U postgres -d laravel' < backups/<file>.sql
set -euo pipefail

SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519_laravel_container}"
SSH_PORT="${SSH_PORT:-2222}"
BACKUPS_DIR="${BACKUPS_DIR:-./backups}"

mkdir -p "$BACKUPS_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="$BACKUPS_DIR/laravel-$STAMP.sql"

echo "Dumping laravel database from the container..."
ssh -i "$SSH_KEY" -p "$SSH_PORT" pete@localhost \
    'pg_dump -h 127.0.0.1 -p 5433 -U postgres --no-owner --no-privileges laravel' > "$OUT"

gzip -f "$OUT"
echo "Wrote ${OUT}.gz ($(du -h "${OUT}.gz" | cut -f1))"
