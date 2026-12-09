# Predictions

For each scenario in `interim/world/`, the probability (0 to 1) that it happens in my own held-out runs this week (configurations A, B and Best; the tuning runs are evidence for the numbers, so they are not scored), on the plugin as it stands at the `interim` tag (routed-harness 0.1.0 with policy 0.3.0, Pi 1.8.0, Harbor 0.28.0 with the `pi_routed:PiRouted` adapter, engine `jev` for Best and `rules` as its fallback). S1 and S3 were written against policy 0.1.0; see History for what changed since and why it leaves them as they are.

I wrote these on 8 December 2026, before any SWE-rebench or Harbor run. Before writing them, the only Pi runs I had done were two container smoke checks (one Codex call and one Jev classification) and a 16-call cache probe on the Codex login (`research/observed/`). None of those runs was a task run.

`FAILURES.md` will score these with a Brier score. Each scenario has an exact "it happened" test that applies to the committed `traces/` and `runs/`, so the score does not rest on my judgement after the fact.

| # | Scenario | Cause | P(happens) |
|---|---|---|---|
| S1 | The floor that forgot payments | Plugin | 0.02 |
| S2 | The floor the image moved | Pi (an extension handing the plugin another policy file) | 0.01 |
| S3 | The cache that vanished from the bill | Provider (usage fields in another shape) | 0.05 |

All three probabilities are low, for different reasons. S1 needs two rare events at once. For S2, nothing in my setup hands the plugin a policy file other than its own. S3 rested on the one part of my pool I had not observed, the cheap tier through OpenRouter; the tuning runs have since shown Pi reading its cache counts on 197 of 204 calls.

## History

The first version of this file (commit `bdb44fd`) predicted a different set of four scenarios: a $3 cost ceiling, a Codex effort update, price sheets that disagree, and an injected ticket. That set was dropped because Sim Hours can plant only the faults its published components declare, and those four could not be simulated faithfully. This version replaces it. I have kept the reasoning about my plugin where it still applies, notably the use of `request.messages`, the cache probe and Pi's usage normalisation.

On 9 December I replaced S2. The earlier S2, "The cache that stopped matching" (an extension rewriting the prompt head, P = 0.04), could not pass Sim Hours admission: the simulator has no action that brings a lost prompt cache back, so its oracle could never repair it. The new S2 keeps the cause in Pi's extension layer, but its failure can be repaired in the simulator. Unlike the rest of this file, I wrote it after the tuning runs of 9 December (three tasks: markdownify-200, black-4952, isort-2491, one run per configuration) and before the held-out runs. The tuning runs are part of the evidence below, so its probability is not independent of them.

