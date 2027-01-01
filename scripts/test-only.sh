#!/usr/bin/env bash
# Runs one test file by itself. `claude plugin test` runs every test in a folder and
# takes no filter, so this runs it on a copy that holds only the file asked for.
#   scripts/test-only.sh tests/a11y/terminal.test.ts
set -euo pipefail

cd "$(dirname "$0")/.."
only=${1:?name a test file, such as tests/a11y/terminal.test.ts}
[ -f "$only" ] || { echo "No such test file: $only" >&2; exit 1; }

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
cp -R .claude-plugin hooks types tests "$copy"
find "$copy/tests" -name '*.test.ts*' ! -path "$copy/$only" -delete

claude plugin test "$copy"
