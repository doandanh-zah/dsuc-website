#!/usr/bin/env bash
# Reject commit / PR text that carries tool-attribution strings (see AGENTS.md).
#
# Usage:
#   scripts/check-commit-hygiene.sh FILE...    check the given files
#   some-command | scripts/check-commit-hygiene.sh   check stdin
#
# Set HYGIENE_LABEL to prefix error messages (e.g. "PR title").
# Exit 0 when clean, 1 when a forbidden string is found, 2 on usage errors.
set -uo pipefail

# Matched case-insensitively. Keep in sync with AGENTS.md.
patterns=(
  'claude'
  'codex'
  'anthropic'
  'openai'
  'co-authored-by'
  'generated[[:space:]]+with'
  '🤖'
)

grep_args=()
for p in "${patterns[@]}"; do
  grep_args+=(-e "$p")
done

label="${HYGIENE_LABEL:-input}"
status=0

check() {
  # $1 = display name, reads text on stdin
  local name="$1" hits
  # C locale: case folding is ASCII-only and the emoji is matched byte for byte.
  hits="$(LC_ALL=C grep -n -i -E "${grep_args[@]}" || true)"
  if [ -n "$hits" ]; then
    echo "commit-hygiene: forbidden tool-attribution text in $name:" >&2
    while IFS= read -r line; do
      echo "  line ${line%%:*}: ${line#*:}" >&2
    done <<<"$hits"
    status=1
  fi
}

if [ "$#" -eq 0 ]; then
  check "$label" </dev/stdin
else
  for f in "$@"; do
    if [ ! -r "$f" ]; then
      echo "commit-hygiene: cannot read $f" >&2
      exit 2
    fi
    check "$label ($f)" <"$f"
  done
fi

if [ "$status" -ne 0 ]; then
  echo "commit-hygiene: remove the lines above (see AGENTS.md, 'Commit và PR')." >&2
fi
exit "$status"
