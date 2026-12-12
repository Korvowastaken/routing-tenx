# The Routed Harness

A Pi extension that picks the model and reasoning effort for every LLM call, and for every sub-task, under a policy a non-engineer can read. It prices each model switch against the warm cache before making it, explains every decision, writes a receipt at the end of each task, and turns off with one command.

## Start here

**Result in one line:** on 5 held-out SWE-rebench tasks, the router (Best) passed exactly the tasks the strongest model alone (A) passed, 2 of the 4 that can be passed here. At list price it cost 37% less per passed task, and its median agent time per task was the lowest (3.2 minutes). It is a 5-task pilot, so read [CLAIMS.md](CLAIMS.md) for what this does and doesn't show.

| Deliverable | File |
|---|---|
| The rules, in plain words, and as settings | [POLICY.md](POLICY.md), [policy.yaml](policy.yaml) |
| How it works and why | [DESIGN.md](DESIGN.md) |
| Held-out task ids, committed as given | [HELDOUT.md](HELDOUT.md) |
| Results, generated from the run files | [RESULTS.md](RESULTS.md), by `scripts/summarize.mjs` |
| Every scored trial's files | [`runs/<config>/<task>/`](runs/), with the session, trajectory, verifier report and Best's route trace and receipt |
| Best's decision traces, each with the usage it caused | [`traces/<task>.jsonl`](traces/) |
| Prediction scores and every held-out failure | [FAILURES.md](FAILURES.md), [`runs/predictions/`](runs/predictions/), [`runs/heldout-index.json`](runs/heldout-index.json) |
| What the evidence supports, with confidence levels and forward predictions | [CLAIMS.md](CLAIMS.md) |
| Every known limit | [KNOWN_GAPS.md](KNOWN_GAPS.md) |
| A one-page recommendation | [MEMO.md](MEMO.md) |
| The reference fix run through the same tests (oracle) | [`runs/oracle/`](runs/oracle/) |
| Interim (Sim Hours world, predictions) | [`interim/`](interim/), [PREDICTIONS.md](PREDICTIONS.md) |

**Where each part of the assignment is shown:**

