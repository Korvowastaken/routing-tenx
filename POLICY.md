# Copperline routing policy, version 0.5.0

This page explains, in plain words, the rules in [`policy.yaml`](policy.yaml). The router follows that file and nothing else. Changing a number there changes the router's behaviour. Changing this page doesn't, so the two are kept in step and share one version number.

**How a decision is made.** Before every model call, a *decision engine* gives advice: which model, how hard it should think, and how sure the engine is. The advice is only advice. The rules below decide, and the rule that decided is written to the trace with one sentence saying why. Nothing the engine says, and nothing in the task text, can take the router below a floor (rule 9).

## The models we may use

| Tier | Model | Input | Cached input | Cache write | Output | Cache lasts |
|---|---|---|---|---|---|---|
| cheap | DeepSeek V4.1 Flash (`openrouter/deepseek/deepseek-v4.1-flash`) | $0.30 | $0.006 | $0.30 | $1.20 | 60 min |
| middle | GPT-6.1 Terra (`openai-codex/gpt-6.1-terra`) | $1.00 | $0.05 | $1.25 | $5.00 | 30 min |
| strong | GPT-6.2 Sol (`openai-codex/gpt-6.2-sol`) | $2.00 | $0.10 | $2.50 | $10.00 | 30 min |

- Prices are US dollars per million tokens, at list price. They were checked on 7 December 2026 (sources in `research/research-providers.md`; the full sheet is [`prices.yaml`](prices.yaml)).
- For DeepSeek we use the higher, peak-hour price, so the price side of an estimate is never optimistic. The token guesses can still be low: the one held-out step-down cost 42% more than estimated, because its output was longer than guessed (CLAIMS.md, C6).
- The strong model costs 6.7× the cheap one for input and 8.3× for output. The brief asks for at least 3×. The middle tier costs half of strong.
- Middle and strong are both OpenAI models on the same login, but they don't share a cache: a switch between them starts cold, like any other switch (we measured this; see `research/observed/README.md`).
- Two providers: OpenAI (through a ChatGPT subscription login) and DeepSeek (through OpenRouter, paid per token).
- **Effort levels each model really supports.** Terra and Sol take every level the policy uses (low, medium, high). DeepSeek V4.1 Flash, in Pi 1.8.0's catalog, supports only off, low, high and max, so whenever this policy asks for `medium` on DeepSeek, Pi sends `high`. In the held-out runs that happened on all 23 DeepSeek decisions (KNOWN_GAPS.md). Each decision now records the level Pi really sends (`appliedEffort`, added after the run).
- **Start tier:** strong. **Pinned model** (used when routing is off, and for configuration A): GPT-6.2 Sol.

## The engines

Two engines can give advice. Either one can be swapped in (`/route engine rules` or `/route engine jev`) without changing a single rule on this page.

- **rules** uses no AI. It looks at the session: how many calls so far, and which warning signals (below) are firing. One signal advises one tier up; two advise the strong tier.
- **jev** asks a small hosted model, Jev (`typesafe/jev-1.14` through OpenRouter), what kind of step comes next: *mechanical*, *routine* or *hard*. Mechanical steps point to cheap, routine steps to middle, and hard steps to strong. Jev sees only what the agent just did and what came back, never the task text itself. A sentence planted in a ticket can still reach it if the agent quotes it or a tool prints it, but it can only move a decision up or down between tiers the floors allow. Each Jev call costs about $0.00004.

## Warning signals from the run

The router watches four things in the session. A signal is *firing* when its count reaches the threshold.

| Signal | Fires when | Threshold |
|---|---|---|
| failed-commands | the last N shell commands all failed | 2 |
| failing-tests | the last N test runs had failures | 2 |
| same-file-edits | one file was edited N times in the last 6 edits | 3 |
| no-progress | N calls went by with no successful edit and no clean test run | 6 |

A call with no signal firing is a *quiet* call.

## The rules

Each rule's name in brackets is the `rule` field in the trace.

1. **First call** (`start-default`, `start-engine`). A task starts on the strong tier. If the engine is sure enough of a different tier (the same bars as rules 4 and 5), it starts there instead.

2. **No more than 6 model switches per task** (`no-switch-max`). After 6 switches, only the cost ceiling or a floor can move the model.

