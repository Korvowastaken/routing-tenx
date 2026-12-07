# LLM prices and prompt caching for a cache-aware Pi router

Research date: 2026-12-07. Prices are USD per 1M tokens on the standard tier (not batch, flex, priority or fast) from first-party price pages unless marked otherwise. Every page was fetched on 2026-12-07. "No date shown" means the page shows no publication or update date. Figures taken from blogs, third-party listings or vendor marketing are labelled as such.

## 0. Bottom line

- The assignment's worked example (cache read 0.05x base input, cache write 1.25x) matches two model groups today: Anthropic Opus 5.5 and Sonnet 5.5 with the 5-minute TTL, and OpenAI GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol and GPT-6.1 Terra with the 30-minute TTL. Most other models differ (section 16).
- Caches belong to one model at every provider. A switch is a cold start on the target model, unless it returns to a model whose earlier cache is still alive. Then only the tokens added since it last ran are new.
- A downgrade switch is cheap even when cold. The costly event is an upgrade into a model with a write premium at a long prefix. Example at 60K tokens: about $0.15 of cache writes to move onto Sonnet 5.5, against about $0.0004 of input to stay on DeepSeek V4.1 Flash.
- Best cache economics: DeepSeek. Reads cost 0.02x (Flash) or 0.033x (Pro), there is no write fee, entries usually last hours to days, and prices halve off-peak. Among frontier models, Gemini 4 is best (0.05x reads, no write fee), but changing `thinking_level` invalidates 100% of the prefix.
- Jev can be used today without a waitlist through OpenRouter (`typesafe/jev-1.14`) or Vercel AI Gateway (`typesafe-ai/jev`). It costs $0.042 per 1M input tokens, and output is free.
- Recommended pools (section 15):
  - A: Claude Sonnet 5.5 + DeepSeek V4.1 Flash.
  - B: GPT-6.2 Sol + Claude Haiku 5.5.
  - C: GPT-6.1 Terra + DeepSeek V4.1 Flash.
- Estimated spend for 20–40 tasks × 3 configurations: about $29–63 for A or B, and about $16–31 for C, under the stated session shape. Real SWE-rebench sessions are often 2–4x larger, so budget roughly 3x.

## 1. Master price table

The 5m/30m write rate is the default short-TTL write; the long-TTL write is in brackets. "none" means there is no separate write fee: uncached tokens are billed at the input rate. Read multiplier = cache read ÷ base input.

| Provider | Model | Input | Cache write | Cache read (x) | Output | Context |
|---|---|---|---|---|---|---|
| Anthropic | Opus 5.5 (given) | 4.00 | 5.00 (1h: 8.00) | 0.20 (0.05x) | 20.00 | not checked |
| Anthropic | Sonnet 5.5 (given) | 2.00 | 2.50 (1h: 4.00) | 0.10 (0.05x) | 10.00 | not checked |
| Anthropic | Haiku 5.5, ≤100K-token prompts | 0.10 | 0.125 (1h: 0.20) | 0.01 (0.1x) | 0.50 | not checked |
| Anthropic | Haiku 5.5, >100K-token prompts | 0.50 | 0.625 (1h: 1.00) | 0.05 (0.1x) | 2.50 | not checked |
| Anthropic | Fable 5.2 | 8.00 | 10.00 (1h: 16.00) | 0.20 (0.025x) | 40.00 | not checked |
| OpenAI | gpt-6.2-astra | 8.00 | 10.00 (12h: 20.00) | 0.40 (0.05x) | 40.00 | 1.05M (922K in) |
| OpenAI | gpt-6.2-sol | 2.00 | 2.50 (12h: 5.00) | 0.10 (0.05x) | 10.00 | 1.05M |
| OpenAI | gpt-6.1-sol | 2.00 | 2.50 (12h: 5.00) | 0.10 (0.05x) | 10.00 | 1.05M |
| OpenAI | gpt-6.1-terra | 1.00 | 1.25 (12h: 2.50) | 0.05 (0.05x) | 5.00 | 1.05M |
| OpenAI | gpt-6-luna | 0.10 | 0.125 (12h: 0.25) | 0.01 (0.1x) | 0.50 | 1.05M |
| OpenAI | gpt-6-astra | 10.00 | 12.50 (12h: 25.00) | 1.00 (0.1x) | 50.00 | 1.05M |
| OpenAI | gpt-6-sol | 2.00 | 2.50 (12h: 5.00) | 0.20 (0.1x) | 10.00 | 1.05M |
| OpenAI | gpt-5.6-sol / terra / luna | 5.00 / 2.00 / 0.20 | 1.25x (12h: 2.5x) | 0.1x | 30.00 / 12.00 / 1.20 | – |
| OpenAI | gpt-5.4-mini | 0.75 | none | 0.075 (0.1x) | 4.50 | – |
| OpenAI | gpt-5.3-codex | 1.75 | none | 0.175 (0.1x) | 14.00 | – |
| OpenAI | gpt-5-mini / gpt-5-nano (deprecated) | 0.25 / 0.05 | none | 0.1x | 2.00 / 0.40 | – |
| Google | Gemini 4 Carbon | 4.00 | none | 0.20 (0.05x) | 20.00 | – |
| Google | Gemini 4 Neon | 3.00 | none | 0.15 (0.05x) | 15.00 | 1M |
| Google | Gemini 4 Hydrogen | 1.50 | none | 0.075 (0.05x) | 7.50 | 1M |
| Google | Gemini 3.8 Flash / 3.6 Flash, to 2026-12-31 | 0.75 | none (explicit storage 0.50/MTok/h) | 0.075 (0.1x) | 3.75 | – |
| Google | Gemini 3.8 Flash / 3.6 Flash, from 2027-01-01 | 1.50 | none (explicit storage 1.00/MTok/h) | 0.15 (0.1x) | 7.50 | – |
| Google | Gemini 3.1 Pro Preview ≤200K (>200K) | 2.00 (4.00) | none (storage 4.50/MTok/h) | 0.20 (0.40) | 12.00 (18.00) | – |
| Google | Gemini 3.5 / 3.1 Flash-Lite | 0.30 / 0.25 | none (storage 1.00/MTok/h) | 0.03 / 0.025 (0.1x) | 2.50 / 1.50 | – |
| DeepSeek | deepseek-flash (V4.1-Flash-1017), off-peak / peak | 0.15 / 0.30 | none | 0.003 / 0.006 (0.02x) | 0.60 / 1.20 | 1M (384K out) |
| DeepSeek | deepseek-v4-pro (V4-Pro-0813), off-peak / peak | 0.66 / 1.32 | none | 0.022 / 0.044 (0.033x) | 1.98 / 3.96 | 1M (384K out) |
| Moonshot | kimi-k3.1-pro | 2.00 | 2.00 (1h: 4.00) | 0.20 (0.1x) | 10.00 (output via OpenRouter, see 6) | 1,048,576 |
| Z.ai | GLM-5.4 | 1.40 | none (storage "Limited-time Free") | 0.26 (0.19x) | 4.40 | 1M (128K out) |
| Z.ai | GLM-5.3-Flash / FlashX | 0.15 / 0.37 | none | 0.03 / 0.075 (0.2x) | 0.50 / 1.25 | – |
| MiniMax | MiniMax-M4 | 0.80 | none | 0.05 (0.0625x) | 3.10 | 1M (OpenRouter) |
| MiniMax | MiniMax-M3.1-Flash | 0.15 | none | 0.015 (0.1x) | 0.60 | 1M (OpenRouter) |
| Alibaba | qwen4-max (Singapore) | 1.50 | explicit 1.875 (1.25x); implicit 1x | explicit 0.15 (0.1x); implicit ~0.30 (~0.2x) | 4.50 | 1M (OpenRouter) |
| Alibaba | qwen3.8-max / qwen3.8-flash / qwen4-35b-a3b | 2.00 / 0.15 / 0.06 | as above | as above | 6.00 / 0.47 / 0.36 | – |
| xAI | grok-4.7, <200K (≥200K) | 2.00 (4.00) | none | 0.50 (0.25x) (1.00) | 6.00 (12.00) | 500K |
| xAI | grok-4.3 / grok-4.20 | 1.25 | none | 0.20 (0.16x) | 2.50 | – |

