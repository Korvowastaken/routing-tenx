# Jev replay

Replays the steps of finished runs through Jev with different question wordings, so the wording and the policy's confidence bars can be tuned without running whole tasks. A round of about 100 classifications costs under a cent.

## How it works

1. `build-states.mjs` reads Pi session files from finished Harbor runs and writes one state per model call: the call number, the agent's last action, what it returned, the action before that and the agent's own note. It also gives each step a hindsight label from what the agent actually did next: the first edit, or an edit right after a failure, is **hard**; other edits are **routine**; reading, searching, running commands and the final summary are **mechanical**. Hard maps to the strong tier and the rest to cheap.
2. `go.sh <round> [split]` starts a throwaway `node:22` container, installs Pi 1.8.0, mounts the Pi login read-only, and runs `replay-jev.ts`. That asks Jev every variant in `variants-<round>.json` for every state and writes `results-<round>[-split].json`.
3. `score.mjs results-….json [verbose]` prints each variant's mean confidence, how many steps clear 0.8, accuracy against the hindsight labels, how many hard steps it caught, and its confidence when right and when wrong.

```bash
J=jobs
node scripts/jev-replay/build-states.mjs scripts/jev-replay/states-all.json \
  tune=$(ls $J/smoke-Best-*/*/agent/pi/sessions/*.jsonl) \
  tune=$(ls $J/smoke-A-*/*/agent/pi/sessions/*.jsonl) \
  check=$(ls $J/smoke-B-markdownify-200-r2/*/agent/pi/sessions/*.jsonl)
bash scripts/jev-replay/go.sh r1 tune          # from WSL, as a user that can run Docker
node scripts/jev-replay/score.mjs scripts/jev-replay/results-r1-tune.json
```

## What we found (2026-12-09, python-markdownify-200, 54 steps)

The first router run never switched models. The policy ignored Jev's advice below 0.8, and asked "cheap or strong?" directly, Jev stayed around 0.6 on every call.

| Variant | Question | Mean confidence (tune, 26 steps) | Mean confidence (unseen B, 28 steps) |
|---|---|---|---|
| v0 (first router run) | Cheap or strong, task text and counters | 0.60 (Best run only) | not run |
| v3 | Step type (mechanical/routine/hard) plus last action and result | 0.75 | 0.78 |
| v6 | Predict the next step, plus the action before and the agent's note | 0.86 | 0.88 |
| **v9 (in the plugin)** | v6 plus the usual rhythm of a fix, without the issue text | **0.895** | **0.885** |
| v10 | v9 with two answers (simple/hard) | 0.87 | 0.87 |

- The 0.98 confidence in willkelly/jev-evaluation came from labelling clean tickets with clear categories. "Which model can do the next coding step?" is a harder and vaguer question.
- Adding context without changing the question (v1) did nothing. Asking about the kind of step is what moved the numbers.
- Higher means came from surer "cheap" answers, not from spotting hard steps. On run B, every variant called the one fix step cheap. The cheap model did pass that task, so this easy task can't teach what a hard step looks like. Tune the step-up side on tasks where the cheap model fails.
- With v9, 39 of 54 steps give cheap 0.85 or more, and 5 of 54 give strong 0.3 or more, including the step where the fix was designed (0.66). Those counts set `engineConfidence` in `policy.yaml`: move down at 0.85, move up at 0.3.

The rounds cost $0.0046, $0.0038, $0.0034 and $0.0064 (the unseen check).
