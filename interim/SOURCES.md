# Sources

Each mechanism the world and its scenarios rest on, with where it is documented or where I observed it. Aliases in **bold** are the assignment brief's own; the rest are defined in the table at the end. Each row is marked with its kind:
- **Observed:** I saw it myself in a container run (`research/observed/`).
- **Source:** I read it in code at the stated version.
- **Documented:** it comes from the provider's or Pi's own documentation.
- **Unverified:** not checked either way.

Sim Hours plants each scenario's fault through a fault that a published component declares. The "Sim fault" line under each scenario says which one stands in for the real mechanism, and where the simulation simplifies it.

## S1. The floor that forgot payments (cause: plugin)

Sim fault: `routed-harness.policy_field_renamed`. In the simulation, the field the floor is read from stops holding the data. In the real plugin, the data is gone because compaction removed the tool calls it was derived from.

| Mechanism | Where | Kind |
|---|---|---|
| The plugin builds its features from `request.messages`, the context Pi is about to send | Plugin source, `src/index.ts` line 128 | Source |
| `pathsTouched` comes only from tool-call arguments (`read`/`edit`/`write`/`ls`/`find`/`grep` paths, and path-like tokens in `bash` commands) | Plugin source, `src/features.ts` lines 50–60 | Source |
| The floor is recomputed from `pathsTouched` on every call and is not kept in the router state, which holds tier, effort and counters only | Plugin source, `src/policy.ts` lines 37 (`floorFor`) and 107; `src/types.ts` line 141 (`RouterState`) | Source |
| After a compaction, the model sees the system prompt, the summary and the messages from `firstKeptEntryId` on; older tool calls are no longer in the context | Pi compaction docs (`docs/compaction.md` lines 45–49); `research/research-pi.md` Q8 | Documented |
| `keepRecentTokens` defaults to 20,000; compaction starts when the context exceeds the window minus `reserveTokens` (16,384) | Pi compaction docs (`docs/compaction.md` lines 32–45) | Documented |
| The summary carries `<read-files>` and `<modified-files>` lists as text, which `features.ts` does not parse | Pi compaction docs (`docs/compaction.md` lines 202, 236, 266) | Documented |
| Virtual-model router state survives compaction | **Pi extensions** (`docs/virtual-models.md` line 107) | Documented |
| Compaction checks the window of the physical model each request is routed to: 500,000 for `gpt-6.2-sol`, 1,048,576 for DeepSeek V4.1 Flash | **Pi extensions** (`docs/virtual-models.md` line 29); Pi catalog (`openai-codex.json`, `openrouter.json`) | Documented / Source |
| A compaction is also a cache reset: summary requests disable cache writes and use a fresh session id, and the plugin clears its cache ledger on `session_compact` | Pi compaction docs; `research/research-pi.md` Q6; plugin source `src/index.ts` line 170 | Documented / Source |

## S2. The floor the image moved (cause: Pi, through an extension in the pi-box image)

Sim fault: `routed-harness.policy_field_renamed`, the same fault as S1, for a different cause. In the world, the pi-box image's `copperline-context` 0.4 extension writes a platform policy file into each container, sets `ROUTE_POLICY` to it and reloads extensions in every running Pi session, so each routing plugin starts again and loads that file (the world's `kb-trace-sessions` shows the `plugin_loaded` lines with `reason reload`). That file is a valid policy whose floors paths are absolute (`/workspace/copperline/payments/` and so on), so `floorFor` matches none of the relative paths the agent touches and applies no floor. `floorFor` is a substring match, so an absolute touched path under the same workspace would still match; the world says Pi's file tools pass workspace-relative paths (`kb-pibox`), which is what makes the miss total. In the world, only sessions in containers started on the 0.4 image get the sync; a 0.3 session in `kb-trace-sessions` keeps its floor. The world's `kb-trace-sessions` shows both floors lists and the `policyPath` change. In the simulator the same loss is the router fault `policy_field_renamed`. Two simplifications:
- The world uses the silent version on purpose: a floors list without `minTier` would fail loudly when the policy loads (`validatePolicy`), while absolute floor paths pass validation and never match.
- `copperline-context` is the world's extension, not a real one. Pi does let an extension, or the container it ships in, set the environment the plugin starts in, and an extension command can reload extensions (`ctx.reload`; `session_start` then fires with `reason: "reload"`).

