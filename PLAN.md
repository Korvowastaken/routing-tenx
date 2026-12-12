# TRP2 Week 1 plan: The Routed Harness (subscription edition)

> **This is the original plan, written on 7–8 December, before any run. It is kept as written.** Where the final run differed, the final files win:
> - Money: OpenRouter calls were paid, not $0. RESULTS.md reports "paid" (provider meter) and "list" (prices.yaml) separately.
> - Reruns: a trial that failed before the model started was rerun; an agent timeout counts as a fail and is never rerun (FAILURES.md, section 3).
> - Pool: a middle tier (GPT-6.1 Terra) was added on 10 December (POLICY.md).
> - The held-out index promised for 11 December was rebuilt after the run (FAILURES.md, section 1).

This plan runs the whole assignment on the subscriptions each person already has, with no API bills. Anyone can follow it: wherever a model is named, substitute the ones your own logins give you.

The research notes behind it are in `research/`: `research-pi.md`, `research-harbor.md`, `research-providers.md`.

## Dates (UTC)

| When | What |
|---|---|
| Wed 9 Dec, 20:00 | Interim: Sim Hours world, ≥3 scenarios, `PREDICTIONS.md` |
| By Fri 11 Dec | Held-out task ids published |
| Sat 12 Dec, 20:00 | Final: plugin repo, A / B / Best on every held-out id |

## 1. Pick your models from your logins

### Which subscriptions can run inside Pi

| Subscription | Use it to build (write code, docs) | Use it as a model inside Pi |
|---|---|---|
| Claude (Pro / Max / Ultra) | Yes, in Claude Code | **No.** Anthropic's terms forbid subscription logins in third-party harnesses such as Pi. Since April 2026 such use is blocked or billed as paid "extra usage". Keep extra usage switched off. |
| ChatGPT / Codex | Yes, in Codex | **Yes.** Pi is a launch partner of "Sign in with ChatGPT" (Sept 2026). Use counts against the plan's Codex allowance, and you can set a weekly cap for Pi. |
| GitHub Copilot, xAI, Kimi, Meta, OpenRouter | Varies | Pi 1.8.0 has logins for these. Check each provider's terms before use. |
| Google AI plans | Yes, in Google's tools | No Pi login. A free Gemini API key may work instead; check the current free-tier limits. |
| OpenRouter, about $10 of credit (optional, one-off) | n/a | **Yes**, as the second provider. Buying $10 of credit lifts the free models (`:free`) from 50 to 1,000 requests a day, at 20 a minute. The same credit pays for Jev (fractions of a cent per call) and can buy a cheap paid model for B. |

### OpenRouter as the second provider

This is Robel's setup; others may choose differently.

- **Pick B, the cheap model:**
  - A cheap paid model, e.g. DeepSeek V4.1 Flash at about $0.06–0.20 per task, is more reliable than a free one. Twenty held-out tasks cost a few dollars out of the $10.
  - A `:free` model costs nothing but can be slow or busy.
- **Budget free-model requests.** A task makes about 40–100 calls, and the cap is 1,000 a day. That cap covers B and Best's cheap calls together, so spread B across Friday and Saturday, or use the paid cheap model.
- **Cost estimates.** For a free model, quote the list price of its paid version, so the cost comparison stays meaningful.
- **Jev can come back.** Jev through OpenRouter (`typesafe/jev-1.14`) can be the hosted engine again, in place of the LLM judge.

### Rules the pool must meet

- At least two providers. A Codex login covers one; you need a second from the table above or from a free tier.
- The most expensive model must cost at least 3× the cheapest at list price.
- **A** is the strongest model available to you, at default effort. **B** is the cheapest.

Write your pool into `POLICY.md`, with each model's list price and the date you checked it.

## 2. Costs and usage limits

**Spend is $0**, apart from the optional OpenRouter credit.
- Every cost figure is the provider's list price applied to the tokens the provider reported. Pi already does this calculation for every call (`usage.cost`).
- `RESULTS.md` labels these figures "list-price estimate, $0 paid", and `KNOWN_GAPS.md` states the same.

**Hitting the 5-hour limit is fine, so pause and resume.** Harbor's `harbor job resume` reruns trials that stopped. A trial stopped by a limit is re-run; it is never counted as a task failure.

**Protect the weekly limit.**
1. On Tuesday, run one real task and note what share of the weekly allowance it used.
2. Budget: `held-out ids × 3 configurations × share per task`, plus about 20% for reruns.
3. The held-out runs can't shrink, because the brief requires A, B and Best on every id. Shrink tuning instead: 3–5 tasks instead of 10, and one Best variant instead of three.
4. Put B (the cheapest model) on the second provider or a free tier where possible, so it draws nothing from the main plan.
5. If the forecast still doesn't fit, use the smaller model as A. Say so in `CLAIMS.md`.

## 3. What we build

The extension registers one Pi virtual model, `router/auto`. Its `route()` runs before every LLM call and goes through four modules:

