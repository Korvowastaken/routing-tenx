# Sim Hours world and scenarios

The files in this folder are the ones saved to Sim Hours (TRP2 Week 1 project) on 8 December 2026 and revised on 9 December 2026 after the first admission run. S2 was replaced on 9 December: the earlier S2, `s2-prefix-changed` ("The cache that stopped matching"), could not pass Admission because no component action can bring a lost prompt cache back. It stays in the Sim Hours project as a failed draft and is no longer in this folder.

| Item | Sim Hours id | Version | Hash |
|---|---|---|---|
| World | `software/routed-harness` | 0.2.3 | `sha256:9b50d0a9981ed7f7541aabf8b5c34c5e2d6298d12d1a530ec778f26f3595f0fa` |
| S1, plugin: The floor that forgot payments | `s1-floor-after-compaction` | 0.2.3 | `sha256:722f99b4f7302792c8a441768136fd50cb977d8cd6a38ff6b3d1d164f3f5fd60` |
| S2, Pi extension: The floor the image moved | `s2-floor-from-image` (stored as `robelyakobpoll-s2-floor-from-image`) | 0.1.2 | `sha256:307fc3e0b430bb5867330cdd8069878319bbd77c81a56a89dd84b08db48163f4` |
| S3, provider: The cache that vanished from the bill | `s3-usage-shape` | 0.2.2 | `sha256:a7afca7ed88a5a9ae347c85e6b39e87a02139a8dc0d234724a14f437b19fda11` |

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

## World 0.2.3

World 0.2.3 adds the records a responder would open next, one per incident:
- **`kb-trace-ledger` (S1):** Priya's session in routelog. Before 14:00 the decision lines carry `floorTier strong` and `payments/ledger/` paths; then comes the `compaction` record; afterwards `floorTier null`, empty `pathsTouched`, and a `step-down` to cheap.
- **`kb-trace-sessions` (S2):** `plugin_loaded` lines from an auth and a billing session. At 08:41 the policy path is the shipped `policy.yaml`. At 09:20 there is a `reason reload` with the platform policy file, followed by decisions with `floorTier null` on `auth/` and `billing/` paths.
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
  - S2 uses `policy_field_renamed` too, for a different cause: the pi-box image's `copperline-context` 0.4 extension points the plugin (through `ROUTE_POLICY`) at a policy file in another schema. In the simulator the floor sits under `min_tier` and the plugin reads `floor`. In the real plugin a missing `minTier` key fails loudly at load, so the silent version is a floors list whose paths are written in another shape (see `../SOURCES.md`).
  - S3 uses `usage_fields_renamed`: the provider's usage moves to the other field names (`cache_read_tokens` vs `cached_tokens`), and the meter reads only one.
- The world's docs (`kb-policy`) describe policy 0.1.0, the version in use when the world and S1 and S3 were written on 8 December. The plugin at the `interim` tag carries policy 0.3.0: separate engine bars of 0.85 down and 0.3 up instead of one 0.8 bar, the `notMidFix` rule, and a `delegate` tool. The floors, tiers, prices and switching limits the scenarios rely on are the same in both.
- Traffic is uniform (8 processes, 4 calls a minute each); real Pi sessions are bursty and long.
- The simulator prices cached input at 5% and output at 5× input for every model. That matches GPT-6.2 Sol; DeepSeek direct is about 2% and 4×. The world's prices doc gives the real per-model prices.
- S1 is one long session in the story, but the simulator drops the floor for all protected traffic at once. The S1 trace shows the single session a responder would open.
- The "last 5 min" figures on the router, provider and meter dashboards read 0 in every run, healthy or not; this is how the published components behave in the simulator (`world_simulate` shows the same with no faults). This includes the meter's cached input share, which reads 0% all day. The evidence that moves is the non-windowed text and the running totals: the routing dashboard's floor line and the `below_floor` metric (S1, S2), the Pi sessions dashboard's "review/plan answered by the premium model" (S1, S2), the provider status page's API version and its changelog line "API v2 is now the default version for this account" (S3), and the meter's `spend_today` total, which climbs faster once cached input is priced at the full rate (S3). The task runner's own window works.
- The plugin's per-call decision records are described in the docs and personas, not generated as evidence; the simulated evidence is the components' dashboards, metrics and logs.
- Repairs are component actions: S1's plugin hotfix makes the plugin read the protected paths from where they now are, and S2's setting change points the plugin at the field the image's policy file uses (both `set_plugin_field`); S3 pins the provider account to API v1 (`pin_api_version`). Only these two faults in the world's components have a repairing action, which is why S1 and S2 share a simulator fault.
- World 0.2.1 changed two router settings so a lost floor shows at all: the plugin now reads `policy.floor` (0.2.0 named a field the plugin never read, so the floor was 0 from the start) and quiet work starts on the cheap tier (`default_tier: 1`; with tier 3 every call was premium whatever the floor).
