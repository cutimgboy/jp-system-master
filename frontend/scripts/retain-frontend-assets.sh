#!/bin/sh
set -eu

history=/var/cache/jp-frontend
if [ -d "$history" ]; then
  mkdir -p "$history/assets"
  cp -Rn /usr/share/nginx/html/assets/* "$history/assets/"
fi
