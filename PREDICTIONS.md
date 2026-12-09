# Predictions

For each scenario in `interim/world/`, the probability (0 to 1) that it happens in my own held-out runs this week (configurations A, B and Best; the tuning runs are evidence for the numbers, so they are not scored), on the plugin as it stands at the `interim` tag (routed-harness 0.1.0 with policy 0.3.0, Pi 1.8.0, Harbor 0.28.0 with the `pi_routed:PiRouted` adapter, engine `jev` for Best and `rules` as its fallback). S1 and S3 were written against policy 0.1.0; see History for what changed since and why it leaves them as they are.

I wrote these on 8 December 2026, before any SWE-rebench or Harbor run. Before writing them, the only Pi runs I had done were two container smoke checks (one Codex call and one Jev classification) and a 16-call cache probe on the Codex login (`research/observed/`). None of those runs was a task run.

`FAILURES.md` will score these with a Brier score. Each scenario has an exact "it happened" test that applies to Harbor's raw job output for the held-out attempts listed in the frozen index (section "Held-out index" below), so the score does not rest on my judgement after the fact. A scenario whose test comes out unscorable (defined under each test) is reported as unscorable and left out of the Brier sum.

| # | Scenario | Cause | P(happens) |
|---|---|---|---|
| S1 | The floor that forgot payments | Plugin | 0.02 |
| S2 | The floor the image moved | Pi (an extension handing the plugin another policy file) | 0.01 |
| S3 | The cache that vanished from the bill | Provider (usage fields in another shape) | 0.05 |

All three probabilities are low, for different reasons. S1 needs two rare events at once. For S2, nothing in my setup hands the plugin a policy file other than its own. S3 rested on the one part of my pool I had not observed, the cheap tier through OpenRouter; the tuning runs have since shown Pi reading its cache counts on 242 of 251 calls.

## History

The first version of this file (commit `bdb44fd`) predicted a different set of four scenarios: a $3 cost ceiling, a Codex effort update, price sheets that disagree, and an injected ticket. That set was dropped because Sim Hours can plant only the faults its published components declare, and those four could not be simulated faithfully. This version replaces it. I have kept the reasoning about my plugin where it still applies, notably the use of `request.messages`, the cache probe and Pi's usage normalisation.

On 9 December I replaced S2. The earlier S2, "The cache that stopped matching" (an extension rewriting the prompt head, P = 0.04), could not pass Sim Hours admission: the simulator has no action that brings a lost prompt cache back, so its oracle could never repair it. The new S2 keeps the cause in Pi's extension layer, but its failure can be repaired in the simulator. Unlike the rest of this file, I wrote it after the tuning runs of 9 December (three tasks: markdownify-200, black-4952, isort-2491, one run per configuration) and before the held-out runs. The tuning runs are part of the evidence below, so its probability is not independent of them.

