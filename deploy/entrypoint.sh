#!/bin/sh
set -eu

# Optional: start the VIT shuttle GPS simulator alongside the server for demos.
if [ "${RUN_GPSSIM:-false}" = "true" ]; then
  echo "entrypoint: starting background VIT GPS simulator..."
  /app/gpssim &
fi

exec /app/scmts-server
