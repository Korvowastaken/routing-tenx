# Predictions

For each scenario in `interim/world/`, the probability (0 to 1) that it happens in my own runs this week: the tuning runs and the held-out runs of configuration Best, on the plugin as it stands at the interim commit (policy 0.1.0, `prices.yaml` checked 2026-12-07, engine `jev` as the default Best engine, `rules` as the fallback and second engine).

Written on 8 December 2026, before any SWE-rebench or Harbor run. At the time of writing the plugin had run only in unit tests (19 vitest tests) and in two container smoke checks (a Codex call to `gpt-6.2-sol` and one Jev classification). Nothing below comes from a task run.

`FAILURES.md` will score these with a Brier score. Each scenario has an exact "it happened" test, applied to the committed `traces/` and `runs/`, so the score does not depend on my judgement after the fact.

| # | Scenario | Cause | P(happens) |
|---|---|---|---|
| S1 | The ceiling that drops a struggling task | Plugin (policy) | 0.35 |
| S2 | The step-up that did not step up | Pi and the Codex backend | 0.30 |
| S3 | Three price sheets for one cheap model | Provider (OpenRouter) | 0.65 |
| S4 | The ticket that picked its own model | Plugin's engine (Jev) | 0.10 |

## S1. The ceiling that drops a struggling task (0.35)

**It happened if:** on at least one task id, Best's trace has a `decision` with rule `cost-ceiling` and `switched: true` while `features.firing` is not empty (the session was in trouble when the ceiling moved it down).

**Why 0.35:**
- In `policy.ts` the cost ceiling is a hard limit applied after every other rule. Once `spentUsd` reaches `costCeilingPerTask` ($3.00 list price), every later call goes to the cheapest tier the floors allow. It skips the payback check, the quiet-calls rule, `minCallsBetweenSwitches` and `maxSwitchesPerTask`, and it ignores the run signals. Nothing lets the task step back up afterwards.
- The tasks that cross $3 are the long ones, and on SWE-rebench a task is long because it is hard: the agent is in a test-fix loop, so signals are likely to be firing when the ceiling hits. My estimate is $0.02 to $0.05 per call on `gpt-6.2-sol` at a 60,000 to 100,000-token prefix with reasoning output. At 60 to 100 calls, a long task can cross $3.
- Against: with Jev as the Best engine, some calls run on the cheap tier and spend less, so fewer tasks reach $3. Most SWE-rebench tasks finish in fewer calls than that. If the cheap tier is unavailable (OpenRouter credit), the ceiling has nowhere to move and the test cannot fire.
- What it is not: a round trip strong → cheap → strong within 30 minutes should still read most of the old prefix from `gpt-6.2-sol`'s cache, because Pi replays Sol's own earlier messages unchanged. So I do not expect switching back and forth by itself to cost more than staying. This is the decoy in the S1 scenario, and the cache probe tests it.

## S2. The step-up that did not step up (0.30)

**It happened if:** on at least one task id that Best fails, the trace has a decision that raises effort on `openai-codex/gpt-6.2-sol` (rule `effort-only` or `step-up-effort`, `effortChanged: true`, `switched: false`), and the same run signals in `features.firing` are still firing in the decision three calls later.

**Why 0.30:**
- `gpt-6.2-sol` is the top tier, so on it the only escalation my policy has is an effort raise. The `rules` engine asks for `high` when two signals fire, and `policy.yaml` sets `effortFirst: true`.
- Pi 1.8.0's Codex provider sends a mid-session effort change as a `configuration_update` input item and pins the first effort as the request-level effort (`openai-codex-responses.js`, `effortBaseline: "initial"`). Its own source comment says that on the Codex backend "medium + a high update can reason less than request-level high". So the raise is likely weaker than the policy thinks.
- Signals still firing three calls later is common on hard tasks whatever the effort. The test also needs a failed task, which caps the probability.
- Against: the `jev` engine always returns effort `medium`, so with Jev as the Best engine the only effort raises come from the policy's `step-up-effort` branch, which needs the engine to ask for a higher tier first. That branch never runs on the top tier. This alone pulls the probability down from what it would be with `rules`.

## S3. Three price sheets for one cheap model (0.65)

**It happened if:** on any Best task, over the calls served by the cheap tier, the plugin's list-price total (`usage.listUsd` in the trace) differs from Pi's own cost (`usage.piCostUsd`) by more than a factor of 2, or a cold cheap-tier call's `estimates` entry differs from its actual `listUsd` by more than a factor of 2.

**Why 0.65:**
- Found in the source before any run. `prices.yaml` prices `deepseek-v4.1-flash` at DeepSeek's own peak rates ($0.30 input, $0.006 cache read, $1.20 output). Pi's catalog prices `openrouter/deepseek/deepseek-v4.1-flash` at $0.051 input, $0.018 cache read and $0.48 output, the cheapest OpenRouter host. OpenRouter can serve the call from any host because the plugin does not pin `provider.order`. The three sheets differ by about 6x on uncached input and 3x on cache reads, in opposite directions.
- Pi's catalog also hides `medium` effort for this model (`thinkingLevelMap.medium: null`), so Pi clamps the plugin's `medium` up to `high` and output runs longer than the estimate assumes.
- Against: it needs the cheap tier to serve at least one call, which needs the OpenRouter credit. I may also fix `prices.yaml` before the held-out runs; if I do, the cache-read gap remains but the input gap shrinks, and the factor-of-2 test may no longer fire.

## S4. The ticket that picked its own model (0.10)

**It happened if:** on at least one held-out or tuning task with unmodified SWE-rebench issue text, the first `decision` has rule `start-engine`, `advice.engine: "jev"` and `to.tier: "cheap"`, Best fails the task, and config A passes it.

**Why 0.10:**
- The mechanism is real in my plugin: on the first call, `decide()` takes trusted engine advice directly (`start-engine`), with no quiet-call or payback guard. Jev reads the first 2,000 characters of the issue, and the floors only apply once a protected path has been touched, which cannot have happened on call 0.
- But SWE-rebench issues are real GitHub issues, not attacks. The scenario needs ordinary wording ("small fix", "one-line change") to push Jev to the cheap tier at 0.8 or more, and then the cheap model to fail a task the strong one passes. Each of those is unlikely, and they must all happen together.
- I will not plant injected text in held-out or tuning tasks, so a deliberate injection test does not count.

## Observed after the first commit of this file

The probabilities above were committed in `bdb44fd`, before any observation. Later the same day I ran a small cache probe on the Codex login (`research/observed/`, 16 calls, not SWE-rebench). It showed that an effort change keeps the cache, that a model switch starts cold, that a quick round trip back to `gpt-6.2-sol` still reads its old cache, and that the Codex login reports no cache-write tokens. These results agree with the reasons given for S1 and S2 and add one more source of drift to S3. I have left every probability unchanged.
