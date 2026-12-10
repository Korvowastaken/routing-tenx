# The Routed Harness

A Pi extension that picks the model and reasoning effort for every LLM call, and for every sub-task, under a policy a non-engineer can read. It prices each model switch against the warm cache before making it, explains every decision, writes a receipt at the end of each task, and turns off with one command.

- **The rules:** [POLICY.md](POLICY.md), which describes [policy.yaml](policy.yaml).
- **How it works:** [DESIGN.md](DESIGN.md).
- **What it did on the held-out tasks:** [RESULTS.md](RESULTS.md).

| | Version |
|---|---|
| Pi | `@earendil-works/pi-coding-agent` **1.8.0** |
| Harbor | **0.28.0** |
| Harbor agent adapter | [`harbor/pi_routed.py`](harbor/pi_routed.py), class `PiRouted`: Harbor's built-in Pi agent plus this extension |
| Dataset | `swe-rebench/swe-rebench-leaderboard@2` |

## Install

Pi runs with full access to the machine it runs on, so install and run it in a container or VM that holds no credentials you care about.

```bash
npm install -g @earendil-works/pi-coding-agent@1.8.0 && pi install git:github.com/Korvowastaken/routing-tenx
```

Then sign in to the providers in `policy.yaml` (`pi auth login openai-codex`, `pi auth login openrouter`) and pick the routed model:

```bash
pi --model router/auto
```

`scripts/pi-login.sh` does the sign-in inside a throwaway `node:22` container and saves only the resulting `auth.json` to `~/.pi-harbor/`, for Harbor runs.

## Run a configuration through Harbor on a list of task ids

From the repo root, in WSL2 or Linux with Docker and Harbor 0.28.0:

```bash
scripts/run.sh A HELDOUT.md
```

- **Configurations:** `A`, `B`, `Best`, or several at once, such as `A,B,Best`.
  - **A** is Pi pinned to `openai-codex/gpt-6.2-sol`.
  - **B** is Pi pinned to `openrouter/deepseek/deepseek-v4.1-flash`.
  - **Best** is Pi with this extension (`router/auto`, engine `jev`).
- **Task ids:** the ids, or a file that contains them.
- **Resuming:** a trial that already finished is skipped, so after a subscription limit the same command picks up where it stopped.
- **Disk:** `PRUNE=1` removes each task's Docker image after its runs (about 5 GB each).
- **No looking up the answer:** in every configuration, the adapter points GitHub, PyPI, Hugging Face and other code hosts at 0.0.0.0 inside the container. In practice runs, a model fetched the merged fix for its task (KNOWN_GAPS.md, "Lookups and recall"). `--ak 'block_hosts=[]'` turns the block off.

Under the hood each trial is one `harbor run`:

```bash
PYTHONPATH=$PWD/harbor harbor run -d swe-rebench/swe-rebench-leaderboard@2 -i swe-rebench/<task-id> \
  -a pi_routed:PiRouted --ak version=1.8.0 --ak auth_file=$HOME/.pi-harbor/auth.json \
  -m router/auto --sm --ak route_engine=jev          # Best
# A: -m openai-codex/gpt-6.2-sol --ak route_enabled=false
# B: -m openrouter/deepseek/deepseek-v4.1-flash --ak route_enabled=false
```

Then build the results, the copied run files and the traces:

```bash
node scripts/summarize.mjs --heldout HELDOUT.md --prefix held- --out RESULTS.md --copy
```

RESULTS.md also lists any command that tried to reach a code host. When the Harbor task cache is readable (`--tasks-dir`, or by default `~/rebench/tasks/swe-rebench-leaderboard` in the WSL distribution), it also shows how much of each run's fix matches the maintainers' fix word for word.

## Using it

| Command | What it does |
|---|---|
| `/route` | Router on or off, engine, policy version, last decision, spend so far |
| `/route why [n]` | The last *n* decisions (default 5) in plain words, with the estimated cost of staying and of switching |
| `/route receipt` | The running receipt: model mix, list-price estimate, what was paid per token, cache hit rate, and the estimated cost of the same tokens on configuration A's model |
| `/route off` / `/route on` | Off sends every call, sub-tasks included, to the pinned model from the next call on |
| `/route engine rules` / `/route engine jev` | Swap the decision engine; the policy doesn't change |

- `ROUTE_OFF=1` starts with routing off.
- `ROUTE_ENGINE`, `ROUTE_POLICY`, `ROUTE_PRICES`, `ROUTE_TRACE_DIR` and `ROUTE_DELEGATE=0` set the other defaults.
- The agent also gets a `delegate` tool for sub-tasks (see [POLICY.md](POLICY.md#sub-tasks-the-second-level-of-routing)).
- Each session writes `traces/route-<session>.jsonl`, with one record per decision, plus `route-<session>.receipt.md`.

## What is where

| Path | What |
|---|---|
| `src/index.ts` | Pi glue: the `router/auto` virtual model, usage and receipts, `/route`, the `delegate` tool |
| `src/policy.ts`, `policy.yaml` | The policy: every rule, as code and as settings |
| `src/engines/rules.ts`, `src/engines/jev.ts` | The two engines (no LLM; Jev on OpenRouter) |
| `src/features.ts` | Session features and the run signals |
| `src/cost.ts`, `prices.yaml` | Cache ledger, switch estimates, list prices (checked 7 Dec 2026) |
| `src/delegate.ts` | Sub-task routing and the child Pi process |
| `harbor/pi_routed.py` | Harbor adapter |
| `scripts/run.sh`, `scripts/summarize.mjs` | Run configurations; build RESULTS.md, `runs/` and `traces/` |
| `scripts/jev-replay/` | Replays saved steps through Jev to tune its question |
| `research/` | Notes on Pi, Harbor and providers; `research/observed/` holds our own measurements |
| `interim/`, `PREDICTIONS.md` | The Wednesday Sim Hours submission |
| `test/` | `npm test` (vitest), `npm run typecheck` |

## Credits

- **Sub-task runner.** `runChild` and `piInvocation` in `src/delegate.ts` are adapted from Pi's sub-agent example, `examples/extensions/subagent/index.ts` (Pi, MIT). We took the way it starts a child `pi --mode json -p --no-session` and reads the child's `message_end` events. The routing of sub-tasks, the spec preamble, the tool limits and the cost accounting are ours.
- **Harbor adapter.** `PiRouted` subclasses Harbor's built-in Pi agent (`harbor.agents.installed.pi.Pi`). Only the subclass is ours.
- **Jev.** Jev (`typesafe/jev-1.14`) is TypeSafe AI's hosted model, called through Pi's `modelRegistry.classify`. The question we ask it, and how its answer is used, are ours.
- **Everything else** in `src/`, `scripts/`, `harbor/` and `test/` is our own. No code from pi-jev-router or any other router is included.