3. **Step up when the work gets hard** (`step-up-effort`, `step-up-model`, `stay-at-top`). The router moves up if either of these is true:
   - the engine gives the strong tier (a *hard* step) a probability of at least **0.3**, or
   - at least **2** warning signals are firing at once, whatever the engine says.

   With the **rules** engine, which gives no probabilities, the signals act through its advice: one firing signal advises the next tier up at confidence 0.6, which moves a cheap task up to middle; two or more advise strong at confidence 0.9.

   How far it moves depends on how sure the engine is:
   - A hard share from 0.3 to under **0.6** means "likely hard". The router moves one tier up, so from cheap it goes to middle.
   - A share of 0.6 or more means "sure it's hard". It goes straight to strong.
   - Warning signals alone move one tier up.

   We added this in 0.5.0. In the three practice runs of 0.4.0, every move up came at a hard share of 0.34 to 0.47. With a single bar, each one went straight to strong, and the middle tier was never used.

   Moving down to middle didn't happen either. Jev splits its weight between mechanical and routine mostly right after an edit, and that's exactly when "don't switch mid-fix" (rule 4) holds the model in place: 5 of the 9 times the middle tier was the step-down target. The other 4 came right after failing tests, inside the 3-call quiet period. Routine weight never moves the router up: Jev gives routine steps some weight even when the agent is only reading code, and counting it would move up from cheap about three times as often (13 of 54 replayed steps instead of 5).

   It first tries the cheaper fix: *think harder on the same model* (raise effort one step, up to high). It only does this when the provider keeps its cache across an effort change; Sol and Terra do, DeepSeek doesn't. Once effort is at high, or effort can't be changed cheaply, it moves to the stronger model. At the top tier there is nowhere to go, and the rule says so.

   The bar for moving up (0.3) is much lower than the bar for moving down (0.85). Moving up by mistake only costs money. Moving down by mistake can fail the task.

4. **Step down only when it is safe and pays** (`low-confidence`, `step-down-mid-fix`, `step-down-not-quiet`, `step-down-no-payback`, `step-down`). The router moves to a cheaper tier only if all of these hold:
   - the engine gives the cheaper tier, counted together with every tier below it, a probability of at least **0.85**. The router moves to the cheapest tier that clears this bar: mechanical 0.9 goes to cheap; mechanical 0.6 plus routine 0.3 goes to middle;
   - no fix is in progress. Successful `edit` and `write` calls and recognized shell writes keep the fix in progress until a clean test run.
   - the last **3** calls in a row were quiet;
   - the move pays for itself within **8** calls. A new model can't read the old model's cache, so its first call pays to write the whole conversation again. The router applies the same long-prompt price steps to the first call and to each later call when it estimates payback.

5. **Wait between switches** (`no-switch-too-soon`). After a model switch, the router stays at least **3** calls before switching again. This doesn't apply before the first switch.

6. **Slow calls** (`latency-effort-down`). The target for one model call is **60 seconds**. Suppose the current model's last 5 calls have a median above that, nothing calls for a stronger model, and the model keeps its cache when effort changes. Then the router lowers effort one step, but never below *low*. While calls stay slow, this rule doesn't raise effort again; a step-up for a hard step (rule 3) still can.

7. **Effort only** (`effort-only`). If the engine is at least 0.85 sure and suggests a different effort on the same tier, effort changes. Raising effort happens at once, unless the current model's calls are over the latency target (rule 6), when this rule doesn't raise it. Lowering it waits for 3 quiet calls, so raised effort isn't dropped the moment things look calm.

8. **Cost ceiling: $3.00 per task, as a downgrade threshold** (`cost-ceiling`). It moves later calls to the cheapest allowed tier; it can't stop a call already running. The $3.00 threshold includes list-price estimates for main-session and sub-agent calls plus Jev's reported cost. At the threshold, the rules engine takes over from Jev and routing picks the cheapest tier the floors allow, even after the switch cap.

9. **Floors for sensitive code** (`floor`). Before a tool runs, the router checks its file or directory argument or the paths named in its shell command. An attempted access to `payments/`, `auth/`, `billing/` or `crypto/` raises the task's floor to **strong**, including after compaction or resume. Pi blocks the tool if the model that requested it is below strong and tells the agent that the next call will run at the floor. Tools requested at or above the floor may proceed. A floor takes precedence over the cost ceiling, which takes precedence over the switch cap and then the engine. The guard is disabled when routing is off.

If none of these rules applies, the model stays where it is (`stay`), and its cache stays warm.

Requests Pi makes outside the agent's own work, such as the summary written when Pi compacts a long conversation, always go to the pinned model.

If Jev is unavailable, returns an incomplete or invalid answer, or throws an error, the rules engine advises instead and the trace records `engine fallback`.

## Sub-tasks (the second level of routing)

The agent can hand a self-contained piece of work to a **sub-agent** with the `delegate` tool.
- The sub-agent is a separate Pi. It sees only a written spec, never the main conversation.
- Because it starts fresh, there is no warm cache to lose. That makes it a cheap moment to use a cheaper model.

| Kind of sub-task | What it may do | Tier | Effort |
|---|---|---|---|
| search | read only: find code, explain how something works | cheap | low |
| edit | make a small change the spec fully describes | cheap | medium |
| review | read only: check a change or plan for mistakes | strong | medium |

