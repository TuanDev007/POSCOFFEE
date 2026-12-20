#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
require_root
require_env
lock_deploy
[[ $# -ge 2 && $# -le 3 && $1 == /* && $2 == --confirm && (${3:-} == '' || ${3:-} == --previous-images || ${3:-} == --from-windows) ]] || fail "Usage: restore.sh /absolute/path/database.dump --confirm [--previous-images|--from-windows]"
if [[ ${3:-} == --previous-images ]]; then
  for service in backend frontend; do
    docker image inspect "poscoffee-$service:previous" >/dev/null || fail "No previous image for $service."
  done
fi
dump="$(realpath -- "$1")"
verify_backup "$dump" "${3:-}"
compose exec -T db pg_restore --list <"$dump" >/dev/null

# Restore to a new database and keep the current database until recovery is proven.
suffix="$(date -u +%Y%m%d%H%M%S)_$(openssl rand -hex 4)"
stage="poscoffee_restore_$suffix"
old="poscoffee_before_$suffix"
compose exec -T db createdb -U postgres -T template0 "$stage"
compose exec -T db pg_restore -U postgres -d "$stage" --exit-on-error --single-transaction --no-owner --no-privileges <"$dump"
compose exec -T db psql -X -U postgres -d "$stage" -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM "_prisma_migrations"' >/dev/null
compose stop frontend backend
backup="$(save_backup)" || fail "Backup failed. Existing database remains intact."
printf 'Pre-restore backup: %s\n' "$backup"
compose exec -T db psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('cafe_pos', '$stage') AND pid <> pg_backend_pid();
ALTER DATABASE cafe_pos RENAME TO $old;
SQL
if ! compose exec -T db psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE $stage RENAME TO cafe_pos"; then
  compose exec -T db psql -X -U postgres -d postgres -v ON_ERROR_STOP=1 -c "ALTER DATABASE $old RENAME TO cafe_pos"
  fail "Could not switch databases. Original name restored."
fi
if [[ ${3:-} == --previous-images ]]; then
  for service in backend frontend; do
    docker tag "poscoffee-$service:previous" "poscoffee-$service:local"
  done
fi
if ! compose run --rm --no-deps migrate || ! compose up -d --no-build backend frontend || ! wait_http; then
  compose stop backend frontend || true
  fail "Restore did not become healthy. Original database preserved as $old. Restored database retained as cafe_pos for diagnosis."
fi
printf 'Restored and healthy. Previous database preserved as %s.\n' "$old"
