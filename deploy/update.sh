#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
require_root
require_env
lock_deploy
[[ $# -eq 0 ]] || fail "Usage: update.sh"
cd "$DEPLOY_DIR/.."
[[ -z $(git status --porcelain --untracked-files=no) ]] || fail "Commit or resolve tracked source changes before updating."
before="$(git rev-parse HEAD)"
git pull --ff-only origin "$(git branch --show-current)"
cd "$DEPLOY_DIR"
after="$(git -C .. rev-parse HEAD)"
printf 'Updating source %s -> %s\n' "$before" "$after"
compose config --quiet

# Preserve the images currently serving traffic. Rebuilding a tag cannot change running containers.
for service in backend frontend; do
  id="$(compose ps -q "$service")"
  [[ -n $id ]] || fail "Service $service is not running. Use install.sh to recover an interrupted install."
  docker tag "$(docker inspect --format '{{.Image}}' "$id")" "poscoffee-$service:previous"
done
rollback_images() {
  for service in backend frontend; do
    docker tag "poscoffee-$service:previous" "poscoffee-$service:local"
  done
  compose up -d --no-build backend frontend
}
if ! compose build backend frontend || ! check_config; then
  rollback_images
  fail "Build or production configuration failed. Previous images restored. Source remains at $after."
fi

# Suspend order writes before backing up and applying migrations.
compose stop frontend backend
if ! backup="$(save_backup)"; then
  rollback_images
  fail "Backup failed. Previous runtime restored."
fi
printf 'Pre-update backup: %s\n' "$backup"
if ! compose run --rm --no-deps migrate; then
  fail "Migration failed. Web services remain stopped. Backup retained at $backup. Use restore.sh after reviewing migration failure."
fi
if ! compose up -d --no-build backend frontend || ! wait_http; then
  compose stop frontend backend || true
  fail "Updated service failed health check. Web services stopped. Backup retained at $backup. Avoid restoring over any new orders without reviewing the database."
fi
printf 'Updated and healthy: %s\n' "$after"
