#!/usr/bin/env bash
# Run the cache probe (scripts/probe-cache.ts) in a throwaway container with Pi 1.8.0.
# The Pi login is mounted read-only; only usage numbers come out, into research/observed/.
# Usage (WSL, repo root): bash scripts/probe-cache.sh [start-model] [alt-model]
set -euo pipefail
START="${1:-openai-codex/gpt-6.2-sol}"
ALT="${2:-openai-codex/gpt-6.1-terra}"
# PAD=1 makes the first command print about 10,000 tokens, so the cached prefix is large.
FIRST="echo step1"; [ "${PAD:-0}" = 1 ] && FIRST="seq 1 4000 | sed s/^/line-/"
AUTH_FILE="${AUTH_FILE:-$HOME/.pi-harbor/auth.json}"
OUT="$PWD/research/observed"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
docker run --rm -v "$AUTH_FILE:/auth/auth.json:ro" -v "$PWD/scripts:/probe:ro" -v "$OUT:/out" \
  -e PROBE_OUT="/out/probe-$STAMP.jsonl" -e PROBE_ALT="$ALT" node:22 bash -c "
  set -e
  npm install -g --ignore-scripts --silent @earendil-works/pi-coding-agent@1.8.0
  mkdir -p ~/.pi/agent /tmp/w && cp /auth/auth.json ~/.pi/agent/auth.json
  echo '{\"cacheWarming\":\"off\"}' > ~/.pi/agent/settings.json
  cd /tmp/w
  pi --version
  pi --no-session -e /probe/probe-cache.ts -p --model '$START' --thinking medium \
    'Run these shell commands with the bash tool, exactly one command per turn, waiting for each result before the next: $FIRST, echo step2, echo step3, echo step4, echo step5, echo step6, echo step7. After step7, reply with the single word DONE.' \
    | tail -5
"
echo "Wrote $OUT/probe-$STAMP.jsonl"
