#!/usr/bin/env bash
# Run a command; on failure run it once more; fail only after the second try.
# For CI steps that can flake for reasons outside the product (cold Gradle plugin
# resolve, emulator boot, Playwright timing). Unit tests and lint stay unretried:
# those are fixed at the cause (AGENTS.md).
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: scripts/retry-once.sh <command> [args…]" >&2
  exit 2
fi

if "$@"; then
  exit 0
fi

echo "::warning::Failed once; retrying: $*"
if "$@"; then
  exit 0
fi

echo "::error::Failed after retry: $*"
exit 1
