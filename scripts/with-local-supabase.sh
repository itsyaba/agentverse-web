#!/usr/bin/env bash
# Run a command with connection settings from the local Supabase stack
# (`pnpm db:start`). Values are local development defaults, never production keys.
set -euo pipefail
cd "$(dirname "$0")/.."
status="$(pnpm exec supabase status -o env 2>/dev/null)" || {
  echo "Local Supabase is not running. Start it with: pnpm db:start" >&2
  exit 1
}
eval "$(printf '%s\n' "$status" | grep -E '^[A-Z_]+=' | sed 's/^/export SB_/')"
export DATABASE_URL="${DATABASE_URL:-$SB_DB_URL}"
export SUPABASE_URL="${SUPABASE_URL:-$SB_API_URL}"
export SUPABASE_ANON_KEY="${SUPABASE_ANON_KEY:-$SB_ANON_KEY}"
export SUPABASE_SERVICE_ROLE_KEY="${SUPABASE_SERVICE_ROLE_KEY:-$SB_SERVICE_ROLE_KEY}"
unset $(compgen -v SB_)
exec "$@"
