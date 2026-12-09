#!/usr/bin/env bash
# Run configs A, B and Best on one SWE-rebench task. Kept for old notes; scripts/run.sh does the work.
# Usage (WSL2, repo root): scripts/run-task.sh <task-id>     (PRUNE=1, ENGINE, AUTH_FILE, PREFIX as in run.sh)
exec "$(dirname "$0")/run.sh" A,B,Best "${1:?usage: scripts/run-task.sh <task-id>}"
