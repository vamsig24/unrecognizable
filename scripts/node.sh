#!/usr/bin/env bash
# Runs a command in the official Node image, so Node does not need to be installed.
# Example: scripts/node.sh npm test
set -euo pipefail
cd "$(dirname "$0")/.."
exec docker run --rm --init --network host \
  -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/.npm \
  -v "$PWD":/app -w /app node:24-slim "$@"
