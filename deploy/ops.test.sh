#!/usr/bin/env bash
# Isolated checks. No Docker daemon or production database is accessed.
set -Eeuo pipefail
test_dir="$(mktemp -d)"
trap 'rm -rf -- "$test_dir"' EXIT
mkdir -p "$test_dir/deploy" "$test_dir/bin"
cp "$(dirname -- "${BASH_SOURCE[0]}")"/{lib,backup,restore,healthcheck}.sh "$test_dir/deploy/"
cat >"$test_dir/deploy/.env" <<EOF
DOMAIN=pos.example.invalid
AI_MASTER_KEY=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
EOF
chmod 600 "$test_dir/deploy/.env"
cat >"$test_dir/bin/docker" <<'EOF'
#!/usr/bin/env bash
case "$*" in
  *pg_dump*)
    [[ ${FAIL_BACKUP:-0} == 0 ]] || exit 2
    printf 'fake archive'
    ;;
  *pg_restore*)
    cat >/dev/null
    [[ ${FAIL_CHECK:-0} == 0 ]]
    ;;
  *createdb*|*pg_isready*|*'stop frontend backend'*|*'up -d --no-build'*|*'run --rm --no-deps migrate'*) ;;
  *psql*) cat >/dev/null ;;
  *) exit 3 ;;
esac
EOF
cat >"$test_dir/bin/curl" <<'EOF'
#!/usr/bin/env bash
printf '%s' "${RESPONSE:-}"
EOF
export RESPONSE='{"status":"ok"}'
chmod +x "$test_dir/bin/curl"
chmod +x "$test_dir/bin/docker"
export PATH="$test_dir/bin:$PATH"
source "$test_dir/deploy/lib.sh"
require_env
if valid_domain '-bad.example' || valid_domain 'bad..example' || valid_domain 'pos.example/'; then
  fail "Invalid domain accepted."
fi
[[ $(get_env DOMAIN) == pos.example.invalid ]]
dump="$(save_backup)"
[[ -f $dump && -f $dump.env && -f $dump.sha256 ]]
(cd backups && sha256sum -c "$(basename "$dump").sha256")
verify_backup "$dump"
cp "$dump" fixture.dump
printf '%s %s\r\n' "$(sha256sum fixture.dump | cut -d' ' -f1)" "$(get_env AI_MASTER_KEY | sha256sum | cut -d' ' -f1)" >fixture.dump.sha256
verify_backup "$DEPLOY_DIR/fixture.dump" --from-windows
printf x >>fixture.dump
if ( verify_backup "$DEPLOY_DIR/fixture.dump" --from-windows ); then fail "Corrupt Windows backup accepted."; fi
if RESPONSE='<html>' check_http pos.example.invalid; then fail "HTML accepted as API readiness."; fi
if FAIL_BACKUP=1 save_backup; then
  fail "Failed dump incorrectly accepted."
fi
if FAIL_CHECK=1 save_backup; then
  fail "Unverifiable dump incorrectly accepted."
fi
[[ $(find backups -type f -name '*.dump' | wc -l) -eq 1 ]]
if [[ $EUID == 0 ]]; then
  bash healthcheck.sh
  if FAIL_BACKUP=1 bash backup.sh --retain-days 14; then fail "Failed backup exited successfully."; fi
  if bash restore.sh "$dump"; then fail "Missing restore confirmation accepted."; fi
  bash restore.sh "$dump" --confirm
fi
printf x >>"$dump.env"
if (verify_backup "$dump"); then fail "Corrupt backup companion accepted."; fi
printf 'Backup, checksum and failure isolation checks passed.\n'
