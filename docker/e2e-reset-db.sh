#!/usr/bin/env bash
# Reset the demo database for a Playwright run against the live container.
#
# CI runs the suite against a fresh database, but repeated runs against the
# container consume the demo stock (each journey test buys real units) until
# the tests hit honest sold-out paths. This tops the catalog back up to the
# seeder values and clears carts, so a suite run always starts from the same
# state. Orders and accounts are kept — they are the demo's history.
#
# Usage (from the repo root):
#   ./docker/e2e-reset-db.sh
set -euo pipefail

SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519_laravel_container}"
SSH_PORT="${SSH_PORT:-2222}"

echo "Topping product stock back to seeder values and clearing carts..."
ssh -i "$SSH_KEY" -p "$SSH_PORT" pete@localhost \
    'psql -h 127.0.0.1 -p 5433 -U postgres -d laravel' << 'SQL'
BEGIN;
DELETE FROM cart_items;
DELETE FROM carts;
UPDATE products SET stock = 40 WHERE slug = 'field-notes-no-1';
UPDATE products SET stock = 18 WHERE slug = 'enamel-camp-mug';
UPDATE products SET stock = 12 WHERE slug = 'canvas-utility-tote';
UPDATE products SET stock = 60 WHERE slug = 'brass-key-clip';
UPDATE products SET stock = 24 WHERE slug = 'wool-blend-socks';
UPDATE products SET stock = 0  WHERE slug = 'desk-brush';
COMMIT;
SELECT slug, stock FROM products ORDER BY id;
SQL

echo "Demo database reset."