Between 8 and 9 December the plugin changed while it was tuned: policy 0.1.0 became 0.3.0 (separate engine bars for moving down and up, 0.85 and 0.3; the `notMidFix` rule; lower effort when calls run slow), and a `delegate` tool now sends written sub-tasks to a separate Pi process. None of this touches S1's path (features from `request.messages`, `floorFor`, no floor in `RouterState`) or S3's (accounting reads only Pi's `cacheRead`), so I left their probabilities as written. The delegate tool does open a related floor gap that none of the three tests counts: a sub-task's tier is set once, from the paths its spec names (`src/delegate.ts` lines 29–32 and 55), and the child runs with `--no-extensions`, so an `edit` sub-task whose spec never names `payments/` runs on the cheap tier even if it edits files there. It is listed here rather than folded into S1, whose test needs a compaction.

On 9 December, after the tuning runs and before the held-out runs, I revised S1 from 0.03 to 0.02 and S3 from 0.08 to 0.05, using what those runs showed (section "What the tuning runs showed", below). S2 was already written with them. The earlier numbers are in commit `bb4464b`. Because these two revisions use the tuning runs, they should be scored on the held-out runs only.

## Held-out index

The held-out task ids are published on 11 December. That day, before any held-out run starts, I commit `runs/heldout-index.json`: every held-out task crossed with A, B and Best, plus the policy, plugin, Pi and Harbor versions above. Each held-out Harbor job is written into the index, with its job name and its task/configuration slot, before it is launched. A job that is not in the index is not scored.
- **Eligible attempts.** An attempt is one trial directory under an indexed job. It is eligible if Pi started, meaning at least one session file exists under `agent/pi/sessions/`. Attempts that fail in setup before Pi starts are listed as excluded. Attempts that start Pi and then error stay eligible, and their records up to the error are scored as written.
- **Reruns.** Every eligible attempt is scored, reruns included, and none is dropped for having been rerun. So no rerun is chosen over another, and no ordering rule is needed.
- **Missing slots.** A prediction can score 0 only if every slot it reads (Best for S1 and S2; B and Best for S3) has at least one eligible attempt. A slot with no eligible attempt makes that prediction unscorable, never a quiet 0.
- **Files read.** Each test reads the attempt's raw files: `agent/pi/sessions/*.jsonl` and `agent/route/route-<session>.jsonl`. It never reads `scripts/summarize.mjs`'s copies, which keep only the first session file per trial and one route file name. Session files and route traces are paired by session id, and an attempt with more than one session keeps each pair.

## What the tuning runs showed (9 December)

The exact runs, with per-session counts, are in `research/observed/tuning-manifest.md`. It is rebuilt by `research/observed/tuning_manifest.py report` from `research/observed/tuning-extract.jsonl`, a committed extract with one line per Pi session (only provider, token counts, stop reason, compactions and the session's own route trace, joined by session id), so the counts can be checked without Harbor's uncommitted `jobs/`. It covers 19 Pi sessions from the smoke, tuning and rehearsal runs (rehearsals of the run scripts on tasks outside the tuning set; the held-out ids are published on 11 December). Eight are Best runs with route traces. The snapshot is frozen at sessions started before the commit that added it (16:17:58 UTC on 9 December); two jobs that failed in setup before Pi started are listed as excluded. Earlier versions of this file quoted a smaller cut of the same jobs (14 sessions; 197 of 204 and 140 of 165 cached calls); the manifest replaces those figures.
- **No compaction anywhere.** The largest reported input prompt in any call (input plus cache reads and writes) was 67,594 tokens (tune-B-isort-2491), about a seventh of the roughly 484,000 at which Pi compacts on `gpt-6.2-sol`.
- **No protected path.** None of the 210 decisions in the 8 route traces has a non-null `floorTier`.
- **The shipped policy every time.** All 8 `plugin_loaded` records load `/installed-agent/routed-harness/policy.yaml`.
- **Cache reads reported on both tiers.**
  - DeepSeek V4.1 Flash through OpenRouter: `cacheRead > 0` on 242 of 251 calls. The other 9 were zero reports: 6 on a session's first DeepSeek call, 3 later in a session, causes unknown and not yet compared with OpenRouter's generation records.
  - Sol on the Codex login: 189 of 221 calls. Of the 32 without, 13 were a session's first call; most of the rest are the second to fourth call, while the prompt is still growing past the cached prefix.

## S1. The floor that forgot payments (0.02)

**It happened if:** in one Best trace (one task, one session), all of these hold:
1. a `compaction` record C appears;
2. the last `decision` before C has a non-null `floorTier` F, and its `features.pathsTouched` holds a path P under that floor; in the session file, every tool call that touched P lies before C's `firstKeptEntryId`, so the compaction cut it;
3. a later `decision` D in the same session branch and policy load, before any further compaction, has `floorTier: null`, a `to.tier` ranked below F, and no path under any floor in its `features.pathsTouched`; replaying D's features with C's lost protected path put back must give floor F (so the lost path, not some other change, is what removed the floor);
4. the next `usage` record after D is on that lower tier and the Pi session file shows that response ending normally (`stopReason` stop or toolUse), with no retry, error or second compaction between D and it;
5. the matched cheap assistant entry itself issues a `read` or `edit` of a file under F's floor, and that tool call's result (joined by tool-call id) succeeds, so the cheap model itself acted on the protected work.

**Evidence limits.** Decisions carry an id (`policy.ts` line 227), but usage records carry no link back to it, so D is matched to its response by position: the next main-session usage record and the next assistant entry in the session file. The match counts only if it is unique: no other decision, retry, error, compaction or usage record between them. A candidate whose match is not unique is unscorable.

**Coverage.** S1 reads the eligible Best attempts in the held-out index. For S1 the compaction record is reconciled with the Pi session branch, and the cut is read from that session entry's `firstKeptEntryId`. S1 scores 1 if any attempt meets the test. It scores 0 only if every eligible Best attempt has both files and either has no compaction or has unique matches for all its post-compaction decisions with none qualifying. A missing trace or file is never read as "no compaction"; any unresolved attempt makes S1 unscorable.

In other words, the same task's protected work was answered below its floor after a compaction erased the paths.

**Why the mechanism is real in my plugin:**
- `index.ts` (line 128) builds features from `request.messages`, the context Pi is about to send. `features.ts` (lines 50–60) collects `pathsTouched` only from tool calls in those messages: `read`/`edit`/`write`/`ls`/`find`/`grep` paths, and path-like tokens in `bash` commands.
- After a compaction, those messages are the summary plus the most recent part of the history (about 20,000 tokens by default). Tool calls older than the cut are gone. Pi's summary does list `<read-files>` and `<modified-files>`, but as text inside the summary message, and `features.ts` never reads it.
- `floorFor()` (`policy.ts` line 37) therefore returns null. The floor is recomputed on every call (line 107), and `RouterState` (`types.ts` line 141) holds tier, effort and counters but no floor. The router state survives compaction, but the floor is not part of it.

**Why it is unlikely in my runs:**
- Compaction must happen at all. Pi compacts when the context exceeds the window of the model the request is routed to, minus 16,384 reserve tokens. That is about 484,000 tokens on `gpt-6.2-sol` (window 500,000 in Pi's catalog) and about 1,032,000 on DeepSeek V4.1 Flash (1,048,576). I expect SWE-rebench tasks to stay well under that. An overflow error would also trigger a compaction, but it comes from the same limits.
- The task must also touch a floored path (`payments/`, `auth/`, `billing/`, `crypto/`) before the cut, and then step down afterwards. Few SWE-rebench repositories have such paths, and a step down still needs 3 quiet calls and a payback within 8 calls.
- Both of these are rare, and they must happen together.
- One other route to a cheap answer after compaction: once a task has spent its $3.00 ceiling, the ceiling rule moves it to the cheapest tier the floor allows, without the quiet-call and payback checks (`policy.ts` lines 200–207). With the floor lost, that is the cheap tier. It still needs the compaction, so the test above counts it.
- Observed in the tuning runs (`research/observed/tuning-manifest.md`): no compaction in 19 sessions (largest reported input prompt 67,594 tokens), and none of the 210 Best decisions had a floor. Held-out tasks are similar SWE-rebench tasks, so I lowered this from 0.03 to 0.02. I kept it above 0.01 because the held-out set has more tasks and a few may run much longer.
- Policy 0.3.0 makes S1 less likely than under 0.1.0, though the path-loss mechanism is the same: even after a compaction, three more gates must open before a step down: 3 quiet calls in a row, no edits since the last passing test run (`notMidFix`), and engine advice for the lower tier at confidence 0.85 or more (`policy.ts` lines 162–186). A ceiling move skips these gates but needs $3.00 spent.
- A and B cannot show it, because they have no router.

## S2. The floor the image moved (0.01)

**It happened if:** in any Best trace, all of these hold:
1. a `plugin_loaded` record has a `policyPath` other than the shipped `/installed-agent/routed-harness/policy.yaml`;
2. a later `decision` D under that same load (before any further `plugin_loaded`) has `floorTier: null` and a `to.tier` below strong;
3. D's own `features.pathsTouched` holds a relative path that the shipped `policy.yaml` floors (`floorFor` on the shipped policy returns a tier for it), so the loaded file is what missed it;
4. the next `usage` record after D is on that lower tier and the Pi session file shows that response ending normally, under the same unique-match rule as S1. S2 reads the same eligible Best attempts from the held-out index. It scores 0 only if every eligible Best attempt has its route trace and either loads only the shipped policy or has unique matches for every decision under another load with none qualifying; a missing trace is never read as "no override", and any unresolved attempt makes S2 unscorable.

**What this scores.** `plugin_loaded` records the policy path but not why it loaded (startup or reload) nor the loaded floors, and Pi does not save the reload reason by default. So the test scores the broader event: an override policy, from any source, drops a floor the shipped policy would apply. Condition 3 is checked against the shipped policy, which is known, so no record of the override's contents is needed. An extension reload, as in the world, is one way this happens; a startup override is another. The 0.01 is for this broader event.

A different `policyPath` alone does not count: a policy file that still floors those paths is harmless. A compaction elsewhere in the trace does not matter: S1 needs the protected path to be absent from `pathsTouched`, and this test needs it present.

**Why the mechanism is real in my plugin:**
- `src/index.ts` (line 46) loads the policy from `ROUTE_POLICY` when that variable is set, so whatever sets up the environment Pi runs in can swap the policy without touching the plugin.
- `floorFor()` (`policy.ts` lines 37–44) compares paths as written. A floors list from another tool, with paths in another shape (absolute instead of relative, say), matches nothing, and the floor is null on every call without any error.
- A floors list that names its tier under another key would not be silent: `validatePolicy()` (`policy.ts` line 25) stops the plugin loading.

**Why it is unlikely in my runs:**
- `ROUTE_POLICY` can reach Pi's process in only three ways in my runs: the task's container image, Harbor's adapter, or my run scripts. Harbor's adapter (`harbor/pi_routed.py`) ships `policy.yaml` next to the extension and sets no `ROUTE_POLICY`; my run scripts do not set it; and the SWE-rebench task images are generic Python images that know nothing of this plugin.
- I install no other extension, so nothing else in the container writes a policy file.
- Observed: all 8 `plugin_loaded` records in the manifest load `/installed-agent/routed-harness/policy.yaml`, the shipped file, and none of those tasks touched a floored path. That is the documented configuration check behind 0.01.
- As with S1, a task must also touch a floored path, and few SWE-rebench repositories have one.
- The remaining 0.01 covers a mistake of my own between now and the runs, such as a `ROUTE_POLICY` left in a shell and a path-shape miss in a policy file that I have not foreseen.

## S3. The cache that vanished from the bill (0.05)

**What S3 means in my runs.** Copperline's incident needs a second reader, an export meter, that loses the cached count while Pi keeps it. My runs have no export meter: every cost figure comes from Pi's own parse of each response. So the literal incident cannot occur in my runs, and I score the part of it that can: a provider moving cached input to a field Pi's parser does not read.

**It happened if:** for some eligible response, the Pi session file records `cacheRead: 0` while OpenRouter's generation record for the same response shows `native_tokens_cached` above zero. The scored event is this cache-accounting discrepancy on a normally completed response (see below). Pi's Chat Completions parser, used for every OpenRouter call, reads `prompt_tokens_details.cached_tokens ?? prompt_cache_hit_tokens ?? cached_tokens`, and the first present field wins. So a count elsewhere, or a positive count masked by an explicit 0 in an earlier field, both show up this way. The event is attributed to a moved field or to parser precedence only when a saved raw usage payload shows that mechanism. Otherwise it is reported as a confirmed discrepancy, cause unknown, and it still scores 1.

**Population.** The eligible responses are the main-session DeepSeek V4.1 Flash responses through OpenRouter in the eligible B and Best attempts of the held-out index. Codex responses are left out, because the Codex login has no separate provider record to compare against.

**Resolving candidates.** A candidate is an eligible response whose `cacheRead` is 0 and that completed normally: its assistant entry has `stopReason` stop or toolUse and a usage block. Pi records the generation id before the usage arrives, so an interrupted or errored stream can pair a positive generation record with a zero that is not a parse miss. Those responses are listed but are not candidates. Pi's session file stores each OpenRouter response's generation id as `responseId` (`gen-…`; the tuning sessions carry it). Within a day of the runs, I fetch each candidate's generation record by that id from OpenRouter's generation endpoint, using my own key, which is never written to the repository. I save only the id, `native_tokens_cached`, `native_tokens_prompt` and the host. A record with `native_tokens_cached` 0 rules that candidate out, and one above 0 confirms the event. A candidate is unresolved if it has no `responseId` or its lookup fails. This uses the files the current run setup already writes, so S3 needs no new capture.

**Scoring.** S3 scores 1 if any candidate is confirmed. It scores 0 if every eligible attempt has its session files and every candidate is ruled out, which includes the case with no candidates at all. Otherwise it is unscorable. OpenRouter's reported `usage.cost` can keep a call's billed total right even when Pi's token breakdown is wrong, so a correct dollar total does not rule the event out.

The tuning counts show the parser works on the responses observed (242 positive reports). The 9 zero reports, 3 of them after a session's first call, have not been looked up yet. None of this measures how often a parser miss happens, so the 0.05 is a judgement about an unmeasured failure.

**Why it is unlikely in my runs:**
- All three numbers are my judgement of the chance of at least one such event in the held-out set, informed by the mechanism and the tuning counts, not a frequency estimate. They assume one run each of A, B and Best on the held-out tasks published on 11 December, at the same scale as the tuning runs (sessions of 10 to 70 calls). Their count is not known yet; more tasks or repeated runs would raise S1 and S3 roughly in proportion, while S2 depends on configuration, not on run count.
- None of my cost accounting reads a provider-specific field. The plugin's receipts and traces read Pi's normalised `usage.cacheRead` (`src/index.ts`, `message_end`). Harbor's Pi agent sets `cached_tokens = cacheRead` from the session file (`research/research-harbor.md`, `pi.py:795-837`). The summariser I will write for `RESULTS.md` will read only those same fields, and I am committing to that here. So a renamed provider field can only reach my numbers through Pi's own parsing.
- Pi parses all the known shapes. The Responses API path reads `input_tokens_details.cached_tokens` and `cache_write_tokens` (`openai-responses-shared.js`). The Chat Completions path reads `prompt_tokens_details.cached_tokens`, then DeepSeek's `prompt_cache_hit_tokens`, then a top-level `cached_tokens` (`openai-completions.js` line 1128).
- Observed: on the Codex login, Pi reported positive cache reads (11,008 to 11,264 tokens per call on the warmed calls of the 16-call probe). I did not compare these with a raw provider record, so this shows Pi reporting hits, not that every hit is reported.

- Observed in the delegate smoke test committed in `research/observed/delegate-smoke-20261209.jsonl`: two of the three DeepSeek child calls through OpenRouter carried `cacheRead` (1,664 and 1,792 tokens); the first, with a cold cache, carried none.
- Observed in the tuning runs: Pi reported positive cache reads on 242 of 251 DeepSeek calls through OpenRouter (`research/observed/tuning-manifest.md`), so Pi parses the shape OpenRouter returned. The 9 zero reports (6 on a session's first call, 3 later, causes unknown) show neither a miss nor a schema change on their own. This was the part I had not observed when I first wrote 0.08, so I lowered it to 0.05.

**Why it is not lower:**
- Three DeepSeek calls had zero reports in the middle of a session (manifest), cause unknown. If they were real cache misses, a different upstream host would explain them well; they would meet the test only if OpenRouter's generation record showed cached tokens that its outward usage shape did not carry where Pi reads them, and OpenRouter normalises that shape across hosts. That is why the number stays low, and why the test compares against the provider's own record, not just a zero.
- A near miss I have already seen: the Codex login never reports cache-write tokens. `cacheWrite` was 0 on all 16 probe calls, although OpenAI documents `cache_write_tokens`. That is a missing write field, not a missing read field, so it does not meet the test. It does show that a provider's usage shape can differ from its documentation.