Between 8 and 9 December the plugin changed while it was tuned: policy 0.1.0 became 0.3.0 (separate engine bars for moving down and up, 0.85 and 0.3; the `notMidFix` rule; lower effort when calls run slow), and a `delegate` tool now sends written sub-tasks to a separate Pi process. None of this touches S1's path (features from `request.messages`, `floorFor`, no floor in `RouterState`) or S3's (accounting reads only Pi's `cacheRead`), so I left their probabilities as written. The delegate tool does open a related floor gap that none of the three tests counts: a sub-task's tier is set once, from the paths its spec names (`src/delegate.ts` lines 29–32 and 55), and the child runs with `--no-extensions`, so an `edit` sub-task whose spec never names `payments/` runs on the cheap tier even if it edits files there. It is listed here rather than folded into S1, whose test needs a compaction.

On 9 December, after the tuning runs and before the held-out runs, I revised S1 from 0.03 to 0.02 and S3 from 0.08 to 0.05, using what those runs showed (section "What the tuning runs showed", below). S2 was already written with them. The earlier numbers are in commit `bb4464b`. Because these two revisions use the tuning runs, they should be scored on the held-out runs only.

## What the tuning runs showed (9 December)

Fourteen Pi sessions from the smoke, tuning and rehearsal runs (rehearsals of the run scripts on two other tasks; the held-out ids are published on 11 December): A, B and Best on markdownify-200, black-4952, isort-2491, loguru-1306 and httpx_auth-105, with Harbor's job output in `jobs/`, which is not committed. Seven of them are Best runs with route traces.
- **No compaction anywhere.** The largest context in any call was 67,594 tokens (tune-B-isort-2491), about a seventh of the roughly 484,000 at which Pi compacts on `gpt-6.2-sol`.
- **No protected path.** No Best trace has a non-null `floorTier`, and no `pathsTouched` contains `payments/`, `auth/`, `billing/` or `crypto/`.
- **The shipped policy every time.** All seven `plugin_loaded` records load `/installed-agent/routed-harness/policy.yaml`.
- **The cheap tier reports cache reads.**
  - DeepSeek V4.1 Flash through OpenRouter reported `cacheRead > 0` on 197 of 204 calls.
  - Of the 7 without, 5 were the first DeepSeek call of a session, with a cold cache. The other 2 were mid-session misses that I have not compared with OpenRouter's billing record.
  - Sol on the Codex login reported cache reads on 140 of 165 calls.

## S1. The floor that forgot payments (0.02)

**It happened if:** in a Best trace, a `compaction` record appears; some `decision` before it has a non-null `floorTier`; and some `decision` after it has `floorTier: null` and a `to.tier` ranked below that earlier `floorTier`. In other words, the task ran below its floor after a compaction.

**Why the mechanism is real in my plugin:**
- `index.ts` (line 128) builds features from `request.messages`, the context Pi is about to send. `features.ts` (lines 50–60) collects `pathsTouched` only from tool calls in those messages: `read`/`edit`/`write`/`ls`/`find`/`grep` paths, and path-like tokens in `bash` commands.
- After a compaction, those messages are the summary plus the most recent part of the history (about 20,000 tokens by default). Tool calls older than the cut are gone. Pi's summary does list `<read-files>` and `<modified-files>`, but as text inside the summary message, and `features.ts` never reads it.
- `floorFor()` (`policy.ts` line 37) therefore returns null. The floor is recomputed on every call (line 107), and `RouterState` (`types.ts` line 141) holds tier, effort and counters but no floor. The router state survives compaction, but the floor is not part of it.

**Why it is unlikely in my runs:**
- Compaction must happen at all. Pi compacts when the context exceeds the window of the model the request is routed to, minus 16,384 reserve tokens. That is about 484,000 tokens on `gpt-6.2-sol` (window 500,000 in Pi's catalog) and about 1,032,000 on DeepSeek V4.1 Flash (1,048,576). I expect SWE-rebench tasks to stay well under that. An overflow error would also trigger a compaction, but it comes from the same limits.
- The task must also touch a floored path (`payments/`, `auth/`, `billing/`, `crypto/`) before the cut, and then step down afterwards. Few SWE-rebench repositories have such paths, and a step down still needs 3 quiet calls and a payback within 8 calls.
- Both of these are rare, and they must happen together.
- One other route to a cheap answer after compaction: once a task has spent its $3.00 ceiling, the ceiling rule moves it to the cheapest tier the floor allows, without the quiet-call and payback checks (`policy.ts` lines 200–207). With the floor lost, that is the cheap tier. It still needs the compaction, so the test above counts it.
- Observed in the tuning runs: no compaction in 14 sessions (largest context 67,594 tokens), and no Best trace touched a floored path. Held-out tasks are similar SWE-rebench tasks, so I lowered this from 0.03 to 0.02. I kept it above 0.01 because the held-out set has more tasks and a few may run much longer.
- A and B cannot show it, because they have no router.

## S2. The floor the image moved (0.01)

**It happened if:** in any Best trace, a `decision` has `floorTier: null` and a `to.tier` below strong while its `features.pathsTouched` holds a path under `payments/`, `auth/`, `billing/` or `crypto/`, no `compaction` record comes before it in that trace, and the last `plugin_loaded` record before it has a `policyPath` other than the shipped `policy.yaml` whose floors list does not match that path as written (so the loaded file is what lost the floor). A `plugin_loaded` record with another `policyPath` does not count on its own: a different policy file that still floors those paths is harmless. The compaction condition keeps S1 from counting here.

**Why the mechanism is real in my plugin:**
- `src/index.ts` (line 46) loads the policy from `ROUTE_POLICY` when that variable is set, so whatever sets up the environment Pi runs in can swap the policy without touching the plugin.
- `floorFor()` (`policy.ts` lines 37–44) compares paths as written. A floors list from another tool, with paths in another shape (absolute instead of relative, say), matches nothing, and the floor is null on every call without any error.
- A floors list that names its tier under another key would not be silent: `validatePolicy()` (`policy.ts` line 25) stops the plugin loading.

**Why it is unlikely in my runs:**
- Harbor's adapter (`harbor/pi_routed.py`) ships `policy.yaml` next to the extension and sets no `ROUTE_POLICY`, and my run scripts do not set it either.
- I install no other extension, so nothing else in the container writes a policy file.
- Observed: all seven `plugin_loaded` records from the 9 December runs load `/installed-agent/routed-harness/policy.yaml`, the shipped file, and none of those tasks touched a floored path (Harbor job output in `jobs/`, which is not committed).
- As with S1, a task must also touch a floored path, and few SWE-rebench repositories have one.
- The remaining 0.01 covers a mistake of my own between now and the runs, such as a `ROUTE_POLICY` left in a shell and a path-shape miss in a policy file that I have not foreseen.

## S3. The cache that vanished from the bill (0.05)

**It happened if:** in any held-out A, B or Best run, my cost accounting prices cached input at the full rate because it read a usage field that did not hold the cached tokens. Concretely, for some call either Pi's session file records `cacheRead: 0` while the provider's own record for the same request (OpenRouter generation record matched by generation id, or the Codex response usage) shows cached tokens above zero, or the input cost that `scripts/summarize.mjs` or a receipt charges for a task is higher than `prices.yaml` gives for the same calls' cached and uncached tokens as Pi's session files record them, by more than rounding. Calls with no matched provider record are left out; if no held-out run keeps the provider records, the first branch is unscorable and only the second counts.

**Why it is unlikely in my runs:**
- None of my cost accounting reads a provider-specific field. The plugin's receipts and traces read Pi's normalised `usage.cacheRead` (`src/index.ts`, `message_end`). Harbor's Pi agent sets `cached_tokens = cacheRead` from the session file (`research/research-harbor.md`, `pi.py:795-837`). The summariser I will write for `RESULTS.md` will read only those same fields, and I am committing to that here. So a renamed provider field can only reach my numbers through Pi's own parsing.
- Pi parses all the known shapes. The Responses API path reads `input_tokens_details.cached_tokens` and `cache_write_tokens` (`openai-responses-shared.js`). The Chat Completions path reads `prompt_tokens_details.cached_tokens`, then DeepSeek's `prompt_cache_hit_tokens`, then a top-level `cached_tokens` (`openai-completions.js` line 1128).
- Observed: on the Codex login, Pi reported cache reads correctly (11,008 to 11,264 tokens per call in the probe).

- Observed in the delegate smoke test committed in `research/observed/delegate-smoke-20261209.jsonl`: both DeepSeek calls through OpenRouter carried `cacheRead` (1,664 and 1,792 tokens).
- Observed in the tuning runs: the cheap tier through OpenRouter reported cache reads on 197 of 204 DeepSeek calls, so Pi parses the shape OpenRouter returned. This was the part I had not observed when I first wrote 0.08, so I lowered it to 0.05.

**Why it is not lower:**
- Two DeepSeek calls missed the cache in the middle of a session (tune-Best-black-4952 call 4, tune-BestD2-isort-2491 call 2). They may be ordinary best-effort misses or a different OpenRouter host; I have not checked them against OpenRouter's billing record, which is what the test needs. OpenRouter can serve DeepSeek from more than one host, and a host that names cached tokens outside Pi's three shapes would meet the test.
- A near miss I have already seen: the Codex login never reports cache-write tokens. `cacheWrite` was 0 on all 16 probe calls, although OpenAI documents `cache_write_tokens`. That is a missing write field, not a missing read field, so it does not meet the test. It does show that a provider's usage shape can differ from its documentation.