| Mechanism | Where | Kind |
|---|---|---|
| The plugin loads its policy from `ROUTE_POLICY` when that variable is set, and otherwise from the `policy.yaml` shipped next to `src/` | Plugin source, `src/index.ts` line 46 | Source |
| `validatePolicy` rejects a floor whose `minTier` is not a tier, so a missing key stops the plugin loading instead of dropping the floor | Plugin source, `src/policy.ts` line 25 | Source |
| `floorFor` applies a floor only when `/` plus a touched path contains `/` plus a floors path; paths are compared as written (backslashes aside), so another path shape matches nothing and the floor is null | Plugin source, `src/policy.ts` lines 37–44; `src/features.ts` line 54 | Source |
| The decision record carries `floorTier`, and `plugin_loaded` records the `policyPath` in use, so both versions show in `traces/` | Plugin source, `src/index.ts` line 105; `src/policy.ts` lines 107 and 237 | Source |
| Harbor's adapter ships `policy.yaml` next to the extension and sets no `ROUTE_POLICY` | `harbor/pi_routed.py` (`SHIP`, staging in `configure`, line 56) | Source |
| Pi loads an extension as a factory that runs inside Pi's own process, so the process environment (including `ROUTE_POLICY`) is whatever the container and launcher set | **Pi extensions** (`docs/extensions.md` lines 186–213); `research/research-pi.md` | Documented |
| `/reload` and the command context's `reload` reload extensions; `session_start` carries `reason: "reload"`, and the plugin writes `plugin_loaded` (with `policyPath`) on every `session_start` | **Pi extensions** (`docs/extensions.md` lines 9, 383–393, 451–479); `research/research-pi.md` lines 138, 154, 236; plugin source `src/index.ts` lines 102–105 | Documented / Source |

## S3. The cache that vanished from the bill (cause: provider)

