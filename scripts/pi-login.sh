#!/usr/bin/env bash
# Sign Pi in to a provider inside a throwaway container, so Pi never runs next to your
# other credentials. Only the resulting auth.json comes out, into ~/.pi-harbor/.
# Usage (in WSL):  bash scripts/pi-login.sh openai-codex     (then: openrouter)
set -uo pipefail
PROVIDER="${1:-openai-codex}"
OUT="$HOME/.pi-harbor"
mkdir -p "$OUT" && chmod 700 "$OUT"
docker run --rm -it -v "$OUT:/out" node:22 bash -c "
  echo 'Installing Pi 1.8.0...'
  npm install -g --ignore-scripts --silent @earendil-works/pi-coding-agent@1.8.0 || { echo 'FAILED: npm install'; exit 1; }
  mkdir -p ~/.pi/agent
  [ -f /out/auth.json ] && cp /out/auth.json ~/.pi/agent/auth.json
  echo; echo '=== Signing in to $PROVIDER. Open the link it shows and enter the code. ==='
  pi auth login $PROVIDER --no-browser || { echo \"FAILED: pi auth login exited with \$?\"; exit 1; }
  pi auth check --provider $PROVIDER; echo
  echo '=== Models this login can use ==='
  pi --list-models 2>&1 | grep -i '$PROVIDER' | head -40
  cp ~/.pi/agent/auth.json /out/auth.json && chmod 600 /out/auth.json && echo 'SAVED'
"
if [ -f "$OUT/auth.json" ]; then echo "Saved $OUT/auth.json (keep it out of the repo)."; else echo "No login saved. Copy everything above and send it to Claude."; fi
