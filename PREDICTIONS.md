# Predictions

For each scenario in `interim/world/`, the probability (0 to 1) that it happens in my own runs this week: the tuning runs and the held-out runs of configurations A, B and Best, on the plugin as it stands at the interim commit (routed-harness 0.1.0, policy 0.1.0, Pi 1.8.0, Harbor 0.28.0 with the `pi_routed:PiRouted` adapter, engine `jev` for Best and `rules` as its fallback).

I wrote these on 8 December 2026, before any SWE-rebench or Harbor run. Before writing them, the only Pi runs I had done were two container smoke checks (one Codex call and one Jev classification) and a 16-call cache probe on the Codex login (`research/observed/`). None of those runs was a task run.

`FAILURES.md` will score these with a Brier score. Each scenario has an exact "it happened" test that applies to the committed `traces/` and `runs/`, so the score does not rest on my judgement after the fact.

| # | Scenario | Cause | P(happens) |
|---|---|---|---|
| S1 | The floor that forgot payments | Plugin | 0.03 |
| S2 | The cache that stopped matching | Pi (an extension rewriting the prompt head) | 0.04 |
| S3 | The cache that vanished from the bill | Provider (usage fields in another shape) | 0.08 |

All three probabilities are low, for different reasons. S1 needs two rare events at once. For S2, I checked the code paths that could cause it and found none in my setup. S3 rests on one part of my pool that I have not observed: the cheap tier through OpenRouter.

## History

The first version of this file (commit `bdb44fd`) predicted a different set of four scenarios: a $3 cost ceiling, a Codex effort update, price sheets that disagree, and an injected ticket. That set was dropped because Sim Hours can plant only the faults its published components declare, and those four could not be simulated faithfully. This version replaces it. I have kept the reasoning about my plugin where it still applies, notably the use of `request.messages`, the cache probe and Pi's usage normalisation.

## S1. The floor that forgot payments (0.03)

**It happened if:** in a Best trace, a `compaction` record appears; some `decision` before it has a non-null `floorTier`; and some `decision` after it has `floorTier: null` and a `to.tier` ranked below that earlier `floorTier`. In other words, the task ran below its floor after a compaction.

**Why the mechanism is real in my plugin:**
- `index.ts` (line 114) builds features from `request.messages`, the context Pi is about to send. `features.ts` (lines 47–56) collects `pathsTouched` only from tool calls in those messages: `read`/`edit`/`write`/`ls`/`find`/`grep` paths, and path-like tokens in `bash` commands.
- After a compaction, those messages are the summary plus the most recent part of the history (about 20,000 tokens by default). Tool calls older than the cut are gone. Pi's summary does list `<read-files>` and `<modified-files>`, but as text inside the summary message, and `features.ts` never reads it.
- `floorFor()` (`policy.ts` line 32) therefore returns null. The floor is recomputed on every call (line 81), and `RouterState` (`types.ts` line 117) holds tier, effort and counters but no floor. The router state survives compaction, but the floor is not part of it.

**Why it is unlikely in my runs:**
- Compaction must happen at all. Pi compacts when the context exceeds the window of the model the request is routed to, minus 16,384 reserve tokens. That is about 484,000 tokens on `gpt-6.2-sol` (window 500,000 in Pi's catalog) and about 1,032,000 on DeepSeek V4.1 Flash (1,048,576). I expect SWE-rebench tasks to stay well under that. An overflow error would also trigger a compaction, but it comes from the same limits.
- The task must also touch a floored path (`payments/`, `auth/`, `billing/`, `crypto/`) before the cut, and then step down afterwards. Few SWE-rebench repositories have such paths, and a step down still needs 3 quiet calls and a payback within 8 calls.
- Both of these are rare, and they must happen together.
- A and B cannot show it, because they have no router.

## S2. The cache that stopped matching (0.04)

**It happened if:** in the Pi session file of any A, B or Best run, the leading system message or the tool declarations differ between two consecutive calls on the same model, and the second call reads less than half of the first call's prompt tokens from cache. The calls must be no more than 30 minutes apart with no compaction between them, and this must happen on at least half of such call pairs in one task. Requiring the prefix to have actually changed keeps ordinary best-effort cache misses from counting.

**Why the mechanism is real:** an extension can rewrite the system prompt, and with it the head of every request. A cache only matches an exact prefix (**Prompt caching prices B**), so a changing head misses on every call.

**Why it is unlikely in my runs:**
- My plugin registers no `context`, `context_with_system`, `before_agent_start` or `before_provider_request` handler (`src/index.ts` subscribes only to `session_start`, `message_end`, `session_compact` and `agent_end`). It never touches the system prompt.
- Pi 1.8.0's own system prompt (`core/system-prompt.js`) carries the preamble, tools, rules, docs paths, project context files, skills and `cwd`. It has no date, time or git status, so nothing in it changes per call.
- `before_agent_start` runs once per agent run, not per call, and Harbor gives Pi one prompt per task. In Pi 1.8.0, a prompt change made there is also replayed as a mid-conversation patch on models that support it, which keeps the cached prefix. `gpt-6.2-sol` on the Codex login is marked `supportsMidConvoSystemMessages: true`. Only a per-request rewrite of the head (`context_with_system`) would miss every time, and nothing in my setup installs one.
- Observed: in the cache probe, same-model calls on `gpt-6.2-sol` read 97–99% of the prompt from cache (`research/observed/`). The isolated misses (call 2 in both runs, and call 8 in one) had an unchanged prefix, so the test above would not count them.
- The remaining 0.04 covers what I have not seen: a built-in Pi extension or the Harbor adapter (for example, if `max_turns` gets set) adding something per call, and the cheap tier, where nothing has been observed yet.

## S3. The cache that vanished from the bill (0.08)

**It happened if:** in any A, B or Best run, Pi reports `cacheRead: 0` for a call that the provider's own billing record shows as served partly from cache. The billing record is OpenRouter's generation record or activity export (cached tokens or a cache discount above zero), or the Codex backend's usage. Equivalently, the task's cache-hit rate in `runs/` or the receipt is 0% while the provider's own record shows cached tokens for the same calls.

**Why it is unlikely in my runs:**
- None of my cost accounting reads a provider-specific field. The plugin's receipts and traces read Pi's normalised `usage.cacheRead` (`src/index.ts`, `message_end`). Harbor's Pi agent sets `cached_tokens = cacheRead` from the session file (`research/research-harbor.md`, `pi.py:795-837`). The summariser I will write for `RESULTS.md` will read only those same fields, and I am committing to that here. So a renamed provider field can only reach my numbers through Pi's own parsing.
- Pi parses all the known shapes. The Responses API path reads `input_tokens_details.cached_tokens` and `cache_write_tokens` (`openai-responses-shared.js`). The Chat Completions path reads `prompt_tokens_details.cached_tokens`, then DeepSeek's `prompt_cache_hit_tokens`, then a top-level `cached_tokens` (`openai-completions.js` line 1128).
- Observed: on the Codex login, Pi reported cache reads correctly (11,008 to 11,264 tokens per call in the probe).

**Why it is not lower:**
- I have not observed the cheap tier. DeepSeek V4.1 Flash goes through OpenRouter, which can serve it from several hosts. If one of them reports cached tokens under a name outside Pi's three, Pi records 0 and my cache-hit rate for B and the cheap part of Best falls to 0% for those calls.
- A near miss I have already seen: the Codex login never reports cache-write tokens. `cacheWrite` was 0 on all 16 probe calls, although OpenAI documents `cache_write_tokens`. That is a missing write field, not a missing read field, so it does not meet the test. It does show that a provider's usage shape can differ from its documentation.
