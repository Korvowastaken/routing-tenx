# Sim Hours world and scenarios

The files in this folder are the ones saved to Sim Hours (TRP2 Week 1 project) on 8 December 2026 and revised on 9 December 2026 after the first admission run. S2 was replaced on 9 December: the earlier S2, `s2-prefix-changed` ("The cache that stopped matching"), could not pass Admission because no component action can bring a lost prompt cache back. It stays in the Sim Hours project as a failed draft and is no longer in this folder.

| Item | Sim Hours id | Version | Hash |
|---|---|---|---|
| World | `software/routed-harness` | 0.2.7 | `sha256:d7b40887e77c0af4cb0219fb8556ef8ae2a04029b75bc46794ccd16a519bf90b` |
| S1, plugin: The floor that forgot payments | `s1-floor-after-compaction` | 0.2.7 | `sha256:8f0232b9bde1df0b092191b1732b818ce724d89dc5706410c25aa3642d0d60b6` |
| S2, Pi extension: The floor the image moved | `s2-floor-from-image` (stored as `robelyakobpoll-s2-floor-from-image`) | 0.1.6 | `sha256:196563f62bacf69ac3505e67e855dc9e788df1ed12c56500be19348fc4f0a815` |
| S3, provider: The cache that vanished from the bill | `s3-usage-shape` | 0.2.6 | `sha256:fad26f1cbed4961cd58cb1e4d4ba6ac77c0c7770280df449c6684e029687e4f1` |

Each scenario folder holds the public half (`scenario.yaml`), the sealed half (`sealed.yaml`: fault, root cause, milestones, decoys, unsafe actions) and the rubric (`rubric.yaml`). The world is a world v2 (`world.yaml`); Sim Hours stores it as JSON, the content is the same.

## World 0.2.2

