# Sources

Each mechanism the world and its scenarios rest on, with where it is documented or where I observed it. Aliases in **bold** are the assignment brief's own; the rest are defined in the table at the end. "Observed" means I saw it myself in a container run (`research/observed/`). "Source" means I read it in code at the stated version. Anything not checked either way is marked **unverified**.

## Mechanisms by scenario

### S1. The ceiling that drops a struggling task (cause: plugin)

| Mechanism | Where | Kind |
|---|---|---|
| The cost ceiling is applied after every other rule, moves the task to the cheapest tier the floors allow, skips the payback, quiet-call, spacing and max-switch rules, and is re-applied on every later call | Plugin source, `src/policy.ts` (`decide`, "Hard limits apply last") at the interim commit | Source |
| Spend is counted at list price from each call's reported usage, in `message_end` | Plugin source, `src/index.ts` | Source |
| `gpt-6.2-sol` list prices: $2.00 input, $0.10 cache read, $2.50 cache write (30 min), $10.00 output | **Prompt caching prices B**; OpenAI pricing; Pi catalog `openai-codex.json` | Documented |
| Decoy: a round trip strong → cheap → strong within the cache lifetime still reads the strong model's old prefix | Observed probe 2026-12-08, calls 5–6 (11,264 tokens read on return); Pi source `transform-messages.ts` keeps same-model messages unchanged | **Observed** |
| A model switch starts cold on the new model | Observed probe 2026-12-08, call 5; **Pi extensions** (`docs/virtual-models.md`: "Switching models between turns is allowed but loses the prompt cache") | **Observed** |

### S2. The step-up that did not step up (cause: Pi and the Codex backend)

| Mechanism | Where | Kind |
|---|---|---|
| Pi 1.8.0's Codex provider sends a mid-session effort change as a `configuration_update` item and pins the first effort as the request-level effort (`effortBaseline: "initial"`) | Pi source, `pi-ai/dist/api/openai-codex-responses.js` and `openai-responses-shared.js` (`pushConfigurationUpdate`); Pi catalog marks `gpt-6.2-sol` `supportsMidConvoEffort: true` | Source |
| On the Codex backend, "medium + a high update can reason less than request-level high" | Pi source comment in `openai-codex-responses.js` (`buildRequestBody`), citing Pi issue #12361 | Source; the reasoning shortfall itself is **unverified** by me |
| `configuration_update` keeps the prompt cache; changing top-level `reasoning.effort` does not | **Prompt caching prices B** (OpenAI prompt caching guide, prefix-affecting settings) | Documented |
| Decoy: the effort change busted the cache | Ruled out by observation: probe 2026-12-08, call 3 read 11,008 of 11,326 prompt tokens from cache after medium → high | **Observed** |
| Routers prefer an effort change over a model switch because it keeps the cache | **Auto routers** | Documented |
| On the top tier the plugin's only escalation is an effort raise (`effort-only`, `step-up-effort`), and the `jev` engine always returns effort `medium` | Plugin source, `src/policy.ts`, `src/engines/jev.ts`, `src/engines/rules.ts` | Source |

### S3. Three price sheets for one cheap model (cause: provider and gateway)

| Mechanism | Where | Kind |
|---|---|---|
| DeepSeek's own prices for V4.1 Flash: $0.15 / $0.30 cache miss, $0.003 / $0.006 cache hit, $0.60 / $1.20 output (off-peak / peak); no cache-write fee; peak is 01:00–04:00 and 06:00–10:00 UTC on weekdays | DeepSeek pricing | Documented |
| Pi's catalog prices `openrouter/deepseek/deepseek-v4.1-flash` at $0.051 input, $0.018 cache read, $0.48 output | Pi catalog `pi-ai/dist/providers/data/openrouter.json` (1.8.0) | Source |
| OpenRouter can serve a model from any of its hosts unless `provider.order` / `only` pins one, and lists different prices per host | OpenRouter provider selection; OpenRouter `/models/{id}/endpoints` | Documented |
| OpenRouter reports the billed cost in `usage.cost`; Pi passes it through as `totalFromProvider` | OpenRouter usage accounting; Pi source `models.ts` (`calculateCost`) | Documented / Source |
| How DeepSeek peak pricing passes through OpenRouter | not documented anywhere I found | **Unverified** |
| Pi's catalog hides `medium` effort for this model (`thinkingLevelMap.medium: null`), so Pi clamps a `medium` request up to `high` | Pi catalog `openrouter.json`; **Pi extensions** / Pi source `models.ts` (`clampThinkingLevel`: "moves up to the next supported level first") | Source |
| The Codex login reports no cache-write tokens; uncached prompt tokens come back as `input`, which the plugin's estimator prices at the write rate | Observed probe 2026-12-08 (cacheWrite 0 on all 16 calls); plugin source `src/cost.ts` (`estimateCall`) | **Observed** |
| `prices.yaml` uses DeepSeek's direct peak prices for the cheap tier | Plugin source, `prices.yaml` (checked 2026-12-07) | Source |

