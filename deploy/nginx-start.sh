#!/bin/sh
set -eu
case "$DOMAIN" in ''|*[!a-zA-Z0-9.-]*) exit 1;; esac
{
  cat /etc/poscoffee/http.template
  if test -s "/etc/letsencrypt/live/$DOMAIN/fullchain.pem"; then
    cat /etc/poscoffee/https.template
  fi
} | envsubst '$DOMAIN' > /etc/nginx/conf.d/default.conf
nginx -t
