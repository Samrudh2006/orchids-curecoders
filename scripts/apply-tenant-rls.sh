#!/usr/bin/env bash
# Apply prisma/migrations/20261211150000_tenant_rls/migration.sql to a real
# database and show the policy state before and after.
#
#   DIRECT_URL=postgresql://... scripts/apply-tenant-rls.sh            # dry run: applies then rolls back
#   DIRECT_URL=postgresql://... scripts/apply-tenant-rls.sh --apply    # commits
#
# The migration only creates functions, policies and grants. It changes no data,
# and the whole file runs in one transaction, so a failure leaves the database
# exactly as it was.
set -euo pipefail

MIGRATION="$(dirname "$0")/../prisma/migrations/20261211150000_tenant_rls/migration.sql"
URL="${DIRECT_URL:-${DATABASE_URL:-}}"
if [ -z "$URL" ]; then
  echo "Set DIRECT_URL (preferred, unpooled) or DATABASE_URL to the target database." >&2
  exit 1
fi
# psql rejects Prisma's ?schema= parameter; drop it and keep everything else
# (sslmode and friends matter for hosted databases).
URL="$(printf '%s' "$URL" | sed -E 's/[?&]schema=[^&]*//g' | sed -E 's/&/?/')"

if [ ! -f "$MIGRATION" ]; then
  echo "Migration not found at $MIGRATION" >&2
  exit 1
fi

show_policies() {
  psql "$URL" -v ON_ERROR_STOP=1 -At -F ' ' -c \
    "SELECT tablename, policyname FROM pg_policies WHERE schemaname='public' ORDER BY 1,2"
}

echo "== policies before"
before="$(show_policies)"; echo "${before:-  (none)}"

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
{
  echo "BEGIN;"
  cat "$MIGRATION"
  if [ "${1:-}" = "--apply" ]; then echo "COMMIT;"; else echo "ROLLBACK;"; fi
} > "$tmp"

echo "== running migration"
psql "$URL" -v ON_ERROR_STOP=1 -q -f "$tmp"

echo "== policies after"
after="$(show_policies)"; echo "${after:-  (none)}"

if [ "${1:-}" = "--apply" ]; then
  echo "== committed"
else
  echo "== rolled back (dry run; pass --apply to commit)"
fi