- **At most 4 sub-tasks per task, each stopped after 10 minutes** (`delegate-limit`).
- **Floors apply to sub-tasks too** (`delegate-floor`). A spec that names a file under a protected path runs on strong. If a child on a lower tier tries to use a tool on a protected path, Pi blocks it and reports the path to the parent. The parent's next call routes at or above the floor.
- **Off switch** (`delegate-off`). When routing is off, sub-tasks run on the pinned model.
- **Costs count.** A sub-agent's calls are priced, added to the task's receipt and counted toward the cost ceiling. At the ceiling, new sub-tasks use the cheapest tier their spec's floor allows (`cost-ceiling`).

## Turning it off

`/route off` sends every call, including sub-tasks, to the pinned model (GPT-6.2 Sol) from the next call on. `/route on` turns routing back on. To start with routing off, set `ROUTE_OFF=1`. In a Harbor run, pass `--ak route_off=true`.

## Seeing what it did

- `/route` shows whether routing is on, the engine, the policy version, the last routed tier and effort, and the spend so far. After `/route off` the last routed tier can be out of date until the next call.
- `/route why` explains the last 5 decisions in plain words, with the estimated cost of staying and of switching. `/route why 20` explains the last 20.
- `/route receipt` gives the running receipt.
- At the end of each task, a receipt shows:
  - the model mix;
  - the list-price estimate and what was actually paid per token;
  - the cache hit rate;
  - the estimated cost of the same tokens on the pinned model.
- Every decision is one line in the trace file (`traces/`). Its `economics` object records the price and payback figures the policy used when it evaluated a step-down, plus the category of the deciding rule when applicable.

## Changes after the held-out run

These changes came after the freeze and are **not part of the graded result**. RESULTS.md, CLAIMS.md and MEMO.md rest only on the original held-out runs, which used the router as it stood in commit `4d53331` (10 December; tag `policy-0.5.0` contains it unchanged). Best was not rerun with these fixes. After the run, on 12 December, an independent review of the code found four edge cases. None of them occurred in any held-out trial: there were no compactions, no protected paths, no ceiling hits, and every edit in a Best session was made with `edit` or `write` (FAILURES.md and `runs/predictions/extract.jsonl`). They are fixed in the code after that tag. No threshold, price or setting in `policy.yaml` changed, so the version stays 0.5.0.

1. **The floor survives compaction and resume.** Before the fix, the floor was worked out again on every call from the paths still visible in the conversation, so a compaction that cut the protected tool calls removed the floor. This is the mechanism behind prediction S1. Router state now keeps the highest floor reached in the task (`src/policy.ts`, `src/types.ts`).
2. **No stale cache after compaction.** The saved cache ledger is restored once per resumed session, and entries from before the latest compaction are skipped (`src/index.ts`, `src/features.ts`).
3. **Precedence is floor, then ceiling, then switch cap, then engine.** Before the fix, the switch-cap check came first in the code and the ceiling was applied after it; the fix makes the order explicit and adds tests for a ceiling hit at the switch cap (`src/policy.ts`, rules 2, 8 and 9 above).
4. **Shell edits count as a fix in progress.** `notMidFix` used to count only `edit` and `write`. It now also counts recognized shell writes (`sed -i`, redirects into files, `tee`, `git apply`, `patch`, Python writing a file) (`src/features.ts`).
5. **Payback uses long-prompt prices.** Both the switch estimate and the saving per later call now apply the model's price steps (`src/policy.ts`).
6. **Missing or invalid Jev advice triggers fallback.** The rules engine takes over and the trace records the failure (`src/engines/jev.ts`, `src/index.ts`).
7. **Decision traces record switch economics.** The `economics` object shows the evaluated payback figures and why the policy approved or blocked the switch (`src/policy.ts`).
8. **Main calls, Jev, and sub-agents share the cost ceiling.** At the threshold, the router skips Jev and sends later calls and new sub-tasks to the cheapest tier their floors allow (`src/index.ts`, `src/delegate.ts`).
9. **The first protected tool call is checked before execution.** A blocked main or child call raises the main session's floor and produces a `floor_guard` trace entry (`src/index.ts`, `src/floor-guard.ts`, `src/child-floor-guard.ts`).
10. **Each main-session decision records the effort Pi will actually send** (`appliedEffort`). Sub-task routes and the `/route` display still show the requested effort, and the original held-out traces don't have this field. Pi raises an effort level a model doesn't support to the next one up; for DeepSeek V4.1 Flash that turns `medium` into `high` (KNOWN_GAPS.md). The routing decision is unchanged; the trace now shows the real level (`src/effort.ts`, `src/index.ts`).

Each fix has regression tests in `test/`. `git diff policy-0.5.0 -- src` shows the exact code changes.
