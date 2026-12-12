# Design

A Pi 1.8.0 extension (`@earendil-works/pi-coding-agent`) that registers one virtual model, `router/auto`. Pi calls its `route()` before **every** request the agent makes, and it answers with a real model, an effort and its own state. The code is split into:
- features: `src/features.ts`
- engines: `src/engines/`
- the policy: `src/policy.ts`, with its rules in `policy.yaml`
- cost: `src/cost.ts`
- sub-tasks: `src/delegate.ts`
- floor guards: `src/floor-guard.ts`, `src/child-floor-guard.ts`
- the Pi glue: `src/index.ts`

## Engines and their shared interface

```ts
interface Engine { name: string; suggest(features: Features, policy: Policy): Promise<Advice> }
interface Advice { tier; effort; confidence /* 0..1 */; tierProbs?; rationale }
```

**rules** (`src/engines/rules.ts`, no LLM) reads the call number and four run signals: failed commands, failing tests, repeated edits to one file, and calls without progress.

**jev** (`src/engines/jev.ts`) asks Jev (`typesafe/jev-1.14` on OpenRouter) whether the next step is mechanical, routine or hard. It sends:
- the call number;
- the last two actions;
- the last result, clipped;
- the agent's last note.

The issue text itself is never sent. Tool output and the agent's note can still repeat it, so a planted sentence is harder to use but not impossible (KNOWN_GAPS.md). The answer maps to tiers: mechanical → cheap, routine → middle, hard → strong.
- **Going down**, the router takes the cheapest tier whose share, counted with every tier below it, reaches 0.85.
- **Going up**, only the hard share counts: 0.3 moves up one tier, and 0.6 goes straight to strong. Policy 0.5.0 brought in the middle tier on the way up, because in 0.4.0 practice runs all 9 step-downs that would have landed on the middle tier were held back: 5 by `notMidFix` and 4 by the quiet period after failing tests.

**Advice only.** `decide()` in `src/policy.ts` is a pure function of features, advice, router state, spend, prices and the cache ledger.
- **Precedence:** a floor, then the cost ceiling, then the switch cap, then the engine. No engine answer can go below a floor.
- **Swapping engines** (`/route engine jev|rules`, `ROUTE_ENGINE`, `route_engine` in Harbor) changes nothing in the policy.
- **Fallback:** if Jev fails, or its answer is incomplete or invalid, the rules engine advises and the trace says so.

## Two levels of routing

| Level | When | Context the work receives | What it costs |
|---|---|---|---|
| 1. Between LLM calls | before every main-session request | Pi's own context, unchanged: system prompt, tools, full history. The plugin has no `before_provider_request` handler and never rewrites the request; it picks only the model and effort. | A model switch sends the whole prefix uncached to the new model (priced below), unless it returns to a model whose cache is still warm: 6 of the 8 held-out switches read nothing from cache, the 2 returns read 18% and 65% (RESULTS.md, "What each switch lost"). An effort change costs nothing extra on the Codex login. |
| 2. Sub-tasks | when the agent calls `delegate` | Of the parent's conversation, only the written spec, with three lines saying it is a sub-agent that must report back. The child can still load project context files from the folder it runs in (KNOWN_GAPS.md). A separate `pi --mode json -p --no-session --no-extensions --no-skills` process, loading only the floor guard. Search and review sub-tasks get read-only tools. | A cold start on the child's model. The parent's cache is untouched and gains one tool result. Child usage is priced and counted on the receipt and the ceiling. |

- **Sub-task tier:** set by its kind (`delegate.byKind`), and raised to a floor when the spec names a protected path. A sub-task has no warm prefix to lose, so it is the cheapest moment to use a cheaper model.
- **Floors, before tools run:** in the main session, a `tool_call` handler checks each path against the tier of the model that asked. Below the floor, it blocks the call, records `floor_guard` and makes the floor sticky, so the next call routes at or above it. A child's guard does the same, and reports the block back to the parent.
- **Floor limits:** shell commands are matched by name, so symlinks and `cd` tricks can slip past (KNOWN_GAPS.md).

## Switch-cost model (`src/cost.ts`)

