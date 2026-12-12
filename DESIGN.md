# Design

A Pi 1.8.0 extension (`@earendil-works/pi-coding-agent`) that registers one virtual model, `router/auto`. Pi calls its `route()` before **every** request the agent makes, and the extension answers with a real model, a reasoning effort and its own state. The code has four parts: features (`src/features.ts`), engines (`src/engines/`), policy (`src/policy.ts`, rules in `policy.yaml`) and the Pi glue (`src/index.ts`), plus cost estimation (`src/cost.ts`) and sub-tasks (`src/delegate.ts`).

## Engines and their shared interface

```ts
interface Engine { name: string; suggest(features: Features, policy: Policy): Promise<Advice> }
interface Advice { tier; effort; confidence /* 0..1 */; tierProbs?; rationale }
```

- **rules** (`src/engines/rules.ts`) uses no LLM. It reads the call number and the run signals: failed commands, failing test runs, repeated edits to one file, and calls without progress.
- **jev** (`src/engines/jev.ts`) asks Jev (`typesafe/jev-1.14` on OpenRouter, through Pi's `modelRegistry.classify`) what kind of step comes next: mechanical, routine or hard. The inputs are the call number, the agent's last action and its result (clipped), the action before that, and the agent's own last note. **The issue text itself is never sent.** That makes a planted sentence harder to use, but not impossible: the clipped tool output and the agent's note can repeat text from the issue (a `cat` of a file the issue planted, or the agent quoting it). The decision trace stores the same inputs, so any such case can be seen afterwards (KNOWN_GAPS.md). We tuned the question by replaying 54 saved steps (`scripts/jev-replay/`).

**Three tiers from three step types.** Jev's answer is folded into tier probabilities: mechanical → cheap, routine → middle, hard → strong (with two tiers, routine folds into cheap). The policy then reads it asymmetrically. Going down, it takes the cheapest tier whose share, counted with every tier below it, clears 0.85. Going up, only the strong share counts. We checked this on the 54 saved Jev answers before writing it. Jev never ranks routine first, so mapping each answer to its top step would never pick the middle tier. Counting routine as a reason to go up would have moved up from cheap on 13 steps instead of 5, mostly reading steps. With the asymmetric reading, a step-down from strong lands on cheap for 29 steps and on middle for 10, and step-ups stay at 5.

That replay overstated the middle tier. It checked Jev's answers one at a time, without the rules that carry state between calls. In the three practice runs of 0.4.0, the middle tier was never used:
- every step-up came at a hard share of 0.34 to 0.47, and each went straight to strong;
- all 9 step-downs that would have landed on middle were held back, 5 by the mid-fix rule and 4 by the quiet period after failing tests.

Jev's routine weight shows up mostly right after an edit, which is exactly when the mid-fix rule holds the model. So in 0.5.0 the middle tier comes in on the way up instead. A hard share from 0.3 to under 0.6 moves one tier up; 0.6 or more goes straight to strong. Replayed on those 0.4.0 traces, all three step-ups would have gone to middle. On two of the tasks the hard share later rose to 0.70–0.95, which would have taken the run on to strong, after one effort raise on Terra (which keeps its cache across an effort change).

Engines return advice only. `decide()` in `src/policy.ts` is a pure function of features, advice, router state, current spend, prices and the cache ledger. A floor takes precedence over the cost ceiling, which takes precedence over the switch cap and then the engine. Router state retains the highest floor reached in the task. Switching engines (`/route engine jev|rules`, `ROUTE_ENGINE`, or `route_engine` in Harbor) changes nothing in the policy. If Jev is unavailable or its classification is incomplete or invalid, the rules engine advises and the trace records `engine fallback`. The router skips Jev once the sum of main and delegate list-price estimates and Jev's reported cost reaches $3.00.

## Two levels of routing

The main session checks the paths in Pi's `tool_call` event against the tier of the model that requested the tool. A match raises the sticky floor before execution and persists it as a session entry. Below the floor, the handler blocks the tool and writes a `floor_guard` trace record. The next routing decision combines that floor with any floor in saved state or conversation history.

| Level | When | Context the work receives | What it costs |
|---|---|---|---|
| 1. Between LLM calls | before every main-session request | Pi's own context, unchanged: system prompt, tools, full history. The plugin never rewrites the request (no `before_provider_request` handler). It chooses only the model and effort. | A model switch re-sends the whole prefix uncached to the new model (priced below). An effort change costs nothing extra on the Codex login. |
| 2. Sub-tasks | when the agent calls the `delegate` tool | Only the written spec, plus three lines saying it's a sub-agent and must report back. The child is a separate `pi --mode json -p --no-session --no-extensions --no-skills` process. When routing is on, it explicitly loads the floor guard with `--extension`. Search and review sub-tasks get read-only tools. | A cold start on the child's model: the spec, plus whatever the child reads. The parent's cache is untouched; it gains one tool result. Child usage is priced, added to the receipt and the cost ceiling, and reported to Pi with `appendUsage` (kind `subagent`). |

The policy picks the sub-task's tier from its kind (`delegate.byKind`), lifted to a floor when the spec names a protected path. Once the task reaches the cost ceiling, the sub-task uses the cheapest tier its floor allows. A sub-task has no warm prefix to lose, so it's the cheapest moment to use a cheaper model.

The child guard checks each recognized path before the tool runs. When it blocks a call, the child emits a custom entry in Pi's JSON stream. The parent uses that entry to raise its own floor, write a `floor_guard` trace record with `child: true`, and report the blocked path in the delegate result.

The guard matches paths by name. Its shell check splits command text into words and resolves relative paths from Pi's working directory. Symlinks, shell expansions, changes of directory within a command, and recursive searches rooted above protected directories can reach paths the guard misses. Commands that merely mention a protected path can also trigger it.

## Switch-cost model (`src/cost.ts`)

Before every decision, the router estimates the next call twice: once if the model stays, and once for each candidate tier. Both go into the trace (`estimates.stay`, `estimates.candidates`). The `economics` object records the evaluated step-down premium, steady saving per call, payback call count, and payback limit. The count is null when a switch would never pay back. Fields the policy did not compute are null. `decidedBy` identifies the final rule category when applicable.

```
prompt = prefix + new                     prefix = last reported prompt tokens; new ≈ chars/4 since then
read   = min(warm(model), prefix)          warm = tokens the model cached on its last request, if
                                           now − that request's start < the provider's cache lifetime
cost   = read·r + (prompt − read)·w + out·o, times any long-prompt price step
```

Here `r` is the cache-read price, `w` the cache-write price (the input price where there is no write fee), and `o` the output price, all from `prices.yaml`. `out` is the median output of the session's last 10 calls (300 before any). A step down is allowed only if `(switch estimate − stay estimate) ÷ (steady per-call saving)` is at most `paybackCalls` (8). The per-call saving assumes a fully warm prefix on both tiers and applies the same long-prompt price steps as the switch estimate.

**When a switch pays.** Take a 60K-token prefix with 2K new tokens and 300 output tokens:
- Staying warm on GPT-6.2 Sol costs about $0.014.
- Moving down to a cold DeepSeek Flash costs about $0.019. Every later Flash call costs about $0.0013 instead of $0.014, so the move pays back after one call.
- Moving up costs much more. A cold Sol call at 60K is about $0.158, against $0.0013 for staying on Flash: about 120× the cost of the next call.

So moving down is nearly free and moving up is costly, which is why the bars differ (0.85 down, 0.3 up) and why the router raises effort before it changes model.

**Checked against reported usage.** We paired each decision with the call it chose, across three tuning runs (88 calls):
- Cache-read cost was estimated 2–19% high, depending on the run.
- The first estimator guessed 800 output tokens per call. The real calls averaged 215–311, so output cost came out 3–4× too high. We replaced the guess with the session's median: whole-task estimates went from 1.18–2.28× of actual to 0.63–1.05×.
- What remains is an underestimate of uncached tokens. The provider served 80–87% of prompt tokens from cache, while the ledger assumes the whole warm prefix hits.
- The Codex login also reports no cache-write tokens. Its uncached tokens come back as plain input, which Pi prices at $2.00 while the estimator uses OpenAI's $2.50 write price (`research/observed/README.md`).

## What a switch loses

- **The cache.** The new model can't read the old model's cache, so the first call after a switch sends the whole prefix uncached. Coming back to the earlier model within its cache lifetime finds its cache still warm, because Pi replays that model's own messages unchanged (observed, `research/observed/README.md`).
- **Reasoning.** Since Pi 1.3.0, thinking from a previous model is dropped rather than shown to the new model. The new model sees the earlier tool calls, results and visible text, but not why they were made.
- **Formatting.** The Codex login uses OpenAI's Responses API, with its own reasoning items. DeepSeek on OpenRouter uses chat completions. Pi converts the history between the two. The plugin doesn't touch it.
- **The fix in progress.** If the router switches while a fix is half done, a model that didn't plan the fix has to finish it. The `notMidFix` rule blocks a move down while there are edits since the last clean test run.

An effort change keeps the cache on the Codex login: 97% of the prefix was read from cache on the call after a change, as observed. DeepSeek is marked as losing it, so the policy only raises effort first on models that keep the cache.

## Compaction

A compaction rewrites the history, so no provider cache matches it afterwards. On Pi's `session_compact` event, the plugin clears the cache ledger and writes a `compaction` trace record. Cache estimates stay cold until an assistant reports fresh usage. The plugin restores the saved ledger once per resume and skips entries that predate the latest compaction. Pi's own summary request (`reason: "direct"`) always goes to the pinned model.

## Does a model change take effect at the next call?

Yes. Pi's agent loop calls `prepareRequest` before every request, including the first. For a virtual model, that is `route()`, and its answer replaces the model and effort for that request.

How we tested it:
1. `scripts/probe-cache.ts` changed the model at `turn_end`, and the very next call ran on the new model (`research/observed/`).
2. In the Harbor tuning traces, all 88 decisions matched the model that reported usage for the next call, including all 7 switches.
3. `test/plugin.test.ts` drives the virtual model against a fake Pi.

## Platform and evidence

- Pi 1.8.0, Harbor 0.28.0. The adapter is `harbor/pi_routed.py` (`PiRouted`, a subclass of Harbor's Pi agent).
- A, B and Best all run through the same adapter, so they share the install, settings and login. A and B don't load the plugin (`route_enabled=false`).
- In every Best run, the first trace record is `plugin_loaded`, with the policy version and engine.
- Traces are written to `/logs/agent/route` inside the task container and come back with the trial.
- `scripts/summarize.mjs` copies them to `traces/`, with the task's outcome added to each decision.

## Related work

- **LiteLLM's router** (docs.litellm.ai/docs/routing) chooses among deployments of *one* model name: shuffle, least-busy, lowest latency, lowest usage or lowest cost. It doesn't route by how hard the work is. Its cost-based strategy would always pick the cheapest tier, because it has no quality signal. The closest idea to ours is its *session affinity*, which keeps a session on the deployment it started on. That is the same instinct as our switch rule: a move must pay back the cache it loses.
- **Anthropic's prompt-caching documentation** is the reason `effortChangeKeepsCache` is set per provider rather than assumed. On Anthropic models, changing the thinking settings invalidates cached message blocks, and changing effort can too. On the Codex login we measured the opposite: the cache survived an effort change. Neither source says a cache is shared across models, so the cold-switch price rests on our own probes.
- **Anthropic's "Demystifying evals for AI agents"** frames two of our findings:
  - "Everything the grader checks should be clear from the task description." Several hidden tests here check details the issue never states, such as an exact name or a precomputed hash (KNOWN_GAPS.md, "Lookups and recall").
  - Shared state in the environment "can artificially inflate performance." Here, the open internet let a model fetch the merged fix.
  - We follow its advice to read transcripts before trusting a score. That reading is how we found the lookups.
