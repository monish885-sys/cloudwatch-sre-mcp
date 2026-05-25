#!/usr/bin/env bash
# Launches MCP server with a stable working directory (handles paths with spaces).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
exec node --env-file="${ROOT}/.env" "${ROOT}/index.js"