Before every main-session routing decision, the router estimates the next call for staying and for each candidate tier. Sub-task routes, and calls made with routing off or for Pi's own summaries, are not estimated; a sub-task is always a cold start, and its usage is reported when it ends. Both go into the trace (`estimates.stay`, `estimates.candidates`), along with the payback figures (`economics`).

```
prompt = prefix + new                  prefix = last reported prompt tokens; new ≈ characters ÷ 4 since then
read   = min(warm(model), prefix)       warm = tokens this model cached on its last request,
                                        if now − that request's start < the provider's cache lifetime
cost   = read·r + (prompt − read)·w + out·o, times any long-prompt price step
```

- **Rates:** `r`, `w` and `o` are the cache-read, cache-write and output prices in `prices.yaml`. `out` is the median output of the session's last 10 calls (300 before any).
- **Step down:** allowed only if the extra cost of the switch, divided by the saving per later call, is at most 8 calls.
- **Step up:** follows the engine's bars. It isn't held back by price.

**When a switch pays.** Take a 60,000-token prefix, 2,000 new tokens and 300 output tokens:
- **Staying on a warm Sol** costs about $0.014: $0.006 to read 60,000 cached tokens at $0.10 per million, $0.005 for 2,000 new tokens at the $2.50 write rate, and $0.003 for 300 output tokens at $10.
- **Moving down to a cold DeepSeek** costs about $0.019. Every later DeepSeek call costs about $0.0013, so the move pays back after one call.
- **Moving up** from a warm DeepSeek to a cold Sol costs about $0.158, against $0.0013 for staying: about 120 times the next call.

So moving down is cheap and moving up is dear. That's why the bars differ (0.85 down, 0.3 up), and why the router raises effort before it changes model. The cheap moments to change model are a cold cache, after a compaction and at the start of a sub-task.

**Against reported usage.** RESULTS.md, "Switch economics", pairs every held-out switch with the usage the call reported. Across 87 calls, the median reported ÷ estimated cost was 1.02. Cold step-ups cost 21–48% less than estimated, because the Codex login bills uncached tokens as plain input, not at the write rate. The one step-down came out 42% low, because its output was 704 tokens against 137 guessed (CLAIMS.md, C6).

## What a switch loses

RESULTS.md, "What each switch lost", measures this for all 8 held-out switches.

- **The cache.** The first call on the new model pays for the whole prefix. Returning to an earlier model within its cache lifetime finds its cache still warm, because Pi replays that model's messages unchanged (observed, `research/observed/README.md`).
- **Reasoning.** Pi drops a previous model's thinking blocks after a switch. The new model sees the tool calls, results and visible text, but not why they were made.
- **Formatting.** The Codex login uses OpenAI's Responses API, and DeepSeek on OpenRouter uses chat completions. Pi converts the history between them, and the plugin doesn't touch it.
- **The fix in progress.** `notMidFix` blocks a move down while there are edits since the last clean test run.

**Effort changes.** On the Codex login an effort change keeps the cache: 97% of the prefix was read from cache on the next call (observed). DeepSeek is marked `effortChangeKeepsCache: false`, from its documentation.

## Compaction

A compaction rewrites the history, so no provider cache matches it afterwards. It is a cache reset.
- On Pi's `session_compact` event, the plugin clears the cache ledger and writes a `compaction` trace record.
- Every model is priced cold until fresh usage comes back.
- A saved ledger is restored only once per resume, and never with entries from before the latest compaction.
- Pi's own summary request (`reason: "direct"`) always goes to the pinned model.

## Does a model change take effect at the next call?

Yes. Pi calls `prepareRequest` before every request, and for a virtual model that is `route()`, whose answer sets the model and effort for that request.

How I tested it:
1. `scripts/probe-cache.ts` changed the model at `turn_end`, and the very next call ran on the new model (`research/observed/`).
2. In the tuning traces, all 88 decisions matched the model that reported the next call's usage, including 7 switches.
3. `test/plugin.test.ts` drives the virtual model against a fake Pi.

## Platform

- **Versions:** Pi 1.8.0 and Harbor 0.28.0. The adapter is `harbor/pi_routed.py` (`PiRouted`, a subclass of Harbor's Pi agent).
- **One adapter for all three:** A, B and Best share the install, settings and login. A and B don't load the plugin.
- **Proof the plugin loaded:** every Best trace starts with a `plugin_loaded` record, giving the policy version and engine (`traces/`).