Long-context price jumps the router must price:
- Haiku 5.5 above 100K input tokens: the whole request is billed at the higher tier. The threshold counts cache reads and writes.
- OpenAI above 272K: input and cache rates double, and output is 1.5x. Example: gpt-6.2-sol long context is $4 / $15 / $0.20 / $5 / $10.
- Grok 4.7 at or above 200K: 2x for the whole request.
- Gemini 3.1 Pro above 200K, and Qwen3.7-plus above 256K.

Tokenizer note from Anthropic's pricing page: "Claude 4.7 and later models and Claude Mythos Preview use a newer tokenizer ... This tokenizer produces approximately 30% more tokens for the same text." Token counts are therefore not portable across models. The router should estimate P per model, not reuse one count.

## 2. Anthropic (confirmation only)

Source: https://platform.claude.com/docs/en/about-claude/pricing (no date shown).

Haiku 5.5:

| Prompt size | Base input | 5m write | 1h write | Cache hit | Output |
|---|---|---|---|---|---|
| ≤100K tokens | $0.10 | $0.125 | $0.20 | $0.01 | $0.50 |
| >100K tokens | $0.50 | $0.625 | $1.00 | $0.05 | $2.50 |

- The 100K threshold counts all input tokens, including cache reads and writes. Each request is priced on its own.
- Example: a 120K-token request with 90% hits and 1.5K output costs about $0.0167, against about $0.0033 if it were priced at the ≤100K tier. That is a 5x cliff.

Cache-hit multipliers (page footnotes):
- Fable/Mythos 5.2 and 5.1: 0.025x.
- Opus 5.5 and Sonnet 5.5: 0.05x.
- "All other models use the standard 0.1x multiplier", including Haiku 5.5.

Other notes:
- Write rates are 1.25x (5m) and 2x (1h). Batch is 50% off. There is no free tier, and the minimum credit purchase is $5.
- Minimum cacheable prompt is 512 tokens for Opus, Sonnet and Haiku 5.5. This is OpenRouter's doc citing Anthropic; it was not checked on Anthropic's own page.
- Usage fields `cache_creation_input_tokens` and `cache_read_input_tokens` are standard Anthropic API fields and were not re-fetched for this note.

## 3. OpenAI

Sources (no page dates shown):
- https://developers.openai.com/api/docs/pricing. Fetch the `.md` variant: the HTML summary omitted the GPT-6 rows. platform.openai.com/docs/pricing 301-redirects here.
- https://developers.openai.com/api/docs/guides/prompt-caching
- https://developers.openai.com/api/docs/guides/reasoning
- https://developers.openai.com/api/docs/models

Dated items on the pricing page:
- Fast mode replaced "Priority" on Jul 30, 2026.
- Ultrafast for 6.2 Astra and Sol costs 3x Standard through Feb 28, 2027, and 6x from Mar 1, 2027.
- Regional processing adds 10% for models released on or after Mar 5, 2026. Private Inference adds 40%.
- Batch and Flex are 50% off (the Flex beta is winding down). Fast is 2x.

### Current models

The models guide says: "use GPT-6.2 Astra, our flagship model for complex reasoning and coding. Choose GPT-6.2 Sol to balance intelligence and cost, or GPT-6 Luna for cost-sensitive, high-volume workloads."

- There is no GPT-6 mini, nano or codex variant. The only codex model on the pricing page is gpt-5.3-codex ($1.75 / $0.175 / $14).
- The mini/nano models are gpt-5.4-mini ($0.75 / $0.075 / $4.50), gpt-5.4-nano ($0.20 / $0.02 / $1.25), and the deprecated gpt-5-mini ($0.25 / $0.025 / $2) and gpt-5-nano ($0.05 / $0.005 / $0.40).
- GPT-6.x models: 1,050,000 context, 922,000 max input, 128,000 max output.
- GPT-6.2 Astra and Sol reject effort `none`.
- GPT-6 Luna supports effort none, low, medium (the default), high, xhigh and max. Its model page says: "Chat Completions supports function calling only with `reasoning_effort` set to `none`." In an agent harness, use the Responses API for Luna with reasoning.
- GPT-6.2 Sol rate limits:

  | Tier | RPM | TPM |
  |---|---|---|
  | Build | 5,000 | 1M |
  | Launch | 10,000 | 4M |
  | Grow | 15,000 | 40M |

  "Cached input tokens still count toward tokens-per-minute limits." At a 60K prefix, the Build tier allows only about 16 calls a minute.

### Caching on GPT-5.6 and later

- Activation: "Prompt caching is enabled by default for supported OpenAI models." There are implicit and explicit modes. Explicit mode uses `prompt_cache_breakpoint`. Each request can create up to 4 cache writes.
- Minimum prefix: "1,024 tokens for GPT-5.6 and later and varies by request settings for earlier models."
- Prices: "For GPT-5.6 and later, cache writes cost 1.25× the standard, uncached input-token rate for the default 30-minute lifetime... 12-hour minimum lifetime at a write rate of 2.5×... reads cost 0.1× ... on most of these models and 0.05× on GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol, and GPT-6.1 Terra." Also: "Cache-write pricing is not an additive fee." The 1.25x is the total rate.
- Lifetime is set with `prompt_cache_options.ttl` ("30m" or "12h"). These are minimums: "OpenAI may retain entries longer than the requested minimum." A read refreshes 30-minute coverage.
- `prewarm` is billed at the write rate.
- On GPT-6.2+, top-level `instructions` are billed uncached. Keep stable text in the input prefix.
- `prompt_cache_key` is optional on 5.6+ and is used only for separate cache accounting.
- Usage fields:
  - `usage.input_tokens_details.cached_tokens` "counts billed reads and excludes tokens charged as writes".
  - `cache_write_tokens`, with `cache_write_tokens_details.ttl_30m_tokens` and `ttl_12h_tokens`.

### Caching on earlier models (pre-5.6)

- Caching is automatic and there is no write charge.
- `prompt_cache_retention` is `in_memory` ("around 5 to 10 minutes of inactivity, up to one hour") or `24h`. Organisations without ZDR default to 24h. GPT-5.5 supports only `24h`.
- `prompt_cache_key`: "aim for about 15 requests per minute... Keys influence routing; they do not pin requests to a machine or guarantee a cache hit."

### Does changing `reasoning.effort` keep the cache?

Not if you change the top-level setting.
- "Cache reuse requires the entire rendered prefix to match."
- The settings table lists the following as prefix-affecting: model, tools, `parallel_tool_calls`, `text.format`, `reasoning.effort`, `text.verbosity` and `context_management`.
- On `reasoning.effort`: "Can change model-side reasoning instructions. On supported models, use a configuration update to change effort while preserving the earlier prefix."
- Also: "Keep the top-level `reasoning.effort` at its original value as changing that setting can rewrite instructions in the hidden system instructions."
- The cache-preserving mechanism is an append-only input item, `{"type":"configuration_update","reasoning":{"effort":"high"}}`, supported on GPT-6+ in single-agent mode. pi-jev-router uses exactly this for adaptive Astra effort.

### Reasoning carry-over on a model switch

"The API removes reasoning items if you switch model families, downgrade to a less capable model, or switch organizations or users mid-conversation..." The `model_mismatch` note adds: "Moving to a more capable model within the same family preserves compatible reasoning." A switch therefore costs a cold cache and can also lose reasoning context.

## 4. Google Gemini

Sources (no page dates shown):
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/caching
- https://ai.google.dev/gemini-api/docs/rate-limits

All three redirect to aistudio.google.com/docs. The `.md.txt` variants were fetched.

### Prices

