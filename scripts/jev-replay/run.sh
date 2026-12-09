#!/bin/bash
# Runs inside node:22 with /work (this folder, writable) and /seed (Pi login, read-only).
# Usage: bash /work/run.sh <round> [split]
set -e
npm install -g --ignore-scripts --silent @earendil-works/pi-coding-agent@1.8.0 >/dev/null 2>&1
mkdir -p ~/.pi/agent; cp /seed/auth.json ~/.pi/agent/
cd /tmp
pi -e /work/replay-jev.ts -p --provider openrouter --model deepseek/deepseek-v4.1-flash --no-session "/jevreplay $1 $2" 2>&1 | grep -E '^(DONE|COST|JEV)|rror' || true
