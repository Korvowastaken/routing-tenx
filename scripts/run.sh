#!/usr/bin/env bash
# Run configurations through Harbor on a list of SWE-rebench task ids.
#
#   scripts/run.sh A HELDOUT.md                  # configuration A on every id in HELDOUT.md
#   scripts/run.sh A,B,Best HELDOUT.md           # all three, one task at a time
#   scripts/run.sh Best psf__black-4952 pycqa__isort-2491
#
# Run from the repo root in WSL2 (or Linux) with Docker and harbor 0.28.0.
# Ids come from the arguments, or from any file named as an argument (every owner__repo-N in it).
# A trial that already finished (a reward and no infrastructure error) is skipped, so after a
# subscription limit or a crash the same command resumes where it stopped.
# Job folders: jobs/<PREFIX><config>-<task>[-rN]; then: node scripts/summarize.mjs --prefix <PREFIX> ...
#
# Environment: AUTH_FILE (Pi auth.json with your logins, default ~/.pi-harbor/auth.json),
# PREFIX (default held-), ENGINE (default jev), PRUNE=1 to remove each task's image after its
# last configuration (images are about 5 GB each).
set -uo pipefail
CONFIGS="${1:?usage: scripts/run.sh <A|B|Best|A,B,Best> <ids or files>}"; shift
AUTH_FILE="${AUTH_FILE:-$HOME/.pi-harbor/auth.json}"
PREFIX="${PREFIX:-held-}"
ENGINE="${ENGINE:-jev}"
DATASET="swe-rebench/swe-rebench-leaderboard@2"
# Must match policy.yaml: pinnedModel (A) and the cheapest tier (B).
MODEL_A="openai-codex/gpt-6.2-sol"
MODEL_B="openrouter/deepseek/deepseek-v4.1-flash"
export PYTHONPATH="$PWD/harbor${PYTHONPATH:+:$PYTHONPATH}"
export PATH="$HOME/.local/bin:$PATH"

IDS=()
for a in "$@"; do
  if [ -f "$a" ]; then mapfile -t found < <(grep -oE '[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+-[0-9]+(_[a-z]+)?' "$a" | awk '!s[$0]++'); IDS+=("${found[@]}")
  else IDS+=("$a"); fi
done
[ ${#IDS[@]} -gt 0 ] || { echo "no task ids given" >&2; exit 1; }

# 0 if jobs/<name>* already holds a finished trial.
finished() {
  python3 - "$1" <<'PY'
import glob, json, sys
for f in glob.glob(f"jobs/{sys.argv[1]}*/*/result.json"):
    r = json.load(open(f))
    if not r.get("exception_info") and (r.get("verifier_result") or {}).get("rewards", {}).get("reward") is not None:
        sys.exit(0)
sys.exit(1)
PY
}

for id in "${IDS[@]}"; do
  for c in ${CONFIGS//,/ }; do
    name="${PREFIX}${c}-${id}"
    if finished "$name"; then echo "skip $c $id: already finished"; continue; fi
    job="$name"; n=2
    while [ -e "jobs/$job" ]; do job="$name-r$n"; n=$((n + 1)); done
    COMMON=(-d "$DATASET" -i "swe-rebench/$id" --no-delete -o jobs --job-name "$job" -a pi_routed:PiRouted
      --ak version=1.8.0 --ak "auth_file=$AUTH_FILE")
    case "$c" in
      A) cfg=(-m "$MODEL_A" --ak route_enabled=false) ;;
      B) cfg=(-m "$MODEL_B" --ak route_enabled=false) ;;
      Best) cfg=(-m router/auto --sm --ak "route_engine=$ENGINE") ;;
      *) echo "unknown configuration $c (use A, B or Best)" >&2; exit 1 ;;
    esac
    echo "=== $(date -u +%H:%M:%S) $c $id -> jobs/$job"
    harbor run "${COMMON[@]}" "${cfg[@]}" 2>&1 | grep -E "Mean|│ [01]\.|runtime|Error" | tail -4
  done
  if [ "${PRUNE:-0}" = 1 ]; then
    # Harbor tags each trial's image with the first 32 characters of the trial name, lowercased.
    key=$(printf '%s' "${id:0:20}" | tr 'A-Z' 'a-z'); repo="${id#*__}"
    docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -iE -- "^(${key}|prebuild-.*${repo}:|swerebench/.*_1776_${repo}:)" \
      | xargs -r docker image rm >/dev/null 2>&1 || true
  fi
done
