#!/bin/sh
# Start MeshCentral with the config in the data volume.
#
# The host decides the port (Railway passes one in PORT), so the config is written from the
# template on first start and left alone afterwards: a config that is rewritten on every start
# would throw away anything the server itself changed, and the server writes to it.
set -eu

DATA="${MESHCENTRAL_DATA:-/data}"
PORT="${PORT:-8080}"
mkdir -p "$DATA"

if [ ! -f "$DATA/config.json" ]; then
  echo "writing the first config to $DATA/config.json with port $PORT"
  sed "s/\"port\": 8080/\"port\": $PORT/" /opt/meshcentral-config/config.json > "$DATA/config.json"
else
  echo "keeping the existing $DATA/config.json"
fi

MESH=$(npm root -g)/meshcentral/meshcentral.js
if [ ! -f "$MESH" ]; then
  echo "meshcentral.js is not where npm says it is: $MESH" >&2
  exit 1
fi

exec node "$MESH" --datapath "$DATA"