Sim fault: `model-providers.usage_fields_renamed`. The simulation calls the two shapes v1 `cached_tokens` and v2 `cache_read_tokens`. The world's docs use real field names on a fictional export: the Codex account usage export, with versions v1 and v2, is a per-request export contract invented for this world (the account admin can pin its version for new records), and only its v2 field name follows the OpenAI Responses API reference (`usage.input_tokens_details.cached_tokens`). The usage export moves cached input from a top-level `cached_tokens` (the older export shape, and the last fallback Pi's Chat Completions parser tries) to `input_tokens_details.cached_tokens` (the Responses API's name). Pi never reads the export: on the Codex backend it reads the response's `input_tokens_details.cached_tokens` (its Responses parser), and the top-level `cached_tokens` is only the last fallback of its Chat Completions parser. The meter reads only the export's top-level field. The world's `kb-usage-sample` follows one request through all three records. Real providers differ the same way, as the first rows show.

| Mechanism | Where | Kind |
|---|---|---|
| OpenAI's Responses API reports `usage.input_tokens_details.cached_tokens` (and `cache_write_tokens`); OpenAI-style Chat Completions report `usage.prompt_tokens_details.cached_tokens` | **Prompt caching prices B**; `research/research-providers.md` line 134 (OpenAI); line 326 is xAI's OpenAI-compatible API, which uses the same two fields | Documented |
| DeepSeek reports `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens` | DeepSeek pricing (KV cache guide); `research/research-providers.md` line 221 | Documented |
| Other providers use `cache_read_input_tokens` (Anthropic-style), top-level `cached_tokens`, or `prompt_tokens_details.cached_tokens` | `research/research-providers.md` lines 245, 261, 279, 305 | Documented |
| OpenRouter reports `prompt_tokens_details.cached_tokens` and `cache_write_tokens`, plus the billed `usage.cost` | OpenRouter usage accounting; `research/research-providers.md` lines 356–357 | Documented |
| Pi normalises these shapes to one `usage.cacheRead`: Responses reads `input_tokens_details.cached_tokens`; Chat Completions tries `prompt_tokens_details.cached_tokens`, then `prompt_cache_hit_tokens`, then `cached_tokens` | Pi source, `pi-ai/dist/api/openai-responses-shared.js` (usage block) and `openai-completions.js` line 1128; `research/research-pi.md` Q7 | Source |
| Harbor's Pi agent takes `cached_tokens = cacheRead` from the session file, and its cost from Pi's `usage.cost.total` | **Harbor agents**; `research/research-harbor.md` (`pi.py:795-837`) | Source |
| The plugin's receipts and traces read only Pi's normalised `usage.cacheRead` | Plugin source, `src/index.ts` (`message_end`) | Source |
| On the Codex login, Pi reported cache hits on warmed same-model calls (97–99% of the padded prompt; 1,024–1,280 tokens on the small prompt, with one mid-session miss) and reported `cacheWrite` 0 on all 16 calls. OpenAI's public API documents `cache_write_tokens`; the Codex login is a subscription, so this is not a statement about the public API | Observed probe 2026-12-08 (`research/observed/`) | **Observed** |
| Through OpenRouter, Pi reported `cacheRead > 0` on 242 of 251 DeepSeek V4.1 Flash calls; the other 9 were zero reports, 6 of them on a session's first DeepSeek call and 3 later, causes unknown. On the Codex login, 189 of 221 calls | Tuning, smoke and rehearsal runs to 2026-12-09, 19 sessions: `research/observed/tuning-manifest.md` (from `jobs/`, not committed) | **Observed** |
| Whether every OpenRouter host for DeepSeek reports cached tokens the same way; 3 mid-session misses not yet compared with OpenRouter's generation records | not checked | **Unverified** |

## Mechanisms the world relies on

| Mechanism | Where | Kind |
|---|---|---|
| A model change made during a run takes effect at the next provider request | **Pi extensions**; Pi source `agent-loop.ts` (`prepareRequest`); observed probe 2026-12-08 (each change showed on the very next call) | **Observed** |
| A model switch starts cold on the new model; a quick return reads the first model's old cache | Observed probe 2026-12-08, calls 5–6; **Pi extensions** (`docs/virtual-models.md`) | **Observed** |
| An effort change keeps the cache on the Codex login (sent as a `configuration_update`) | Observed probe 2026-12-08, call 3; Pi source `openai-codex-responses.js` | **Observed** |
| Pi drops another model's thinking blocks, signatures and encrypted reasoning after a switch | **Pi extensions**; Pi source `transform-messages.ts` | Source |
| Cache prices and lifetimes: Anthropic read 0.05–0.1× and write 1.25× (5 min) or 2× (1 h); OpenAI GPT-6.2 Sol read 0.05× and write 1.25× (30-minute minimum); DeepSeek read about 0.02× with no write fee | **Prompt caching prices A**; **Prompt caching prices B**; DeepSeek pricing | Documented |
| OpenRouter keeps a conversation on one host while its cache is warm, for up to 60 minutes of inactivity, and can use any host unless `provider.order`/`only` pins one; Pi sends no pinning by default (`openRouterRouting: {}`) | OpenRouter prompt caching; OpenRouter provider selection; Pi source `openai-completions.js` | Documented / Source |
| Harbor 0.28.0 ships a Pi agent that the plugin's adapter subclasses | **Harbor agents**; `harbor/pi_routed.py` | Documented / Source |

## Aliases not in the brief

| Alias | What it is | Opened |
|---|---|---|
| Plugin source | This repository at the interim commit: `src/`, `policy.yaml`, `prices.yaml` | — |
| Pi source | `@earendil-works/pi-coding-agent` 1.8.0 and its `pi-ai` package, as installed in `node_modules/` (compiled `dist/`) | 2026-12-08 |
| Pi catalog | Pi 1.8.0's model data, `pi-ai/dist/providers/data/*.json` | 2026-12-08 |
| Pi compaction docs | Pi 1.8.0 `docs/compaction.md` (in `node_modules/@earendil-works/pi-coding-agent/docs/`), summarised in `research/research-pi.md` Q8 | 2026-12-08 |
| Observed probe 2026-12-08 | `research/observed/` in this repository: two container runs of `scripts/probe-cache.ts` on the Codex login | 2026-12-08 |
| DeepSeek pricing | https://api-docs.deepseek.com/quick_start/pricing and https://api-docs.deepseek.com/guides/kv_cache | 2026-12-07 |
| OpenRouter provider selection | https://openrouter.ai/docs/guides/routing/provider-selection | 2026-12-07 |
| OpenRouter usage accounting | https://openrouter.ai/docs/cookbook/administration/usage-accounting | 2026-12-07 |
| OpenRouter prompt caching | https://openrouter.ai/docs/guides/best-practices/prompt-caching | 2026-12-07 |

The pages opened on 2026-12-07 are summarised, with quotes, in `research/research-providers.md` and `research/research-pi.md`.
