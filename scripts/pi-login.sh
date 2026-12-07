#!/usr/bin/env bash
# Sign Pi in to a provider inside a throwaway container, so Pi never runs next to your
# other credentials. Only the resulting auth.json comes out, into ~/.pi-harbor/.
# Usage (in WSL):  bash scripts/pi-login.sh openai-codex     (then: openrouter)
set -euo pipefail
PROVIDER="${1:-openai-codex}"
OUT="$HOME/.pi-harbor"
mkdir -p "$OUT" && chmod 700 "$OUT"
docker run --rm -it -v "$OUT:/out" node:22 bash -c "
  set -e
  npm install -g --ignore-scripts --silent @earendil-works/pi-coding-agent@1.8.0
  mkdir -p ~/.pi/agent
  [ -f /out/auth.json ] && cp /out/auth.json ~/.pi/agent/auth.json
  pi auth login $PROVIDER --no-browser
  echo; echo 'Models this login can use:'; pi --list-models 2>/dev/null | grep -i '$PROVIDER' | head -40 || true
  cp ~/.pi/agent/auth.json /out/auth.json && chmod 600 /out/auth.json
"
echo "Saved $OUT/auth.json (keep it out of the repo)."