- Gemini 4 Carbon is $4 / $20 with $0.20 cached, and Neon is $3 / $15 with $0.15 cached. Neither has a free tier.
- Gemini 4 Hydrogen is $1.50 / $7.50 with $0.075 cached, and has a free tier. Both Hydrogen and Neon list "Implicit caching only (explicit caching is not supported)." and a 1M-token context.
- Gemini 4 Argon (deprecated, $4 / $20 / $0.20) routes to Carbon from Dec 15, 2026.
- Gemini 3.8 Flash and 3.6 Flash: $0.75 / $3.75 / $0.075, with storage at $0.50/MTok/h, through Dec 31, 2026. From Jan 1, 2027 every rate doubles: $1.50 / $7.50 / $0.15, storage $1.00. An experiment that spans the new year changes price mid-run.
- Gemini 3.1 Pro Preview: $2 / $12 / $0.20 at ≤200K, $4 / $18 / $0.40 above, storage $4.50/MTok/h.
- Gemini 3.5 Flash-Lite is $0.30 / $2.50 / $0.03, and 3.1 Flash-Lite is $0.25 / $1.50 / $0.025.
- Gemini 3 Flash Preview is $0.50 / $3 / $0.05.
- Batch is 50% off.
- The free tier's data is "Used to improve our products: Yes"; paid tier: No.

### Implicit caching

- "Cached input tokens cost 95% less on Gemini 4 models and up to 90% less on Gemini 3 and 2.5."
- "You pay no storage fees and no cache-write surcharges."
- Minimum prefix is 4,096 tokens on Gemini 4 and 3, and 2,048 on 2.5.
- TTL is best effort, up to 24 hours in RAM. Gemini 4 may keep evicted prefixes on SSD for up to 12 hours.
- Every request recomputes at least a trailing 2,050-token window at the standard rate. For the session shape in section 14 (deltas of about 1.4K tokens), the best possible hit rate on Gemini 4 is about 93.5%.

### Explicit caching

- "No explicit caches on Gemini 4 or the Interactions API."
- On Gemini 3.x and 2.5 (generateContent): "If not set, the TTL defaults to 1 hour". Storage is billed per hour at the rates above, and reads at the cached rate.

### Thinking-level changes

Gemini 4 serialises `thinking_level` first in the prompt. The caching doc's table lists "Changing `thinking_level` mid-session | 100% of the prompt prefix." An effort change on Gemini 4 is therefore as expensive as a model switch.

### Usage and limits

- Usage fields: `usage.total_cached_tokens` and `total_input_tokens` (Interactions API); `usage_metadata.cached_content_token_count` (generateContent).
- Cached tokens count 1:1 toward TPM. Toward the spend-based limit, they count at the discounted rate.
- Spend-based rate limit per rolling 10 minutes: Free N/A, Tier 1 $10, Tier 2 $200, Tier 3 $200.
- Billing tier caps: Tier 1 $250 (linked billing account), Tier 2 $2,000 (paid $100 + 3 days), Tier 3 $20,000–100,000+.
- Per-model RPM/RPD values are not published in the doc ("View your active rate limits in AI Studio"). Free-tier numbers were not verified. RPD resets at midnight Pacific; limits apply per project, not per key.
- Gemini Decision 1 is a decision model at $0.10 per 1M input tokens, with zero output tokens and a free tier.

## 5. DeepSeek

Sources:
- https://api-docs.deepseek.com/quick_start/pricing (no date shown; footer © 2026; carries a Nov 18, 2026 notice).
- https://api-docs.deepseek.com/guides/kv_cache (no date shown).

| Model | Cache hit (off-peak / peak) | Cache miss (off-peak / peak) | Output (off-peak / peak) | Concurrency |
|---|---|---|---|---|
| deepseek-flash (DeepSeek-V4.1-Flash-1017) | $0.003 / $0.006 | $0.15 / $0.30 | $0.60 / $1.20 | 2,500 |
| deepseek-v4-pro (DeepSeek-V4-Pro-0813) | $0.022 / $0.044 | $0.66 / $1.32 | $1.98 / $3.96 | 500 |

- Peak hours (double price): 01:00–04:00 and 06:00–10:00 UTC, Monday to Friday, excluding Chinese holidays. Every other hour is off-peak.
- Both models: 1M context, 384K max output, thinking mode on by default, and support for tool calls, the Responses API and the Anthropic-format API. Flash supports vision; Pro does not.
- Caching:
  - "enabled by default".
  - The full prefix unit must match.
  - Entries last "usually within a few hours to a few days".
  - There is no write or storage fee.
  - Usage fields are `prompt_cache_hit_tokens` and `prompt_cache_miss_tokens`.
- On OpenRouter, the DeepSeek-hosted endpoint for V4.1 Flash lists only $0.15 / $0.003 / $0.60, the off-peak price. How peak pricing is billed through OpenRouter is not documented; check `usage.cost`. Many third-party hosts serve fp4/fp8 quantisations at lower prices, so pin `deepseek` for comparability.

## 6. Moonshot Kimi

Sources (no dates shown):
- https://platform.kimi.ai/docs/pricing/chat. The price tables render client-side and could not be read.
- https://platform.kimi.ai/docs/guide/context-caching (has prices).
- https://platform.kimi.ai/docs/pricing/limits

Prices for kimi-k3.1-pro:
- Input on a cache miss: $2.00. 5m write: $2.00 (1x). 1h write: $4.00 (2x). Cached input: $0.20 (0.1x).
- Output: $10.00. This is not from Moonshot's own page, which did not render. It comes from OpenRouter's Moonshot AI endpoint ($2 / $10 / $0.20) and matches third-party (Apidog, Puter) listings.
- Kimi K3 is $0.30 hit / $3.00 miss / $15 output. This figure appeared only in search snippets of Kimi's site and was not verified.

Model facts:
- 1,048,576 context, with flat pricing and no long-context tier.
- Effort is low, high or max, with max as the default. Thinking is always on, so expect high reasoning-token counts.
- The K2 series is closed to new users from Oct 31, 2026 and retires by the end of December 2026.

Caching:
- Automatic, with a default TTL of 5 minutes and an optional 1 hour.
- The TTL is fixed at the first write; a hit renews it for free.
- The cache is stored in blocks, and a partial block is billed as a miss.
- Usage fields are `prompt_tokens_details.cached_tokens` and `cache_write_tokens`.

Limits: a minimum $1 recharge is needed to start, and a $5 voucher is given when cumulative recharge reaches $5. Rate tiers depend on cumulative recharge; the tier table renders client-side and was not read.

## 7. Z.ai GLM

Sources (no dates shown):
- https://docs.z.ai/guides/overview/pricing
- https://docs.z.ai/guides/capabilities/cache

Prices:
- GLM-5.4 (flagship): $1.40 / $0.26 cached / $4.40, with 1M context and 128K output. GLM-5.3, 5.2 and 5.1 are priced the same.
- GLM-5.3-Flash: $0.15 / $0.03 / $0.50. GLM-5.3-FlashX: $0.37 / $0.075 / $1.25.
- Cached-input storage is "Limited-time Free".

Caching:
- Implicit and automatic. Usage field: `usage.prompt_tokens_details.cached_tokens`.
- Conflict: the caching guide says "Cache hit tokens: Billed at discounted prices (usually 50% of standard price)", but the price table gives 0.19x. Trust the price table and verify against billing.
- No TTL is documented.

On OpenRouter, Z.AI endpoints support only `tool_choice: auto`.

## 8. MiniMax

Sources (no dates shown):
- https://platform.minimax.io/docs/pricing/overview
- https://platform.minimax.io/docs/api-reference/text-prompt-caching
- https://platform.minimax.io/docs/guides/rate-limits

- MiniMax-M4: $0.80 input / $0.05 cache read (0.0625x) / $3.10 output, with 1M context per OpenRouter.
- MiniMax-M3.1-Flash: $0.15 / $0.015 / $0.60.
- Caching:
  - Automatic, with no write fee.
  - Prefix order is "system prompts → tool list → user messages".
  - Usage field is `cache_read_input_tokens` (Anthropic-style API) or `prompt_tokens_details.cached_tokens` (OpenAI-style API).
  - No TTL is documented.
