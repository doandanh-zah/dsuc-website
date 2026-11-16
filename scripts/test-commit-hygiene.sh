#!/usr/bin/env bash
# Self-test for scripts/check-commit-hygiene.sh. Run: bash scripts/test-commit-hygiene.sh
set -uo pipefail
cd "$(dirname "$0")/.."
check=scripts/check-commit-hygiene.sh

pass=0
fail=0

expect() {
  # $1 = expected result (ok|block), $2 = text
  local want="$1" text="$2" got
  if printf '%s\n' "$text" | "$check" >/dev/null 2>&1; then got=ok; else got=block; fi
  if [ "$got" = "$want" ]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: expected %s, got %s for: %q\n' "$want" "$got" "$text"
  fi
}

# Forbidden strings are assembled from pieces so this file's own source stays readable
# and does not look like a real attribution line.
c='cla''ude'; x='co''dex'; a='anthro''pic'; o='open''ai'; cab='co-authored''-by'; gw='generated'' with'
robot=$'\xf0\x9f\xa4\x96'

# Clean messages pass.
expect ok "Add Privy login modal"
expect ok "Move landing page to legacy/"
expect ok $'Scaffold Next.js app\n\nBody line explaining why.'
expect ok "Fix claw machine copy"           # near miss, not a forbidden word
expect ok "Add generated types for API"     # 'generated' alone is fine
expect ok "Credit co-author in README"      # not the trailer
expect ok ""

# Every forbidden string is blocked, in any case.
for word in "$c" "$x" "$a" "$o" "$cab" "$gw"; do
  upper="$(printf '%s' "$word" | tr '[:lower:]' '[:upper:]')"
  title="$(printf '%s' "${word:0:1}" | tr '[:lower:]' '[:upper:]')${word:1}"
  expect block "Fix bug with $word"
  expect block "Fix bug with $upper"
  expect block "Fix bug with $title"
done
expect block "$robot Ship it"
expect block $'Add feature\n\n'"Co-Authored-By: Someone <someone@example.com>"
expect block $'Add feature\n\n'"${gw^} some tool"
expect block "Add feature (${gw}    tool)"   # extra spaces
expect block "Add $(printf '%s' "$c" | tr a-z A-Z)-style prompts"

# File arguments work too and report the line.
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
printf 'Clean subject\n\nSecond line mentions %s\n' "$o" >"$tmp"
if out="$("$check" "$tmp" 2>&1)"; then
  fail=$((fail + 1)); echo "FAIL: file argument with forbidden text passed"
elif ! grep -q 'line 3:' <<<"$out"; then
  fail=$((fail + 1)); echo "FAIL: violation line number not reported: $out"
else
  pass=$((pass + 1))
fi
printf 'Clean subject\n' >"$tmp"
if "$check" "$tmp" >/dev/null 2>&1; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL: clean file blocked"; fi

echo "commit-hygiene tests: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
