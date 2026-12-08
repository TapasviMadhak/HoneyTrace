#!/bin/sh
# certbot deploy hook: the webroot authenticator never reloads nginx, so do it here.
# Installed to /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh.
nginx -t && systemctl reload nginx
