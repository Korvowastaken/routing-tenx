#!/usr/bin/env bash
# Run configs A, B and Best on one SWE-rebench task, then free the task's Docker image.
# Usage (WSL2, repo root): scripts/run-task.sh <task-id> [engine]
# Needs: harbor 0.28.0, Docker, and AUTH_FILE pointing at a Pi auth.json with your logins.
set -euo pipefail
TASK="$1"; ENGINE="${2:-rules}"
AUTH_FILE="${AUTH_FILE:-$HOME/.pi-harbor/auth.json}"
DATASET="swe-rebench/swe-rebench-leaderboard@2"
PINNED_STRONG="${PINNED_STRONG:-openai-codex/gpt-6.2-sol}"   # config A (check with: pi --list-models)
PINNED_CHEAP="${PINNED_CHEAP:-openrouter/deepseek/deepseek-v4.1-flash}" # config B
COMMON=(-d "$DATASET" -i "$TASK" -a pi_routed:PiRouted --ak version=1.8.0 --ak "auth_file=$AUTH_FILE")
export PYTHONPATH="$PWD/harbor${PYTHONPATH:+:$PYTHONPATH}"

harbor run "${COMMON[@]}" -m "$PINNED_STRONG" --ak route_enabled=false --job-name "A-${TASK##*/}"
harbor run "${COMMON[@]}" -m "$PINNED_CHEAP"  --ak route_enabled=false --job-name "B-${TASK##*/}"
harbor run "${COMMON[@]}" -m router/auto --sm --ak "route_engine=$ENGINE" --job-name "Best-${ENGINE}-${TASK##*/}"

# Task images are 1-10 GB and Harbor keeps them; drop this task's image now.
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -i "${TASK##*/}" | xargs -r docker image rm || true