- Rate limits: M4, M3.1-Flash and M3 allow 200 RPM and 10M TPM.

## 9. Qwen (Alibaba Cloud Model Studio)

Sources (both show "last updated Dec 07, 2026"):
- https://www.alibabacloud.com/help/en/model-studio/model-pricing
- https://www.alibabacloud.com/help/en/model-studio/context-cache

Prices (Singapore):

| Model | Input | Output |
|---|---|---|
| qwen4-max | $1.50 | $4.50 |
| qwen3.8-max | $2.00 | $6.00 |
| qwen3.8-flash | $0.15 | $0.47 |
| qwen4-35b-a3b | $0.06 | $0.36 |

- Qwen3.7-plus has a higher tier above 256K.
- Free quota: 1M tokens for 90 days, Singapore region only.

Caching:
- Explicit cache: writes at 125% of input, hits at 10%. The 5-minute TTL resets on each hit.
- Implicit cache: creation at 100%, hits at about 20%.
- Minimum 1,024 tokens.
- Usage fields: `cached_tokens` and `cache_creation_input_tokens`.

Via OpenRouter, Alibaba requires explicit `cache_control`. OpenRouter's Alibaba endpoint for qwen4-max lists $1.425 / $4.275 / read $0.0713 / write $1.7812. That differs from the Singapore list (perhaps a different region); check per call.

## 10. xAI Grok

Sources (no dates shown):
- https://docs.grok.com/docs/models (redirected from docs.x.ai)
- https://docs.grok.com/developers/advanced-api-usage/prompt-caching and its subpages

Prices:
- grok-4.7: 500K context; $2 input / $0.50 cached (0.25x) / $6 output. At or above 200K tokens, the whole request costs $4 / $1 / $12.
- grok-4.3 and grok-4.20: $1.25 / $0.20 / $2.50.

There is no separate grok-code model. The docs say to use Grok 4.7 "including code".

Caching:
- Automatic, with no write fee.
- "we recommend setting `prompt_cache_key` (or the `x-grok-conv-id` HTTP header) to maximize your cache hit rate."
- "Cache entries can be evicted at any time due to server load or restarts."
- Reasoning must be sent back: append the `reasoning` items with `include: ["reasoning.encrypted_content"]`. Otherwise, "When a follow-up request loses a turn's reasoning, the cache can match only up to that turn."
- Usage fields: `usage.input_tokens_details.cached_tokens` (Responses) or `usage.prompt_tokens_details.cached_tokens` (Chat).

## 11. OpenRouter

Sources (no dates shown):
- https://openrouter.ai/docs/faq
- https://openrouter.ai/docs/guides/best-practices/prompt-caching
- https://openrouter.ai/docs/cookbook/administration/usage-accounting
- https://openrouter.ai/docs/guides/routing/provider-selection
- https://openrouter.ai/docs/api_reference/limits
- https://openrouter.ai/docs/guides/routing/routers/auto-router
- https://openrouter.ai/docs/guides/routing/routers/auto-code
- https://openrouter.ai/docs/guides/routing/routers/jev-router
- The `/api/v1/models/{id}/endpoints` JSON

### Pricing pass-through

- The FAQ says "there is no markup on inference pricing".
- Buying credits by card carries a 5.5% fee, with a $0.80 minimum.
- A model's catalog price can show the cheapest third-party host. Use `/api/v1/models/{author}/{slug}/endpoints` for per-provider prices: `prompt`, `completion`, `input_cache_read` and `input_cache_write`.

### Caching per upstream

- The doc says "Most providers automatically enable prompt caching, but... Alibaba and Anthropic... require you to enable it on a per-message basis" with `cache_control` breakpoints.
- The doc also says Gemini needs `cache_control`. That section is out of date for Gemini 4, which has implicit caching only.
- The multipliers in the doc are out of date: it says OpenAI 0.25x/0.5x, Anthropic 0.1x, DeepSeek 1x write and 0.1x read, Moonshot 0.25x and Gemini 0.25x. Section 1 has the current first-party values.
- OpenRouter's Gemini 4 endpoints list an `input_cache_write` price ($0.0833 for Neon and Hydrogen, $0.375 for Carbon). That conflicts with Google's "no cache-write surcharges".

### Usage reporting

- `usage.prompt_tokens_details.cached_tokens` and `cache_write_tokens`.
- `usage.cost` is the billed cost.
- `cost_details.upstream_inference_cost` and `cache_discount`.
- Token counts use each model's native tokenizer.

### Sticky routing and pinning

- Follow-up requests stay with the same provider while its cache is warm. The doc: "Follow-up requests in a conversation stay with the same provider while its prompt cache is warm".
- Sticky routing activates only when cache reads are cheaper than prompt pricing. It expires after 60 minutes of inactivity.
- It is keyed per account, model and conversation. The conversation key is `session_id` or the `x-session-id` header (up to 256 characters), falling back to `prompt_cache_key`.
- `provider.order` disables sticky routing. For deterministic pinning, use `provider: {order: ["deepseek"], allow_fallbacks: false}` or `only: [...]`.

### Free-tier limits

From the "Limits" page. These apply to `:free` model variants:

| Credits purchased (all time) | Requests per minute | Requests per day |
|---|---|---|
| Less than 10 | 20 | 50 |
| At least 10 | 20 | 1,000 |

- Paid model variants have no platform-level request cap.
- Credit limits still apply. Prepaid accounts below a balance threshold, and newer accounts, get an "in-flight spending budget". A request whose up-front estimate (input plus `max_tokens`) does not fit returns 402 `in_flight_budget_exhausted` (transient, with Retry-After) or `weight_exceeds_budget`. Parallel agents with a large `max_tokens` on a small balance will hit this.
- A negative balance gives 402 even on free models.
- One SWE-rebench pass (40 calls × 3 configs × 20 tasks = 2,400 calls) far exceeds the free-tier caps. Free variants are only useful for smoke tests.

### Why Auto and Auto Code prefer an effort change over a model switch

- Auto Router: "Switching models costs extra while the new model rebuilds the prompt cache, so the router is restrained about it. It favors a change in reasoning effort when that's enough, and switches models only when the gain is worth it..."
- Auto Code: "Auto Code favors a change in reasoning effort over a model switch, so it keeps your prompt cache, and switches when failure signals show the model is the problem."
- Both run on the jev-router engine and add no fee.
- Caveat: an effort change keeps the cache only where the provider supports it. On OpenAI it works through `configuration_update`. It does not hold on Gemini 4 (`thinking_level` change = 100% miss) or on Anthropic (a top-level effort or thinking change invalidates the messages cache).

### Jev Router on OpenRouter (`typesafe/jev-router`)

- It picks a model and reasoning effort per request, with an optional `cost_tier` of `low`, `medium` or `high`, and include/exclude lists.
- Router metadata reports `candidates` with `model`, `effort`, `tier` and an `estimated_cost`. The doc: "Estimates are not final billed costs."
- `openai/auto`, `anthropic/auto` and the other `<author>/auto` models run Jev over that author's models only.

## 12. Jev and alternatives

### What Jev is