### S4. The ticket that picked its own model (cause: the plugin's engine)

| Mechanism | Where | Kind |
|---|---|---|
| One injected sentence moved Jev's choice on 73.5% of tickets in an independent test | **Jev injection report 2026** (the underlying evaluation, jev-evaluation run `full-20260919`, was read only through the report) | Documented, secondhand |
| The `jev` engine sends Jev the first 2,000 characters of the task text on every call | Plugin source, `src/engines/jev.ts` | Source |
| On the first call `decide()` takes trusted advice (confidence ≥ 0.8) directly (`start-engine`), and floors apply only once a protected path has been touched | Plugin source, `src/policy.ts` (`decide`, `floorFor`) | Source |
| Jev is reached as an OpenRouter classifier (`typesafe/jev-1.14`) | Observed container smoke check, 2026-12-08 (`scripts/smoke-jev.ts`) | **Observed** |

## Mechanisms the world relies on

| Mechanism | Where | Kind |
|---|---|---|
| A model change made during a run takes effect at the next provider request | **Pi extensions**; Pi source `agent-loop.ts` (`prepareRequest`); observed probe 2026-12-08 (each change showed on the very next call) | **Observed** |
| Pi drops another model's thinking blocks, signatures and encrypted reasoning after a switch | **Pi extensions**; Pi source `transform-messages.ts` | Source |
| Compaction rewrites the history the model sees, and summary calls disable cache writes and use a fresh session id, so the next call starts cold | Pi compaction docs (`docs/compaction.md`); Pi source `compaction.ts` | Documented / Source |
| Anthropic cache read 0.1× (most models) or 0.05× (Opus/Sonnet 5.5) of input, write 1.25× (5 min) or 2× (1 h) | **Prompt caching prices A** | Documented |
| OpenAI GPT-5.6+ cache write 1.25× for a 30-minute minimum lifetime, read 0.05× on GPT-6.2 Sol; the cache "may" be kept longer; keys "do not ... guarantee a cache hit" | **Prompt caching prices B** | Documented |
| Cache hits are best effort: in the probe, call 2 missed in both runs, and one same-model call missed with no change | Observed probe 2026-12-08 | **Observed** |
| OpenRouter sticky routing keeps a conversation on one host while its cache is warm, for up to 60 minutes of inactivity | OpenRouter prompt caching | Documented |
| Harbor 0.28.0 ships a Pi agent that the plugin's adapter subclasses | **Harbor agents**; `harbor/pi_routed.py` | Documented / Source |

## Aliases not in the brief

| Alias | What it is | Opened |
|---|---|---|
| Plugin source | This repository at the interim commit: `src/`, `policy.yaml`, `prices.yaml` | — |
| Pi source | `@earendil-works/pi-coding-agent` 1.8.0 and its `pi-ai` package, as installed in `node_modules/` (compiled `dist/`) | 2026-12-08 |
| Pi catalog | Pi 1.8.0's model data, `pi-ai/dist/providers/data/*.json` | 2026-12-08 |
| Pi compaction docs | Pi 1.8.0 `docs/compaction.md`, summarised in `research/research-pi.md` Q8 | 2026-12-07 |
| Observed probe 2026-12-08 | `research/observed/` in this repository: two container runs of `scripts/probe-cache.ts` on the Codex login | 2026-12-08 |
| DeepSeek pricing | https://api-docs.deepseek.com/quick_start/pricing and https://api-docs.deepseek.com/guides/kv_cache | 2026-12-07 |
| OpenRouter provider selection | https://openrouter.ai/docs/guides/routing/provider-selection | 2026-12-07 |
| OpenRouter usage accounting | https://openrouter.ai/docs/cookbook/administration/usage-accounting | 2026-12-07 |
| OpenRouter prompt caching | https://openrouter.ai/docs/guides/best-practices/prompt-caching | 2026-12-07 |
| OpenAI pricing | https://developers.openai.com/api/docs/pricing | 2026-12-07 |

The pages opened on 2026-12-07 are summarised, with quotes, in `research/research-providers.md` and `research/research-pi.md`.
