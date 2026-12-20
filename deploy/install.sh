#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
require_root
lock_deploy
[[ $DEPLOY_DIR =~ ^/[a-zA-Z0-9._/-]+$ ]] || fail "Use a simple deployment path such as /opt/poscoffee."
[[ $(stat -c %u "$DEPLOY_DIR") == 0 && $(stat -c %u ..) == 0 ]] || fail "Use a root-owned checkout for scheduled root jobs."
source /etc/os-release
[[ $ID == ubuntu ]] || fail "This installer supports Ubuntu."
[[ "$VERSION_ID" == 24.04 || "$VERSION_ID" == 22.04 ]] || fail "Use Ubuntu 24.04 or 22.04 LTS."
if [[ ! -f .env ]]; then
  domain="${1:-}"
  domain="${domain,,}"
  email="${2:-}"
  valid_domain "$domain" || fail "Usage: sudo bash deploy/install.sh example.com admin@example.com"
  [[ $email =~ ^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]+$ ]] || fail "A valid certificate contact email is required."
elif [[ -n ${1:-} && ${1,,} != "$(get_env DOMAIN)" ]]; then
  fail "Existing install uses a different domain. Check deploy/.env."
fi
export DEBIAN_FRONTEND=noninteractive
apt-get -o Acquire::Retries=3 update
apt-get -o Acquire::Retries=3 install -y ca-certificates curl openssl cron git logrotate
compose_ready() {
  local version
  version=$(docker compose version --short 2>/dev/null) || return 1
  dpkg --compare-versions "${version#v}" ge 2.24.4 && docker buildx version >/dev/null 2>&1
}
if ! compose_ready; then
  install -m 0755 -d /etc/apt/keyrings
  curl --retry 3 --fail --silent --show-error --location https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu %s stable\n' "$(dpkg --print-architecture)" "${UBUNTU_CODENAME:-$VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
  chmod 644 /etc/apt/sources.list.d/docker.list
  apt-get -o Acquire::Retries=3 update
  if ! command -v docker >/dev/null; then
    apt-get -o Acquire::Retries=3 install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  else
    apt-get -o Acquire::Retries=3 install -y docker-compose-plugin docker-buildx-plugin
  fi
fi
systemctl enable --now docker cron
compose_ready || fail "Docker Compose 2.24.4+ and Buildx are required."
docker info >/dev/null
if [[ ! -f .env ]]; then
  # Do not regenerate keys on retry or upgrade.
  cat >.env.tmp <<EOF
DOMAIN=$domain
EMAIL=$email
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 32)
JWT_REFRESH_SECRET=$(openssl rand -hex 32)
AI_MASTER_KEY=$(openssl rand -hex 32)
ADMIN_SETUP_TOKEN=$(openssl rand -hex 32)
POS_STARTER_CATALOG=1
ALLOW_SIGNUP=first
EOF
  chmod 600 .env.tmp
  mv .env.tmp .env
fi
[[ ! -L .env ]] || fail "Refusing a symbolic link for deploy/.env."
chmod 600 .env
require_env
compose config --quiet
compose build backend frontend || compose build backend frontend
check_config
compose up -d db
wait_database
compose stop frontend backend
backup="$(save_backup)" || { compose start backend frontend || true; fail "Backup failed. No migrations applied."; }
printf 'Pre-migration backup: %s\n' "$backup"
compose run --rm --no-deps migrate
bash "$DEPLOY_DIR/tls.sh" init
compose up -d backend frontend
wait_http || fail "Health check failed. Inspect docker compose logs."
# Fixed schedule and quoted path. Existing SSH and firewall rules are deliberately preserved.
cat >/etc/cron.d/poscoffee <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
15 3 * * * root bash '$DEPLOY_DIR/backup.sh' --retain-days 14 >>'$DEPLOY_DIR/.state/maintenance.log' 2>&1
25 4,16 * * * root bash '$DEPLOY_DIR/tls.sh' renew >>'$DEPLOY_DIR/.state/maintenance.log' 2>&1
*/5 * * * * root bash '$DEPLOY_DIR/healthcheck.sh' >>'$DEPLOY_DIR/.state/maintenance.log' 2>&1
EOF
chmod 644 /etc/cron.d/poscoffee
cat >/etc/logrotate.d/poscoffee <<EOF
$DEPLOY_DIR/.state/maintenance.log {
  weekly
  rotate 8
  missingok
  notifempty
  compress
  create 0600 root root
}
EOF
chmod 644 /etc/logrotate.d/poscoffee
printf 'POS ready: https://%s\n' "$(get_env DOMAIN)"
printf 'Initial setup token is in %s/.env (ADMIN_SETUP_TOKEN).\n' "$DEPLOY_DIR"
printf 'Allow inbound TCP 80/443 at your cloud firewall. Preserve your SSH port. PostgreSQL must remain private.\n'
