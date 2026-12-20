#!/usr/bin/env bash
set -euo pipefail
source "$(dirname "$0")/lib.sh"
require_root
require_env
domain=$(get_env DOMAIN)
case "${1:-}" in
  init)
    compose up -d --no-deps frontend
    compose run --rm --no-deps certbot certonly --webroot -w /var/www/acme \
      --non-interactive --agree-tos --keep-until-expiring --cert-name "$domain" \
      --email "$(get_env EMAIL)" -d "$domain"
    ;;
  renew)
    lock_deploy
    compose run --rm --no-deps certbot renew --quiet --webroot -w /var/www/acme
    ;;
  *) echo "Usage: bash tls.sh init|renew" >&2; exit 2 ;;
esac
compose exec -T frontend sh /docker-entrypoint.d/40-poscoffee.sh
compose exec -T frontend nginx -s reload