1. **Features:** failed commands, failing tests, the same region edited repeatedly, turns without progress, prefix size, paths touched, time since the last call.
2. **Engine:** gives advice (tier, effort, confidence). Two engines, swapped without touching the policy:
   - `rules`, which uses no LLM
   - a second one: Jev through OpenRouter, a small trained model on session features, or a cheap model from your own login acting as a judge
3. **Policy:** allowed models, floors for `payments/` and `auth/`, cost ceiling, latency target, and the step-up, step-down and no-switch rules. Every switch is priced before it happens.
4. **Decision record:** one JSONL line per decision.

**Second routing level.** A `delegate` tool, built from Pi's sub-agent example. The child Pi gets only a written spec, and its usage is added to the parent with `pi.appendUsage`.

**What the engineer sees.**
- A status line for each decision.
- `/route` explains recent decisions in plain words.
- A receipt file at the end of each task: model mix, estimated cost, cache hit rate, and the estimated cost of staying pinned to A.
- `/route off` pins A's model.

**How switch pricing works.**
- Staying costs a cache read of the prefix. Switching costs a cache write on the new model.
- A step down pays on the first call when the price ratio is above write ÷ read.
- A step up gets more expensive as the prefix grows.
- The cheap moments to switch are when the cache is already cold: after a gap longer than the cache lifetime, after a compaction, and at the start of a sub-task.

**Must check on Tuesday:** that each login reports cached and uncached tokens. The switch math depends on it.

## 4. Where it runs

- **Each person's own computer:** WSL2 (an Ubuntu distro) plus Docker Desktop, which is free for personal use. Log in to Docker Hub with a free account to avoid image-download limits.
- **SWE-rebench tasks are heavy.** Each asks for about 8 GB RAM and 16 GB disk, and images are 1.3–10.6 GB. Harbor doesn't delete pulled images, so run A, B and Best on one task back to back, then remove its image.
- **About the time:** 20 ids × 3 configurations × 10–30 minutes is 10–30 hours at one task at a time. Run 2 at a time if RAM allows, start the moment the list lands, and keep the laptop awake.
- **Free option if a laptop is too small:** a cloud provider's new-account trial credit.

## 5. Interim (Wed)

1. Download the authoring skill from the Sim Hours Author page and read the Admission rules.
2. **Tuesday experiments**, using the Codex login, in a container:
   - `setModel` takes effect on the next call
   - a virtual-model route takes effect the same way
   - a warm-cache switch rewrites the whole prefix
   - an effort change keeps the cache
   - `/compact` leaves the next call cold
   - the login reports cache tokens

   These give "behaviour we observed ourselves" for the realism score.
3. **Write the world:** Copperline's engineers, the plugin, the providers, their prices and cache rules, CI, the cost dashboard, traces, and an owner for each part.
4. **Write four scenarios** (one spare). Candidates:
   - Steps up and down on a warm prefix cost more than pinned A. Cause: the plugin.
   - A provider price step or a subscription limit breaks the cost estimate. Cause: the provider.
   - A compaction or a long test run cools the cache while our ledger still says warm. Cause: Pi or the provider.
   - Issue text pushes the engine to the cheap tier. Cause: the plugin's engine.
5. **Finish the submission files:**
   - Give each scenario an exact "it happened" test that `FAILURES.md` can apply to the traces.
   - Run Import & check, then write `ADMISSION.md`, `SOURCES.md` and `PREDICTIONS.md`.
   - Tag the commit `interim` and submit by 18:00 UTC.

## 6. Day by day

| Day | Work |
|---|---|
| Mon 7 | List your logins and pick the pool. Install WSL2 Ubuntu, Docker and Harbor 0.28.0. Create the repo. Get the authoring skill. |
| Tue 8 | Tuesday experiments. Harbor smoke test on one task. Measure the weekly-allowance share per task and set the run budget. Draft the world. |
| Wed 9 | Submit the interim. Start the plugin skeleton: virtual model, price sheet, cost ledger, trace writer. |
| Thu 10 | Build the policy, engines, signals, `/route`, receipts, the off switch and `delegate`, with tests. Write the Harbor adapter subclass. Do the small tuning set, then freeze and tag the policy. |
| Fri 11 | Commit `HELDOUT.md` unchanged. Run A, B and Best on every id, resuming after 5-hour limits. |
| Sat 12 | Finish runs. Generate `RESULTS.md` from the files. Write `FAILURES`, `CLAIMS`, `KNOWN_GAPS`, `MEMO`, `DESIGN` and `README`. Scan `runs/` for tokens or keys, then submit. |

## 7. Things to disclose (`KNOWN_GAPS.md`)

- Costs are list-price estimates; $0 was paid.
- Which logins were used, and that subscription limits forced pauses or a smaller tuning set.
- If A is not a frontier model, why.
- Any tuning task that turns out to be on the held-out list.
