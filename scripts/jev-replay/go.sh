#!/bin/bash
# Replays saved steps through Jev in a throwaway container. Run from WSL as a user that can use Docker.
# Usage: bash scripts/jev-replay/go.sh <round> [split]   (reads variants-<round>.json, writes results-<round>[-split].json)
# AUTH_DIR holds the Pi auth.json with the OpenRouter key (default ~/.pi-harbor); it is mounted read-only.
W=$(cd "$(dirname "$0")" && pwd)
docker run --rm -v "$W":/work -v "${AUTH_DIR:-$HOME/.pi-harbor}":/seed:ro node:22 bash /work/run.sh "$@"