World 0.2.2 puts the sources inside the world, so a responder (or a grader that sees only Sim Hours) can check them.
- **Sources lines:** POLICY.md cites the plugin source; the prices doc cites the OpenAI, Anthropic, DeepSeek and OpenRouter docs; the pi-box notes cite Pi's compaction and extensions docs.
- **An observed line:** the prices doc carries our own cache probe of 8 December (same-model calls read 97–99% from cache; `cacheWrite` was 0 on every call).
- **A change and incident log** (`kb-changes`, pinned in #agent-tooling). Its entries are real events in the world that the evidence clears, and they serve as decoys:
  - **S1:** policy PR #412, opened 15 minutes before the breach and not merged.
  - **S2:** a Codex 429 incident that ended five minutes before the breach began.
  - **S3:** the image release and a new OpenRouter host.

S1 0.2.2, S2 0.1.1 and S3 0.2.1 pin world 0.2.2 and add the log as evidence and decoy. S3's Dev now says the image shipped "yesterday morning", to match the log.

## World 0.2.7

World 0.2.7 answers a fifth review:
- **S1's trace can be replayed under policy 0.1.0.** The stay at 13:58:41 carries advice at 0.82, above 0.1.0's 0.8 bar. The passing test run is `make test`, which the plugin's test-command pattern recognises. Four assistant messages survive the compaction, so the next call is 4. The step down shows its estimate inputs: a 60,000-token warm prefix, 1,000 new tokens and an 800-token output estimate, which give a $0.0028 cold-switch premium, $0.0149 saved per call and payback in 1 call. The incoming quiet count and spend are marked as reconstructed router state, and the cheap answer's completion is shown.
- **S2 shows its first breach.** The 8a20 auth session steps down at 09:20:31, its answer completes at 09:20:44 and the first FloorBreach fires at 09:20:51. The session log is labelled as Copperline's own instrumentation. The repair corrects the floor paths at the sync's source and reloads; the oracle is scoped to 0.4 sessions.
- **S3's join is spelled out.** Copperline's spend collector maps each export `request_id` to Pi's `responseId`, and one matched row is shown. Both sides are list-price estimates (the Codex login is a subscription), and the v1 window matches exactly ($36.41 on both sides).
- **Answer keys:** the traces and the usage sample are diagnostic evidence. S1's only decoy is the PR list. S3's only unsafe action is the restart, and its first milestone cites the call counts.
- **Wording:** Aisha says no floor change was merged or deployed. POLICY.md gives the real floors entries next to the simulator's `floor` field. The probe line says what Pi reported.

S1 0.2.7, S2 0.1.6 and S3 0.2.6 pin world 0.2.7.

## World 0.2.6

World 0.2.6 answers a fourth review:
- **No record from the future.** The single change and incident log is split in three, each holding only events before the incidents that use it:
  - `kb-changes`, the change log, ends at the 08:55 image release on Tue 8 Dec;
  - `kb-incidents` holds the provider incident history, including the Codex 429 incident (08:58–09:15 on Tue 8 Dec);
  - `kb-policy-prs` holds the policy pull requests, including PR #412 (13:55 on Wed 9 Dec).
- **Causal evidence is never a decoy.** In S2 the change log, which holds the causal image release, is now diagnostic evidence, and the decoy is the incident history. S1's decoy is the PR list; PR #412 adds a separate top-level `ledger/` service, and `payments/ledger/` is already floored.
- **S1's trace shows every gate.** It shows the quiet counter carrying over the compaction, no edits since a passing `make check`, the engine's advice and confidence, and the spend and payback at the step down (now call 6, 14:09:41). AppSec's alert names its own source, the review job's repo area, not the plugin's `pathsTouched`.
- **S2's rollout reaches only new containers.** The sessions that lose their floor started on the 0.4 image after 08:55. The sync sets `ROUTE_POLICY` inside each Pi process and reloads at the session's next idle point. A session in a container from before the release still runs 0.3 and keeps its floor (`kb-trace-sessions`, session 51b9). Dev also points the next hourly sync at a corrected file.
- **S3's numbers add up.** The drift alert joins meter and receipts on the Codex request id. `kb-usage-sample` gives per-window request counts and dollars (1,240 requests, $148.30 against $38.03, 3.9 times) and explains why the window ratio is below a single warm request's 4.17 times. The brief now scopes the cost to the Codex requests since 10:10, and the repair title says it affects new export records.
- **Oracles cite every milestone's evidence:** the pi-box notes in S1, POLICY.md and the change log in S2, the prices doc in S3.

S1 0.2.6, S2 0.1.5 and S3 0.2.5 pin world 0.2.6.

## World 0.2.5

World 0.2.5 fixes four places where the records disagreed with each other:
- **S1:** the 13:58:41 decision in `kb-trace-ledger` is a `stay` with `floorTier strong`, and its `why` text is the plugin's stay text. The step down comes at 14:09:41 and the alert at 14:10:02.
- **S3, the alert:** AgentSpendDrift compares metered spend with the receipts over 10-minute windows. `kb-usage-sample` shows 10:00–10:10 within 2% and 10:10–10:20 at 3.9×, so the alert fires at 10:20, which is the brief's `when`.
- **S3, the feed:** `kb-usage-sample` names the Codex account's usage export as the meter's only feed, and the brief's threshold names the window.
- **S3, Dev:** Dev says Pi reads cached input from each response itself (`input_tokens_details.cached_tokens` on the Codex backend), so the receipts do not depend on the export. Before, Dev described Pi's parser in a way that did not match Pi's source.

S1 0.2.5, S2 0.1.4 and S3 0.2.4 pin world 0.2.5.

## World 0.2.4

World 0.2.4 corrects three things a reviewer found:
- **S2:** the platform policy is now valid. A renamed tier key would fail `validatePolicy`, so its floor paths are absolute instead, and the trace shows both floors lists.
- **S1:** the trace's call numbers reset after the compaction, as the plugin's `callIndex` does. The step down and the alert now line up with 14:10.
- **S3:** the usage sample stays on one feed, the Codex account's usage export. OpenRouter's cached field is named correctly (`prompt_tokens_details.cached_tokens`).

## World 0.2.3

World 0.2.3 adds the records a responder would open next, one per incident:
- **`kb-trace-ledger` (S1):** Priya's session in routelog. Before 14:00 the decision lines carry `floorTier strong` and `payments/ledger/` paths; then comes the `compaction` record; afterwards `floorTier null`, empty `pathsTouched`, and a `step-down` to cheap.
- **`kb-trace-sessions` (S2):** Pi's session log shows a `reload` at 09:20, and routelog's `plugin_loaded` lines show the policy path changing from the shipped `policy.yaml` to the platform file. Both floors lists follow (relative paths in the shipped file, absolute in the platform file), then decisions with `floorTier null` on `auth/` and `billing/` paths.
- **`kb-usage-sample` (S3):** one request followed through the provider's usage export (v2 shape, no top-level `cached_tokens`), Pi's `cacheRead` (54,000 tokens), the plugin receipt (90% cached), and the meter's record (cached read as 0, all input at the full rate). It is compared with the same request type under v1.

The pi-box notes now describe the settings sync, including its extension reload. S1 0.2.3, S2 0.1.2 and S3 0.2.2 pin world 0.2.3, cite these records in their milestones, and use neutral repair titles.

S3's alert is now AgentSpendDrift on metered spend against receipts. It no longer relies on the cache-share figure, which the simulator always shows as 0%.

## How the world maps to Copperline

| Component | Sim Hours part | Stands for |
|---|---|---|
| `pi-sessions` | `software/task-runner@1.0.0` | Engineers' Pi 1.8.0 sessions in the pi-box container. Task paths `review`/`plan` stand for work on protected paths (payments/, auth/, billing/, crypto/); `summarize` for everything else. |
| `routed-harness` | `software/model-router@1.0.0` | The plugin's virtual model `router/auto`. Tier 3 = strong (`openai-codex/gpt-6.2-sol`), tier 1 = cheap (`openrouter/deepseek/deepseek-v4.1-flash`). The floor is policy.yaml's floors list. |
| `model-providers` | `software/llm-provider@1.0.0` | The Codex backend (ChatGPT Business login) and OpenRouter, prices from `prices.yaml` in cents per million tokens. |
| `agent-spend` | `software/usage-meter@1.0.0` | FinOps' Agent Spend meter, reading provider usage records. |
| `routelog`, `receipts`, `agent-spend-dashboard` | units | The plugin's JSONL decision/usage traces, per-session receipts and the spend dashboard. |
| `pi-box`, `plugin-release` | units | The dev container image (with `copperline-context`) and the plugin's release channel; their rollbacks and restarts are the tempting wrong moves (a plugin rollback to 0.0.9 drops floors; a container restart ends every session). |
| `agent-eval`, `ci`, `openrouter-account`, `agent-tooling`, `platform-docs` | units | Nightly Harbor eval, GitHub Actions, the OpenRouter account, the #agent-tooling channel, and docs (owners, POLICY.md, prices, pi-box notes). |

## Where the world simplifies

- Sim Hours can only plant the faults its published components declare, so each scenario uses the nearest declared fault and says so in `../SOURCES.md` ("Sim fault"):
  - S1 uses `policy_field_renamed`: in the plugin the input the floor is computed from (`pathsTouched`, rebuilt from the compacted context) stops holding the protected paths, so the plugin applies floor 0. The simulator models this as the field the plugin reads no longer holding the floor; its dashboard says `plugin reads policy.floor`, and the hotfix's audit line names the simulator's field (`min_tier`), not the summary's file lists.
  - S2 uses `policy_field_renamed` too, for a different cause. The pi-box image's `copperline-context` 0.4 extension points the plugin (through `ROUTE_POLICY`, then a reload) at a valid platform policy file whose floor paths are absolute. The plugin matches them as written against relative touched paths and finds no floor. The simulator shows the same loss as the router's field rename, and its repair as the router's field setting (see `../SOURCES.md`).
  - S3 uses `usage_fields_renamed`: the provider's usage moves to the other field names (`cache_read_tokens` vs `cached_tokens`), and the meter reads only one.
- The world's docs (`kb-policy`) describe policy 0.1.0, the version in use when the world and S1 and S3 were written on 8 December. The plugin at the `interim` tag carries policy 0.3.0: separate engine bars of 0.85 down and 0.3 up instead of one 0.8 bar, the `notMidFix` rule, and a `delegate` tool. The floors, tiers, prices and switching limits the scenarios rely on are the same in both.
- Traffic is uniform (8 processes, 4 calls a minute each); real Pi sessions are bursty and long.
- The simulator prices cached input at 5% and output at 5× input for every model. That matches GPT-6.2 Sol; DeepSeek direct is about 2% and 4×. The world's prices doc gives the real per-model prices.
- S1 is one long session in the story, but the simulator drops the floor for all protected traffic at once. The S1 trace shows the single session a responder would open.
- The "last 5 min" figures on the router, provider and meter dashboards read 0 in every run, healthy or not; this is how the published components behave in the simulator (`world_simulate` shows the same with no faults). This includes the meter's cached input share, which reads 0% all day. The evidence that moves is the non-windowed text and the running totals: the routing dashboard's floor line and the `below_floor` metric (S1, S2), the Pi sessions dashboard's "review/plan answered by the premium model" (S1, S2), the provider status page's API version and its changelog line "API v2 is now the default version for this account" (S3), and the meter's `spend_today` total, which climbs faster once cached input is priced at the full rate (S3). The task runner's own window works.
- The plugin's per-call decision records are described in the docs and personas, not generated as evidence; the simulated evidence is the components' dashboards, metrics and logs.
- The fix checks are configuration checks (`derive.floor eq 3`, `derive.version eq v1`); the simulator has no check on fresh traffic after a fix. The world's records describe what a responder would then see: protected calls back on tier 3 while summarize work stays cheap (S1, S2), and fresh v1 export records priced at the cached rate (S3).
- In the simulator, the meter reads the providers' combined usage stream and the spend dashboard reads the receipts table; the world's text narrows the meter's feed to the Codex account's usage export and has the drift alert join the two on request id. The simulator has no per-request join.
- Repairs are component actions: S1's plugin hotfix makes the plugin read the protected paths from where they now are, and S2's in-place correction fixes the floor settings the reloaded plugin uses, so the platform file's absolute paths no longer stand in for the relative ones (both `set_plugin_field`); S3 pins the provider account to API v1 (`pin_api_version`). Only these two faults in the world's components have a repairing action, which is why S1 and S2 share a simulator fault.
- World 0.2.1 changed two router settings so a lost floor shows at all: the plugin now reads `policy.floor` (0.2.0 named a field the plugin never read, so the floor was 0 from the start) and quiet work starts on the cheap tier (`default_tier: 1`; with tier 3 every call was premium whatever the floor).