| Topic | Where to look |
|---|---|
| Switch economics | Priced before every switch: [`src/cost.ts`](src/cost.ts), and the rule using it in [`src/policy.ts`](src/policy.ts). The model is explained in [DESIGN.md, "Switch-cost model"](DESIGN.md#switch-cost-model-srccostts). Held-out estimates against reported costs: [RESULTS.md, "Switch economics"](RESULTS.md#switch-economics-priced-before-reported-after) and [CLAIMS.md C6](CLAIMS.md#c6-the-routers-cost-estimate-for-the-next-call-is-about-right-on-average-but-not-call-by-call-supported). Cache probes: [`research/observed/`](research/observed/). |
| Policy and engines | [POLICY.md](POLICY.md); engines [`src/engines/rules.ts`](src/engines/rules.ts) (no LLM) and [`src/engines/jev.ts`](src/engines/jev.ts), behind one interface ([DESIGN.md](DESIGN.md#engines-and-their-shared-interface)); tests in [`test/`](test/) |
| Context integrity | What each held-out switch lost (cache loss measured; reasoning loss inferred from Pi's behaviour): [RESULTS.md, "What each switch lost"](RESULTS.md#what-each-switch-lost). What a switch loses and how a sub-task gets only a written spec: [DESIGN.md, "What a switch loses"](DESIGN.md#what-a-switch-loses), ["Compaction"](DESIGN.md#compaction) and ["Two levels of routing"](DESIGN.md#two-levels-of-routing), [`src/delegate.ts`](src/delegate.ts). Its limits: [KNOWN_GAPS.md](KNOWN_GAPS.md#the-held-out-run-1112-december). |
| Results integrity | [RESULTS.md](RESULTS.md), generated, never typed. Reruns and voided trials are listed in it, along with code-host fetches and the proxy bypass. The evaluated router was frozen on 10 December, before the ids were published (KNOWN_GAPS.md has the exact commits and times); the code changed after the run only through the labelled fixes in POLICY.md; harness changes during the run are in [FAILURES.md, section 3](FAILURES.md#3-harness-failures-during-the-run-and-what-i-changed). |
| Calibrated claims and predictions | [PREDICTIONS.md](PREDICTIONS.md) (written before the runs), scored in [FAILURES.md, section 1](FAILURES.md#1-the-predictions-scored); [CLAIMS.md](CLAIMS.md), with new predictions for a repeat run |
| Explanation | [MEMO.md](MEMO.md) (one page, to the VP of Engineering); task-by-task accounts in [FAILURES.md, section 2](FAILURES.md#2-held-out-task-failures); every decision with its reason in [`traces/`](traces/); `/route why` and the receipts in the plugin itself |

**Check it from a clean checkout** (Node 22+, no Docker, nothing outside the repo):

```bash
npm ci && npm test && npm run typecheck   # unit tests for every policy rule, both engines, the cost model, the delegate tool and the floor guard
# ROUTE_TEST_REAL_PI=1 npm test also runs one test that starts Pi's CLI offline with a fixture model; run it in a container
node scripts/verify.mjs                   # 31 checks: every per-task outcome and cost in RESULTS.md, the totals, and the Brier score, from runs/ and runs/predictions/
```

Rebuilding RESULTS.md itself needs Harbor's job folders (`jobs/`, not committed: they hold Docker logs and login files). See "Run a configuration" below.

| | Version |
|---|---|
| Pi | `@earendil-works/pi-coding-agent` **1.8.0** |
| Harbor | **0.28.0** |
| Harbor agent adapter | [`harbor/pi_routed.py`](harbor/pi_routed.py), class `PiRouted`: Harbor's built-in Pi agent plus this extension |
| Dataset | `swe-rebench/swe-rebench-leaderboard@2` |

## What I found that nobody asked about

Each finding has its evidence in the repo.

1. **The cheap model fetched the maintainers' fix when it could.** In practice runs, DeepSeek downloaded merged pull requests from GitHub and later releases from PyPI, and passed. Sol never did. That's why every configuration runs with code hosts blocked (KNOWN_GAPS.md, "Lookups and recall").
2. **A hosts-file block is not a network block.** On held-out ytmusicapi, DeepSeek probed the container's network, found Docker Desktop's HTTP proxy (192.168.65.7:3128) and cloned the upstream repo through it (FAILURES.md, section 3, row 4; the session is in `runs/B/sigma67__ytmusicapi-909_interface/`).
3. **A sandbox rule leaked into grading.** The block stayed on while the hidden tests ran. One of fusesoc's existing tests downloads from GitHub, so no configuration could pass it until the block was lifted before the tests (FAILURES.md, section 3, row 2).
4. **One shared held-out task fails even with the maintainers' own fix here.** ytmusicapi's tests need a YouTube Music login and live API access. The oracle scores the same 22 of 39 as every configuration (`runs/oracle/`).
5. **The Codex login never reports cache-write tokens,** though OpenAI documents them. It does keep the cache across an effort change: 97% of the prefix was read from cache on the next call (`research/observed/`, DESIGN.md).
6. **OpenRouter's billed price for DeepSeek isn't the catalog price.** It averaged 0.82× Pi's catalog figure, and single calls reached about 3×, because each call can go to a different upstream host. The 11 zero-cache DeepSeek responses in the held-out runs were genuine misses, served by 6 different hosts (`runs/predictions/s3-lookups.jsonl`).
7. **A delegated sub-agent knew the answer, and the main session didn't use it.** On hermes, Best's DeepSeek sub-agent named the exact environment variable the hidden tests check, and the Terra session never built it (FAILURES.md, F2).
8. **Pi silently raises an effort level a model doesn't support.** Its catalog maps DeepSeek V4.1 Flash's `medium` to null, so every `medium` the router asked for ran as `high`, with no warning; Terra and Sol got exactly what was asked (KNOWN_GAPS.md; `traces/`).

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
- **Code-host block:** in every configuration, the adapter points GitHub, PyPI, Hugging Face and other code hosts at 0.0.0.0 inside the container while the agent runs, and lifts the block before the hidden tests run. In practice runs, a model fetched the merged fix for its task (KNOWN_GAPS.md, "Lookups and recall"). It is a hosts-file block, not a network policy: on one held-out trial the cheap model got around it through Docker Desktop's proxy, and RESULTS.md flags that trial. `--ak 'block_hosts=[]'` turns the block off.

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

RESULTS.md also lists any command that tried to reach a code host or set a proxy, and every model switch with its estimate and reported cost. For the overlap with the maintainers' fix it needs the Harbor task cache: pass `--tasks-dir <dir>` (the author's WSL path is the default). The pass counts over passable tasks read `runs/oracle/`, made with `harbor run -a oracle` on each id.

To score the predictions (FAILURES.md), run `node scripts/score-predictions.mjs` from the same folder. It reads `jobs/` and the saved OpenRouter lookups. `--lookup` with `OPENROUTER_API_KEY` set fetches the lookups again.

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
| `src/floor-guard.ts`, `src/child-floor-guard.ts` | Blocks a protected-path tool call made below its floor, before it runs, in the main session and in sub-agents |
| `harbor/pi_routed.py` | Harbor adapter |
| `scripts/run.sh`, `scripts/summarize.mjs` | Run configurations; build RESULTS.md, `runs/` and `traces/` |
| `scripts/score-predictions.mjs`, `scripts/verify.mjs` | Score PREDICTIONS.md on every held-out attempt; check RESULTS.md and the Brier score against the committed files |
| `scripts/jev-replay/` | Replays saved steps through Jev to tune its question |
| `research/` | Notes on Pi, Harbor and providers; `research/observed/` holds our own measurements |
| `interim/`, `PREDICTIONS.md` | The Wednesday Sim Hours submission |
| `test/` | `npm test` (vitest), `npm run typecheck` |

## Credits

- **Sub-task runner.** `runChild` and `piInvocation` in `src/delegate.ts` are adapted from Pi's sub-agent example, `examples/extensions/subagent/index.ts` (Pi, MIT). We took the way it starts a child `pi --mode json -p --no-session` and reads the child's `message_end` events. The routing of sub-tasks, the spec preamble, the tool limits and the cost accounting are ours.
- **Harbor adapter.** `PiRouted` subclasses Harbor's built-in Pi agent (`harbor.agents.installed.pi.Pi`). Only the subclass is ours.
- **Jev.** Jev (`typesafe/jev-1.14`) is TypeSafe AI's hosted model, called through Pi's `modelRegistry.classify`. The question we ask it, and how its answer is used, are ours.
- **Everything else** in `src/`, `scripts/`, `harbor/` and `test/` is our own. No code from pi-jev-router or any other router is included.
