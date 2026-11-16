#!/usr/bin/env bash
# Point git at the versioned hooks in scripts/hooks. Safe to run repeatedly.
set -euo pipefail

root="$(git rev-parse --show-toplevel 2>/dev/null || true)"
if [ -z "$root" ]; then
  echo "install-hooks: not inside a git repository, skipping." >&2
  exit 0
fi

cd "$root"
chmod +x scripts/hooks/* scripts/*.sh 2>/dev/null || true

if [ "$(git config --get core.hooksPath || true)" = "scripts/hooks" ]; then
  echo "install-hooks: core.hooksPath already set to scripts/hooks."
else
  git config core.hooksPath scripts/hooks
  echo "install-hooks: core.hooksPath set to scripts/hooks."
fi
