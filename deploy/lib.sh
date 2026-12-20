#!/usr/bin/env bash
set -Eeuo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$DEPLOY_DIR"
umask 077

fail() { printf '%s\n' "$*" >&2; exit 1; }
require_root() { [[ $EUID -eq 0 ]] || fail "Run with sudo."; }
require_env() {
  [[ -f .env && ! -L .env ]] || fail "Run install.sh first."
  [[ $(stat -c %a .env) == 600 ]] || fail "Set deploy/.env permissions to 600."
  local domain
  domain=$(get_env DOMAIN)
  valid_domain "$domain" || fail "Invalid DOMAIN in deploy/.env."
  [[ $(get_env POSTGRES_PASSWORD) =~ ^[a-f0-9]{64}$ ]] || fail "Invalid database password format."
  [[ $(get_env AI_MASTER_KEY) =~ ^[a-fA-F0-9]{64}$ ]] || fail "Invalid AI master key format."
}
valid_domain() {
  [[ ${#1} -le 253 && $1 =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]
}
compose() (
  # The backup companion and running application must use the same configuration.
  unset DOMAIN EMAIL EMAIL_USER EMAIL_PASS POSTGRES_PASSWORD JWT_SECRET JWT_REFRESH_SECRET AI_MASTER_KEY ADMIN_SETUP_TOKEN ALLOW_SIGNUP POS_STARTER_CATALOG
  docker compose -p poscoffee --env-file "$DEPLOY_DIR/.env" -f "$DEPLOY_DIR/docker-compose.yml" "$@"
)
check_config() {
  compose run --rm --no-deps -T backend node -e "require('./src/config/production').validateProductionEnv()"
}
get_env() {
  local value
  value="$(sed -n "s/^${1}=//p" .env)"
  [[ -n $value ]] || fail "Missing $1 in deploy/.env."
  printf '%s' "$value"
}
lock_deploy() {
  mkdir -p .state
  exec 9>.state/operation.lock
  flock -n 9 || fail "Another POS deployment, backup or restore is running."
}
wait_database() {
  for (( attempt=1; attempt<=60; attempt++ )); do
    if compose exec -T db pg_isready -h 127.0.0.1 -U postgres -d cafe_pos >/dev/null 2>&1; then return; fi
    sleep 2
  done
  fail "PostgreSQL did not become ready."
}
wait_http() {
  local domain
  domain="$(get_env DOMAIN)"
  for (( attempt=1; attempt<=30; attempt++ )); do
    if check_http "$domain" 2>/dev/null; then return 0; fi
    sleep 2
  done
  return 1
}
check_http() {
  curl --fail --silent --show-error --max-time 10 --resolve "$1:443:127.0.0.1" "https://$1/api/ready" | grep -Fxq '{"status":"ok"}'
}

# A custom-format PostgreSQL backup can be independently checked by pg_restore.
# Keys are kept in a private companion file to permit decryption after disaster recovery.
save_backup() {
  mkdir -p backups || return 1
  chmod 700 backups || return 1
  local stamp dump
  stamp="$(date -u +%Y%m%dT%H%M%SZ)-$(openssl rand -hex 4)" || return 1
  dump="$DEPLOY_DIR/backups/cafe_pos-$stamp.dump"
  if ! compose exec -T db pg_dump -U postgres -d cafe_pos -Fc --no-owner --no-privileges >"$dump.tmp"; then
    printf 'pg_dump failed. Temporary output: %s\n' "$dump.tmp" >&2
    return 1
  fi
  compose exec -T db pg_restore --exit-on-error --file=/dev/null <"$dump.tmp" || return 1
  install -m 600 .env "$dump.env" || return 1
  (cd backups && sha256sum "$(basename "$dump").tmp" "$(basename "$dump").env" >"$(basename "$dump").sha256.tmp") || return 1
  sed 's/\.dump\.tmp$/.dump/' "$dump.sha256.tmp" >"$dump.sha256" || return 1
  rm -- "$dump.sha256.tmp" || return 1
  mv "$dump.tmp" "$dump" || return 1
  printf '%s\n' "$dump"
}

verify_backup() {
  local dump=$1 expected_key
  [[ -f "$dump" && -f "$dump.sha256" ]] || fail "Missing archive or checksum."
  if [[ ${2:-} == --from-windows ]]; then
    # Windows backups have a separate fingerprint, never the API key itself.
    local data_hash key_hash
    data_hash=$(sha256sum "$dump" | cut -d' ' -f1)
    key_hash=$(get_env AI_MASTER_KEY | sha256sum | cut -d' ' -f1)
    [[ $(tr -d '\r\n' <"$dump.sha256") == "$data_hash $key_hash" ]] || fail "Windows archive or AI master key mismatch."
  else
    [[ -f "$dump.env" ]] || fail "Missing backup companion file."
    (cd "$(dirname -- "$dump")" && sha256sum -- "$(basename -- "$dump")" "$(basename -- "$dump").env") |
      cmp -s - "$dump.sha256" || fail "Backup checksum mismatch."
    expected_key=$(sed -n 's/^AI_MASTER_KEY=//p' "$dump.env")
    [[ $expected_key == "$(get_env AI_MASTER_KEY)" ]] || fail "Backup requires its original AI encryption key."
  fi
}
