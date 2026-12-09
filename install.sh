#!/usr/bin/env bash
# Link the qa skill and agents into Claude Code, Cursor, and Antigravity so edits in this repo are live. Safe to re-run.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if ! command -v node >/dev/null 2>&1; then
  echo "error: node is required to run install.mjs" >&2
  exit 1
fi
exec node "$REPO/install.mjs" "$@"
