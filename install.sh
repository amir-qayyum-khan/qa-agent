#!/usr/bin/env bash
# Link the qa skill and agents into ~/.claude so edits in this repo are live. Safe to re-run.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
mkdir -p ~/.claude/skills ~/.claude/agents
ln -sfn "$REPO/skill" ~/.claude/skills/qa
echo "linked ~/.claude/skills/qa -> $REPO/skill"
for f in "$REPO"/agents/qa-*.md; do
  [ -e "$f" ] || continue
  ln -sf "$f" ~/.claude/agents/
  echo "linked ~/.claude/agents/$(basename "$f") -> $f"
done