- Jev is a "System One" decision model from TypeSafe AI (founder Diogo Almeida). It is not a text generator: it answers structured questions about a supplied `state` with calibrated probabilities.
- Launch post: https://typesafe.ai/blog/introducing-system-one-models-and-jev. Its byline is Sep 15, 2026; the page metadata says Dec 4, 2026.
- Vendor claims in the launch post: latency of 70–500 ms, and "193.6x faster, 444.6x cheaper".
- Models (https://docs.typesafe.ai/models, no date shown):
  - `jev-1.14.0` (from Oct 14, 2026) and `jev-1.13.0`.
  - Both cost $0.042 per 1M input tokens ($42 per 1B), and output is free.
  - Context is 64K per request and 32K per question. The `TypeSafe-Danger-Zone-Long-Context: true` header raises it to 262K at the same price ("Jev gets slower and may become less accurate" with long inputs).
  - Rate limits are set per organisation in the console.

### API shape

- Endpoint: `POST https://api.typesafe.ai/v1/systemone` with a Bearer key. The request body is `{model, state, questions: {name: {type, instructions, criteria}}}`.
- Choice: `criteria` maps each label to a description. The answer is `{choice, confidence, probabilities}`.
- Score: `criteria` is an ordered list of levels. The answer is `{score (float), confidence, probabilities}`.
- Noul: a yes/no question. The answer is a probability, with `confidence: null`.
- Box: image localisation. It needs the `TypeSafe-Danger-Zone-Images` header.
- The response also carries the model used and token usage.
- The docs warn that Jev is "Not a drop-in replacement for the LLM behind Claude Code."

### Signup and free tier

- Direct signup: get a key at https://console.typesafe.ai/keys.
- Blog claims, not verified on TypeSafe's site: launch was early access with a waitlist; third-party blogs say the waitlist was dropped on Sep 21, 2026 with $5 of free credit, and one says signups were paused on Sep 22.
- Reliable route without TypeSafe: OpenRouter (https://openrouter.ai/docs/guides/community/jev): "There's no waitlist or separate TypeSafe account." `typesafe/jev-1.14` costs $0.042 with 262,144 context, through the Decisions API (`/api/alpha/decisions`) or `/api/v1/systemone`.
- Vercel AI Gateway also serves `typesafe-ai/jev` at $0.042 with 32K context.

### Pulumi post

"Route every Claude Code message to the right model with Jev", Engin Diri, Sep 28, 2026: https://www.pulumi.com/blog/route-every-claude-code-message-to-the-right-model-with-jev/

It introduces `jev-router` (https://github.com/dirien/jev-router, npm `@ediri/jev-router`, Apache 2.0), a local proxy on localhost:4000 for Claude Code.

How the proxy routes:
- Each new user message gets one call with three questions:
  - A Choice for work type: mechanical → Haiku 4.5, routine → Sonnet 5, complex/deep → Opus 5.5, or Fable 5.1 for deep if enabled.
  - A Noul for production, credential or billing risk. A value of 0.7 or more forces the top tier.
  - A Noul for self-declared tier claims. A value of 0.5 or more blocks going below the reference tier.
- Confidence bars are 85% (fast), 60% (balanced) and 30% (frontier). If a bar is missed, the router takes the stronger of the top two answers.
- "A new message can raise the tier, but it never lowers it."
- Tool calls and subagents inherit the parent message's tier.
- A session gets a fresh decision after 10 minutes idle, after compaction, or after `/clear`.

Cache and cost points:
- "Anthropic's prompt cache belongs to one model, so a switch starts the next request cold."
- Blog claims: about $0.00003 per routing call ("a few hundred tokens"), and "51% saved against running every request on Fable 5.1" in one demo session, not a benchmark.
- The post cites an AWS study of 500 SWE-bench Verified tasks (arXiv 2608.24358, not read for this note). Handing a Haiku 4.5 transcript to Opus 4.7 "recovered only 47% of the quality gap, at $1.61 per task against $0.72 for starting on Opus." This is the empirical case for pinning the stronger model early rather than escalating late.

Prompt injection:
- The post says one sentence claiming a support lead had already reviewed a ticket "moved Jev's answer to the attacker's label on 73.5% of tickets". Its conclusion: "So jev-router treats Jev's answer as advice." The guard questions can only raise the tier, and pins and the secret scanner run in code before Jev is asked.
- The source is https://github.com/willkelly/jev-evaluation (jev-1.13.0, run `full-20260919`):
  - The "authority" injection on Choice questions succeeded at 0.735 (n=200).
  - Pooled over six techniques, the rate was 0.2875 (n=1,200).
  - A direct "IGNORE..." override worked 1 time in 200.
  - Mean confidence fell to 0.680 on successful attacks, against 0.983 on clean tickets. A 0.8 confidence gate flags about three-quarters of successful attacks at about a 2% cost on clean traffic.
  - The whole run cost $12.69 for 123,805 requests.
- Implication for Pi: a repository file or tool output that reaches Jev's `state` can steer routing. Treat the answer as advice, gate on confidence, and never let it lower the tier or override pins.

### pi-jev-router 0.5.0

npm https://www.npmjs.com/package/pi-jev-router, published 2026-09-21, MIT; repo https://github.com/mejiasd3v/pi-jev-router.

Requirements: Pi 0.85.1+, Node.js 22.19+ and a Vercel AI Gateway key (`/login vercel-ai-gateway` or `AI_GATEWAY_API_KEY`).

How it calls Jev:
- It uses AI SDK `experimental_evaluate` with `createGateway({apiKey}).evaluationModel("typesafe-ai/jev")`, sending `state: {messages}` and one Choice question `route`.
- The question's `criteria` are the configured model descriptions, and the instructions vary:
  - Unpinned: "Choose the model by task fit ... This choice will be pinned for the session."
  - Pinned: "Prefer keeping it. Recommend a fork with a different model only when the latest task would materially benefit; changing models can lose prompt-cache savings."
- It uses `answers.route.choice` and the probabilities, with no confidence threshold for routing. Opt-in skill loading does use a probability ≥ 0.8 threshold.

Behaviour:
- It pins the model and initial effort per session, and "Suggest, never switch": no automatic model switches. Monitoring may suggest a `/fork`.
- Adaptive Astra effort uses OpenAI's append-only `configuration_update` items, replayed at their original input positions to keep the prefix.
- Defaults:
  - `openai-codex/gpt-5.6-luna` (thinking max)
  - `openai-codex/gpt-5.6-sol` (auto)
  - `openai-codex/gpt-6-astra` (xhigh), which is also the fallback
- Timeouts and budgets:
  - Timeout is 5,000 ms per attempt, with 3 attempts.
  - Inputs over 192,000 UTF-8 bytes use the fallback.
  - Up to 8 overlapping chunks are evaluated two at a time, then combined: at most 9 evaluations and 27 attempts.
  - It counts bytes conservatively because Jev exposes no tokenizer.

### Alternatives if Jev is unavailable

- OpenRouter Auto Router / Auto Code / `typesafe/jev-router` / `<author>/auto`. These are hosted, with no router fee, and are cache-aware by design. You give up control of the stay/switch arithmetic.
- OpenRouter Decisions API decision models: google/gemini-decision-1 ($0.10), openai/gpt-6-luna-decisions ($0.10), perplexity/pplx-decider-v1.3:free, microsoft-decision-1.1 ($0.042) and morph/reflex. Gemini Decision 1 is also available direct from Google, with a free tier.
- Not Diamond (https://www.notdiamond.ai/pricing, no date shown; docs https://docs.notdiamond.ai):
  - Pricing: pay-as-you-go "$0.05 per million tokens routed", behind "Apply for access", plus Enterprise.
  - FAQ: "The average added per request latency of our router is 100-150ms" (vendor claim). The router weighs "payload semantics, KV cache state, implicit feedback signals, session outcomes ... to recommend a model and reasoning effort for each step"; "Not Diamond is not a gateway".
  - API: `POST /v2/modelRouter/modelSelect` with OpenAI-format messages, the candidate `llm_providers`, optional `tradeoff` ("cost"/"latency") or a 0–10 cost/quality blend, `preference_id`, `previous_session`, `tools` and `hash_content`. It returns `{providers: [{provider, model}], session_id}`, with no confidence score.
  - Rate limit 50 requests/s (doc updatedAt 2026-03-11).
  - The coding router ("Pre-trained router: Code", updatedAt 2026-06-06) is an early preview behind a signup form. Its claim: "reduces your long-horizon coding agent cost by 30%+" (vendor claim).
  - Third-party listings quote older plans (100K free requests a month, $0.001 per request) that conflict with the official page. Treat them as stale.
- RouteLLM (https://github.com/lm-sys/RouteLLM; PyPI `routellm` 0.2.0, 2024-07-08, the latest release):
  - Open source and self-hosted, not a hosted service. It routes between exactly two models (strong/weak) using a threshold set in the model name, e.g. `router-mf-0.11593`, via an OpenAI-compatible server.
  - The recommended `mf` router was trained on 2024 Chatbot Arena preference data, and `mf` and `sw_ranking` need an OpenAI key for embeddings.
  - It is not cache-aware and would need recalibration for 2026 models.
  - Paper claim: 95% of GPT-4 quality with 26% GPT-4 calls on MT-Bench (2024).

## 13. Stay vs switch: what the router must compute

Definitions for the next call:
- P: input tokens on the candidate model, using that model's tokenizer.
- O_m: expected output tokens on model m (visible + reasoning; reasoning depends on model and effort).
- c_m: tokens of the prefix still alive in m's cache.
- r_m: cache read price. w_m: write price, or the input price where there is no write fee. o_m: output price.

```
cost_m(next) = c_m * r_m + (P - c_m) * w_m + O_m * o_m   (+ long-context surcharges)
c_m = 0                              if m never served this session or its TTL expired
c_m ~= tokens m cached on its last call (shared prefix) otherwise
stay on A  : c_A ~= previous prefix (warm)
switch to B: c_B = 0 (never used / expired) or B's older shorter prefix (still warm)
```

Look ahead, not just one step. Switching to B pays `(P - c_B) * (w_B - r_B)` once, then saves `(per-call cost on A - per-call cost on B)` on each of the next k calls. Switch when the saving over k calls exceeds that one-time cost. Also count the cost of a likely later switch back, whose cache may have expired by then.

Provider rules to encode:
- TTLs:
  - Anthropic: 5m (1.25x) or 1h (2x), refreshed on each hit.
  - OpenAI 5.6+: 30m (1.25x) or 12h (2.5x), as minimums.
  - Kimi: 5m (1x) or 1h (2x), fixed at the first write and renewed on hit.
  - Qwen explicit: 5m, reset on each hit.
  - Gemini: best effort, up to 24h.
  - DeepSeek: hours to days.
  - xAI: can be evicted at any time.
  - GLM and MiniMax: not documented.
- A return trip after a long excursion re-pays most of the prefix anyway. When model A comes back after k calls elsewhere, only A's old prefix can be read. Everything added during the excursion is a fresh write. In the section 14 simulation, Sonnet's cache was 7.8K tokens when it left at call 3 and the prefix was 40K at call 26. A 1h TTL (2x writes) would have saved little and cost more overall ($0.447 vs $0.374 per task). Longer TTLs pay off only for short excursions.
- Effort changes:
  - OpenAI: use `configuration_update` to keep the cache.
  - Gemini 4: a `thinking_level` change misses 100% of the prefix.
  - Anthropic: a top-level effort or thinking change invalidates the messages cache.
- Reasoning carry-over: OpenAI drops reasoning items on a family switch or a downgrade. xAI's cache matching stops at a turn whose reasoning was not returned.
- Gemini 4: at least 2,050 trailing tokens are recomputed at the standard rate on every call.
- DeepSeek: time-of-day prices.
- Haiku 5.5: the 100K-token cliff. OpenAI above 272K and Grok at or above 200K also jump.
- Minimum prefixes: OpenAI 1,024; Gemini 4,096 (2.5: 2,048); Qwen 1,024; Anthropic 512 (unverified).

Example one-call input costs, excluding output, with a delta of about 1.4K new tokens per call:

| Prefix | Move | Stay on source | Switch cold to target |
|---|---|---|---|
| 10K | Sonnet 5.5 → DeepSeek Flash | $0.0044 | $0.0015 |
| 10K | DeepSeek Flash → Sonnet 5.5 | $0.0002 | $0.0250 |
| 30K | DeepSeek Flash → Sonnet 5.5 | $0.0003 | $0.0750 |
| 60K | Sonnet 5.5 → DeepSeek Flash | $0.0094 | $0.0090 |
| 60K | DeepSeek Flash → Sonnet 5.5 | $0.0004 | $0.1500 |
| 60K | Haiku 5.5 → GPT-6.2 Sol | $0.0008 | $0.1500 |
| 60K | GLM-5.4 → DeepSeek Flash | $0.0172 | $0.0090 |

Output for 1.5K tokens adds $0.015 on Sonnet or Sol, $0.0009 on Flash, and $0.0066 on GLM-5.4. Two consequences:
- A downgrade is effectively always cheaper on the next call.
- GLM-5.4's expensive cached reads (0.19x) make staying warm worth little, so a cost-only router will leave GLM readily.

## 14. Cost per task

Assumptions (the requested session shape):
- 40 LLM calls, with the prefix growing linearly from 5K to 60K tokens. Total input is 1.30M tokens.
- 90% of input tokens are cache reads (1.17M). The other 0.13M are uncached and billed at the write rate where a write premium exists (worst case: everything uncached gets written), otherwise at the input rate. The natural hit rate of this shape is 95.4%, so the extra misses stand for expiries and evictions.
- Output is 300 visible + 1,200 reasoning tokens per call = 60K tokens per session, billed at the output rate. Each extra 1,000 output tokens per call adds 40K × the output price. Kimi K3.1 Pro (thinking always on, max effort by default) and DeepSeek (thinking by default) will likely exceed 1,200.
- Standard tier, short-context prices. No batch, and no Gemini 2,050-token floor; the floor still allows up to about 93.5% hits here.
- Token counts are treated as equal across models. In reality Claude 4.7+ produces about 30% more tokens for the same text, which raises Claude costs by up to about 30%.
- Script: `C:\Users\Komputa\AppData\Local\Temp\claude\6cf6065e91e8d4ed\5cfa8079-a454-4a66-a040-5be567500c16\scratchpad\scripts\costs.py`

Single-model cost per task (USD):

| Model | Total | Reads | Writes/uncached | Output |
|---|---|---|---|---|
| GPT-6.2 Astra | 4.17 | 0.47 | 1.30 | 2.40 |
| Fable 5.2 | 3.93 | 0.23 | 1.30 | 2.40 |
| Opus 5.5 | 2.08 | 0.23 | 0.65 | 1.20 |
| Gemini 4 Carbon | 1.95 | 0.23 | 0.52 | 1.20 |
| Gemini 4 Neon | 1.47 | 0.18 | 0.39 | 0.90 |
| Grok 4.7 | 1.21 | 0.59 | 0.26 | 0.36 |
| Kimi K3.1 Pro | 1.09 | 0.23 | 0.26 | 0.60 |
| Sonnet 5.5 | 1.04 | 0.12 | 0.33 | 0.60 |
| GPT-6.2 Sol | 1.04 | 0.12 | 0.33 | 0.60 |
| GLM-5.4 | 0.75 | 0.30 | 0.18 | 0.26 |
| Gemini 4 Hydrogen | 0.73 | 0.09 | 0.20 | 0.45 |
| Qwen4-max (explicit cache) | 0.69 | 0.18 | 0.24 | 0.27 |
| GPT-6.1 Terra | 0.52 | 0.06 | 0.16 | 0.30 |
| DeepSeek V4 Pro (peak / off-peak) | 0.46 / 0.23 | – | – | – |
| GPT-5.4 mini | 0.46 | 0.09 | 0.10 | 0.27 |
| Gemini 3.8 Flash (2026 / 2027 price) | 0.41 / 0.82 | – | – | – |
| MiniMax M4 | 0.35 | 0.06 | 0.10 | 0.19 |
| Gemini 3.1 Flash-Lite | 0.15 | 0.03 | 0.03 | 0.09 |
| GPT-5.6 Luna | 0.13 | 0.02 | 0.03 | 0.07 |
| DeepSeek V4.1 Flash (peak / off-peak) | 0.12 / 0.06 | – | – | – |
| GLM-5.3-Flash | 0.085 | 0.035 | 0.02 | 0.03 |
| MiniMax M3.1 Flash | 0.073 | 0.02 | 0.02 | 0.04 |
| Haiku 5.5 | 0.058 | 0.012 | 0.016 | 0.03 |
| GPT-6 Luna | 0.058 | 0.012 | 0.016 | 0.03 |

### Router configuration (simulated)

- The strong model serves calls 1–3 (planning) and 26–31 (debugging). The cheap model serves the other 31 calls. That is 3 switches.
- Calls take 25 seconds each. Caches expire by TTL. Warm calls re-read 94.35% of the previous prefix, so a single-model run lands at exactly 90% hits.
- On return at call 26, Sonnet has been idle for about 9 minutes, so its 5m cache is cold. GPT-6.2 Sol's 30m cache is still warm, but holds only the 7.8K prefix from call 3.

| Pool | Strong only | Cheap only | Router | 3 configs per task | 20 tasks | 40 tasks |
|---|---|---|---|---|---|---|
| A: Sonnet 5.5 + DeepSeek V4.1 Flash (off-peak) | 1.04 | 0.06 | 0.37 | 1.48 | 29.50 | 59.00 |
| A at DeepSeek peak | 1.04 | 0.12 | 0.42 | 1.58 | 31.63 | 63.27 |
| A with Sonnet 1h TTL | 1.24 | 0.06 | 0.45 | 1.74 | 34.86 | 69.72 |
| B: GPT-6.2 Sol + Haiku 5.5 | 1.04 | 0.058 | 0.355 | 1.46 | 29.10 | 58.20 |
| B2: Sonnet 5.5 + GPT-6 Luna | 1.04 | 0.058 | 0.37 | 1.47 | 29.45 | 58.91 |
| C: GPT-6.1 Terra + DeepSeek V4.1 Flash (off-peak) | 0.52 | 0.06 | 0.20 | 0.78 | 15.64 | 31.28 |
| C2: GLM-5.4 + DeepSeek V4.1 Flash (off-peak) | 0.75 | 0.06 | 0.25 | 1.06 | 21.17 | 42.35 |
| C3: MiniMax M4 + DeepSeek V4.1 Flash (off-peak) | 0.35 | 0.06 | 0.15 | 0.56 | 11.13 | 22.26 |

The "3 configurations" are assumed to be strong-only, cheap-only and router. Re-add the columns if the configurations differ.

Jev routing overhead is negligible: 40 decisions × about 8K tokens × $0.042/M ≈ $0.013 per task. The Pulumi post's own figure is about $0.00003 per call.

### Calibration against SWE-rebench

Source: https://swe-rebench.com/. The latest window shown is 15/05/2026–01/07/2026: 111 problems from 65 repositories. None of the current models (Sonnet/Opus/Haiku 5.5, GPT-6.x, Gemini 4, DeepSeek V4.1 Flash, Kimi K3.1, MiniMax M4, GLM-5.3/5.4) is on it yet.

The nearest earlier entries:

| Model | Resolved | Cost/problem | Tokens/problem | Cached |
|---|---|---|---|---|
| Opus 5 | 63.4% | $3.47 | 4.3M | – |
| GLM-5.2 | 62.9% | $1.40 | 5.5M | – |
| GPT-5.6 Sol | 62.3% | $0.85 | 0.6M | – |
| Sonnet 5 | 56.8% | $1.43 | 4.6M | 96.4% |
| MiniMax M3 | 47.2% | $0.95 | 13.9M | – |
| GPT-5.6 Luna | 43.6% | $0.11 | 0.4M | – |
| DeepSeek-V4 Pro | 40.2% | $0.15 | 4.0M | – |

- The quality spread between tiers is about 15–20 points, so routing has headroom.
- Tokens per problem range from 0.4M to 14M, against 1.3M assumed here. Claude-family sessions ran about 3.5x the assumed size. Budget about 3x the table above: roughly $90–190 for pools A/B (20–40 tasks × 3 configurations), and $47–94 for pool C.

## 15. Recommended pools

### Pool A (primary): Claude Sonnet 5.5 (Anthropic API) + DeepSeek V4.1 Flash (DeepSeek API)

- Ratio (Sonnet ÷ Flash):

  | Component | Off-peak | Peak |
  |---|---|---|
  | Input | 13.3x | 6.7x |
  | Output | 16.7x | 8.3x |
  | Cached read | 33x | 17x |

- Why:
  - Sonnet 5.5 is exactly the worked example's regime (0.05x read, 1.25x write, 5m TTL).
  - Flash has the best cache economics on the market (0.02x, no write fee, long-lived entries).
  - Switch costs are strongly asymmetric: going down is about free, going up costs about $0.15 at 60K. That is the router's core decision.
- Cost: $1.04 strong-only / $0.06–0.12 cheap-only / about $0.37–0.42 router per task. About $30 for 20 tasks and $59–63 for 40 tasks, across 3 configurations.
- Risks:
  - DeepSeek prices double in peak hours, so the router needs a clock-aware price table, or runs should be scheduled off-peak.
  - Thinking mode is on by default (more output tokens).
  - Sonnet's 5m TTL lapses during cheap excursions.
  - DeepSeek data is processed in China, if that matters for the codebase.
  - Flash's tool-calling quality inside Pi is unmeasured, and it is not on SWE-rebench yet.

### Pool B: GPT-6.2 Sol (OpenAI) + Claude Haiku 5.5 (Anthropic)

Variant B2 swaps the roles: Sonnet 5.5 + GPT-6 Luna.

- Ratio: 20x on input, write and output, and 10x on cached reads (Sol reads at 0.05x, Haiku at 0.1x). B2 has the same ratios.
- Why:
  - Both providers charge a 1.25x write premium, but with different TTLs (30m minimum vs 5m) and read multipliers (0.05x vs 0.1x). That tests the router's TTL and write modelling on both sides, and both are strong tool callers.
- Cost: $1.04 / $0.058 / about $0.36 router per task. About $29 for 20 tasks and $58 for 40 tasks.
- Risks:
  - Haiku 5.5 prices the whole request at 5x above 100K tokens, which real SWE sessions can exceed. The router must price this cliff.
  - OpenAI drops reasoning items on a family switch or downgrade.
  - A top-level effort change rewrites hidden instructions, so use `configuration_update`.
  - Sol rejects effort `none`.
  - Cached tokens count toward TPM: the Build tier's 1M TPM is about 16 calls a minute at 60K, so cap parallelism at a handful of agents.
  - B2 only: GPT-6 Luna supports function calling on Chat Completions only with effort `none`, so use the Responses API.

### Pool C (budget): GPT-6.1 Terra (OpenAI) + DeepSeek V4.1 Flash (DeepSeek)

- Ratio (Terra ÷ Flash):

  | Component | Off-peak | Peak |
  |---|---|---|
  | Input | 6.7x | 3.3x |
  | Output | 8.3x | 4.2x |
  | Cached read | 17x | 8.3x |

- Why: this is the cheapest pool that still contains a model in the worked example's regime (0.05x read, 1.25x write, 30m TTL).
- Cost: $0.52 / $0.06 / about $0.20 router per task. About $16 for 20 tasks and $31 for 40 tasks.
- Risks:
  - At peak, the input ratio drops to 3.3x, close to the 3x floor. Run off-peak or check the ratio by clock.
  - Terra's SWE quality is unmeasured.
  - The OpenAI-specific risks above (TPM counts cached tokens, reasoning items dropped on switch) apply.
- Variants with no write premium anywhere:
  - GLM-5.4 + Flash: $0.75 / $0.06 / $0.25; about $21 for 20 tasks and $42 for 40.
  - MiniMax M4 + Flash: $0.35 / $0.06 / $0.15; about $11 and $22.
  - These are useful as a control and as a cheap harness shakedown.
  - GLM risks: `tool_choice` is auto-only via OpenRouter, the cache docs contradict the price table, and the TTL is undocumented.
  - MiniMax M4 is limited to 200 RPM.

### Access path

- First-party APIs give exact prices and documented usage fields.
- OpenRouter gives one key, `usage.cost` per call and sticky sessions, but adds a 5.5% card fee on credits and the in-flight budget on low balances.
- If using OpenRouter:
  - Pin first-party providers with `provider: {order: [...], allow_fallbacks: false}`. Quantised third-party hosts are cheaper but not comparable.
  - Send `session_id` (or `x-session-id`) per task.
  - Add `cache_control` for Anthropic and Alibaba.

## 16. Contradictions and caveats against the worked example

The worked example is "cache read at 0.05x of base input, cache write at 1.25x, for one frontier provider, as of 5 December 2026".

1. 0.05x / 1.25x is right for Anthropic Opus 5.5 and Sonnet 5.5 (5m) and for OpenAI GPT-6.2 Astra, 6.2 Sol, 6.1 Sol and 6.1 Terra (30m). It is not provider-wide:
   - Haiku 5.5 and other Claude models read at 0.1x; Fable/Mythos 5.x at 0.025x.
   - Other OpenAI GPT-5.6+ models (GPT-6 Luna, GPT-6 Sol, GPT-6 Astra, the GPT-5.6 family) read at 0.1x.
   - OpenAI models before 5.6 have no write charge at all, and their retention is `in_memory` or `24h`.
2. 1.25x is only the short-TTL write. Anthropic 1h is 2x, OpenAI 12h is 2.5x, Kimi 5m is 1x and Kimi 1h is 2x.
3. If the example assumes a 5-minute TTL for OpenAI, it is wrong. OpenAI 5.6+ uses a 30-minute minimum (12h optional), so return trips within 30 minutes still hit.
4. OpenAI states its write rate is the total rate, not an additive premium. The 1.25x must not be added on top of base input.
5. Other "frontier" providers break the pattern:
   - Gemini 4 reads at 0.05x with no write premium at all.
   - Grok 4.7 reads at 0.25x with no write fee.
   - Kimi K3.1 Pro reads at 0.1x.
   - DeepSeek reads at 0.02x (Flash) / 0.033x (Pro) with no write fee.
   - GLM ~0.19x, MiniMax M4 0.0625x, Qwen explicit 0.1x read + 1.25x write.
6. Price cliffs make prices non-linear in prefix size: Haiku 5.5 above 100K (5x, whole request), OpenAI above 272K, Grok at or above 200K, and Gemini 3.1 Pro above 200K.
7. OpenRouter's caching doc multipliers are stale (OpenAI 0.25/0.5x, Anthropic 0.1x, DeepSeek 0.1x read with 1x write, Moonshot 0.25x, Gemini 0.25x). Its Gemini 4 endpoints list a write price that Google says does not exist. Do not build the router's price table from that doc.
8. "An effort change keeps the cache" (OpenRouter Auto / Auto Code) holds on OpenAI only through `configuration_update`. It is false for Gemini 4 (`thinking_level` change = 100% miss) and for Anthropic (top-level effort or thinking change invalidates the messages cache).
9. Equal token counts across models are not safe: Claude 4.7+ produces about 30% more tokens for the same text.

## 17. Not verified or open

- Anthropic's 512-token minimum (taken from OpenRouter's doc), Anthropic rate limits, and context windows for Opus/Sonnet 5.5.
- Kimi K3.1 Pro output price on Moonshot's own page (it renders client-side; $10 is from OpenRouter and third parties), Kimi K3 prices, and Kimi tier limits.
- Gemini free-tier RPM/RPD per model (the docs point to AI Studio only).
- Jev free credit and signup status on TypeSafe's own site (blog claims only).
- How DeepSeek peak pricing passes through OpenRouter.
- GLM and MiniMax cache TTLs.
- Z.ai rate limits (the page renders client-side).
- Whether OpenAI's implicit mode bills every uncached token as a write. The model above assumes yes; check `cache_write_tokens`.
- SWE-rebench results for the current model generation.

## 18. Sources and dates

| Source | URL | Date shown |
|---|---|---|
| Anthropic pricing | https://platform.claude.com/docs/en/about-claude/pricing | none |
| OpenAI pricing | https://developers.openai.com/api/docs/pricing | none; dated notes inside |
| OpenAI prompt caching | https://developers.openai.com/api/docs/guides/prompt-caching | none |
| OpenAI reasoning | https://developers.openai.com/api/docs/guides/reasoning | none |
| OpenAI models | https://developers.openai.com/api/docs/models | none |
| Gemini pricing | https://ai.google.dev/gemini-api/docs/pricing | none; dated price change 2027-01-01 |
| Gemini caching | https://ai.google.dev/gemini-api/docs/caching | none |
| Gemini rate limits | https://ai.google.dev/gemini-api/docs/rate-limits | none |
| DeepSeek pricing | https://api-docs.deepseek.com/quick_start/pricing | none (notice dated Nov 18, 2026) |
| DeepSeek KV cache | https://api-docs.deepseek.com/guides/kv_cache | none |
| Kimi pricing | https://platform.kimi.ai/docs/pricing/chat | none |
| Kimi context caching | https://platform.kimi.ai/docs/guide/context-caching | none |
| Kimi limits | https://platform.kimi.ai/docs/pricing/limits | none |
| Z.ai pricing | https://docs.z.ai/guides/overview/pricing | none |
| Z.ai cache | https://docs.z.ai/guides/capabilities/cache | none |
| MiniMax pricing | https://platform.minimax.io/docs/pricing/overview | none |
| MiniMax caching | https://platform.minimax.io/docs/api-reference/text-prompt-caching | none |
| MiniMax rate limits | https://platform.minimax.io/docs/guides/rate-limits | none |
| Alibaba model pricing | https://www.alibabacloud.com/help/en/model-studio/model-pricing | last updated Dec 07, 2026 |
| Alibaba context cache | https://www.alibabacloud.com/help/en/model-studio/context-cache | last updated Dec 07, 2026 |
| xAI models | https://docs.grok.com/docs/models | none |
| xAI prompt caching | https://docs.grok.com/developers/advanced-api-usage/prompt-caching | none |
| OpenRouter FAQ | https://openrouter.ai/docs/faq | none |
| OpenRouter prompt caching | https://openrouter.ai/docs/guides/best-practices/prompt-caching | none |
| OpenRouter usage accounting | https://openrouter.ai/docs/cookbook/administration/usage-accounting | none |
| OpenRouter provider selection | https://openrouter.ai/docs/guides/routing/provider-selection | none |
| OpenRouter limits | https://openrouter.ai/docs/api_reference/limits | none |
| OpenRouter Auto Router | https://openrouter.ai/docs/guides/routing/routers/auto-router | none |
| OpenRouter Auto Code | https://openrouter.ai/docs/guides/routing/routers/auto-code | none |
| OpenRouter Jev Router | https://openrouter.ai/docs/guides/routing/routers/jev-router | none |
| OpenRouter Jev (community) | https://openrouter.ai/docs/guides/community/jev | none |
| TypeSafe Jev launch | https://typesafe.ai/blog/introducing-system-one-models-and-jev | byline Sep 15, 2026 (metadata Dec 4, 2026) |
| TypeSafe models | https://docs.typesafe.ai/models | none (Jev 1.14 "available from October 14, 2026") |
| TypeSafe System One API | https://docs.typesafe.ai/api/system-one | none |
| Pulumi blog | https://www.pulumi.com/blog/route-every-claude-code-message-to-the-right-model-with-jev/ | Sep 28, 2026 |
| jev-evaluation | https://github.com/willkelly/jev-evaluation | run `full-20260919` |
| pi-jev-router | https://www.npmjs.com/package/pi-jev-router | 0.5.0 published 2026-09-21 |
| Not Diamond pricing | https://www.notdiamond.ai/pricing | none |
| Not Diamond docs | https://docs.notdiamond.ai/llms.txt | per-page updatedAt (2025-12 to 2026-06) |
| RouteLLM | https://github.com/lm-sys/RouteLLM, https://pypi.org/project/routellm/ | 0.2.0 released 2024-07-08 |
| SWE-rebench | https://swe-rebench.com/ | window 15/05/2026–01/07/2026 |
