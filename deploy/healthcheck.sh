#!/usr/bin/env bash
set -Eeuo pipefail
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
require_env
if [[ -d .state ]] && ! (flock -n 9) 9>.state/operation.lock; then
  printf '%s Deployment maintenance in progress.\n' "$(date -u -Is)"
  exit 0
fi
domain="$(get_env DOMAIN)"
if ! compose exec -T db pg_isready -h 127.0.0.1 -U postgres -d cafe_pos >/dev/null || ! check_http "$domain"; then
  printf '%s Database or HTTPS unavailable.\n' "$(date -u -Is)" >&2
  exit 1
fi
printf '%s POS and database ready.\n' "$(date -u -Is)"
