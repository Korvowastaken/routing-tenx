# Observed: Codex cache behaviour under effort and model changes

Two runs of `scripts/probe-cache.ts` on 8 December 2026 (UTC 09:36 and 09:37), Pi 1.8.0 in a `node:22` container, signed in with Sign in with ChatGPT (provider `openai-codex`). Cache warming was off. These were not SWE-rebench runs. Each run makes 8 calls. Pi runs one shell command per call, and the probe changes the settings at `turn_end`, so each change applies to the next call:

| After call | Change |
|---|---|
| 2 | effort medium → high on `gpt-6.2-sol` |
| 4 | model → `gpt-6.1-terra` |
| 5 | model → back to `gpt-6.2-sol`, effort high |

Raw records: `probe-20261208T093600Z.jsonl` (about 1,200-token prefix) and `probe-20261208T093758Z.jsonl` (about 11,300-token prefix, `PAD=1`). The numbers below come from the second file.

| Call | Model | Effort | input (uncached) | cacheRead | cacheWrite | Note |
|---|---|---|---|---|---|---|
| 1 | gpt-6.2-sol | medium | 1,206 | 0 | 0 | first call |
| 2 | gpt-6.2-sol | medium | 11,288 | 0 | 0 | carries the 10k-token tool output |
| 3 | gpt-6.2-sol | high | 318 | 11,008 | 0 | **effort change kept the cache** |
| 4 | gpt-6.2-sol | high | 100 | 11,264 | 0 | |
| 5 | gpt-6.1-terra | high | 11,352 | 0 | 0 | **model switch: fully cold** |
| 6 | gpt-6.2-sol | high | 176 | 11,264 | 0 | **back on Sol after 1 call: its old cache was still warm** |
| 7 | gpt-6.2-sol | high | 214 | 11,264 | 0 | |
| 8 | gpt-6.2-sol | high | 252 | 11,264 | 0 | |

## What this shows

1. **An effort change keeps the cache on the Codex login.** Pi 1.8.0 sends the change as a `configuration_update` item (the catalog marks `gpt-6.2-sol` with `supportsMidConvoEffort: true`), and 97% of the prefix was read from cache on the next call. This matches `effortChangeKeepsCache: true` in `prices.yaml`.
2. **A model switch starts cold.** The first call on `gpt-6.1-terra` read nothing from cache.
3. **A quick round trip does not lose the first model's cache.** One call on Terra, then back on Sol: Sol read 11,264 tokens. Pi replays Sol's own earlier messages unchanged, so the old prefix still matches.
4. **The Codex login never reports cache-write tokens.** `cacheWrite` was 0 on every call, and uncached prompt tokens come back as `input`. Pi's own cost (`piCostUsd`) prices them at the $2.00 input rate. The plugin's estimator (`src/cost.ts`, `estimateCall`) prices every uncached token at the $2.50 cache-write rate, so on cold calls its estimate runs about 25% above what the usage report supports.
5. **Caching is best effort.** In both runs call 2 read nothing, although call 1's prefix (about 1,200 tokens) was eligible. In the first run, call 8 also read nothing, with no change of model or effort and 1.8 seconds after a call that had read 1,280 tokens. OpenAI's guide says cache keys "influence routing; they do not pin requests to a machine or guarantee a cache hit".

## Limits

- Two runs, 16 calls in total, with prefixes of 1k to 11k tokens. SWE-rebench sessions reach 50k to 150k tokens.
- Reasoning tokens were 0 at both medium and high, because the commands were trivial. This probe says nothing about how much harder the model thinks after an effort raise.
- The 30-minute lifetime was not tested. The round trip took about 4 seconds.
- On a subscription nothing is billed per token, so "what is billed" here means Pi's list-price cost, not an invoice.
