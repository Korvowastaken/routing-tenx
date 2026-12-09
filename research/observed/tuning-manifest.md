# Tuning, smoke and rehearsal runs: manifest

Generated from `jobs/` (Harbor job output, not committed) by `research/observed/tuning_manifest.py`.
One row per Pi session. `cached` = calls with `cacheRead > 0`; `first-call misses` = a provider's first call in the session with `cacheRead 0`.

| Job | Calls | Largest context (tokens) | Compactions | OpenRouter calls / cached / first-call misses | Codex calls / cached / first-call misses |
|---|---|---|---|---|---|
| best-v9-markdownify-200 | 15 | 16,632 | 0 | 7/7/0 | 8/6/1 |
| rehearse-A-Colin-b__httpx_auth-105 | 27 | 34,074 | 0 | - | 27/25/1 |
| rehearse-A-Delgan__loguru-1306 | 11 | 12,574 | 0 | - | 11/9/1 |
| rehearse-A-fabfuel__circuitbreaker-67 | 10 | 10,802 | 0 | - | 10/6/1 |
| rehearse-B-Colin-b__httpx_auth-105 | 18 | 26,476 | 0 | 18/16/1 | - |
| rehearse-B-Delgan__loguru-1306-r2 | 20 | 28,308 | 0 | 20/20/0 | - |
| rehearse-B-fabfuel__circuitbreaker-67 | 13 | 14,716 | 0 | 13/13/0 | - |
| rehearse-Best-Colin-b__httpx_auth-105 | 35 | 42,180 | 0 | 16/16/0 | 19/18/1 |
| rehearse-Best-Delgan__loguru-1306 | 11 | 20,110 | 0 | 5/4/1 | 6/5/1 |
| smoke-A-markdownify-200 | 14 | 12,189 | 0 | - | 14/10/1 |
| smoke-B-markdownify-200-r2 | 28 | 24,375 | 0 | 28/27/1 | - |
| smoke-Best-markdownify-200 | 12 | 12,429 | 0 | - | 12/8/1 |
| tune-A-isort-2491 | 26 | 27,673 | 0 | - | 26/24/1 |
| tune-B-black-4952 | 24 | 16,660 | 0 | 24/24/0 | - |
| tune-B-isort-2491 | 71 | 67,594 | 0 | 71/71/0 | - |
| tune-Best-black-4952 | 33 | 19,502 | 0 | 23/21/1 | 10/9/1 |
| tune-Best-isort-2491 | 40 | 40,827 | 0 | 11/11/0 | 29/26/1 |
| tune-BestD-black-4952 | 25 | 14,505 | 0 | 8/7/1 | 17/13/1 |
| tune-BestD2-isort-2491 | 39 | 33,029 | 0 | 7/5/1 | 32/30/1 |

## Route traces (Best runs)

| Job | `plugin_loaded` policyPath | Decisions | Decisions with non-null `floorTier` |
|---|---|---|---|
| best-v9-markdownify-200 | /installed-agent/routed-harness/policy.yaml | 15 | 0 |
| rehearse-Best-Colin-b__httpx_auth-105 | /installed-agent/routed-harness/policy.yaml | 35 | 0 |
| rehearse-Best-Delgan__loguru-1306 | /installed-agent/routed-harness/policy.yaml | 11 | 0 |
| smoke-Best-markdownify-200 | /installed-agent/routed-harness/policy.yaml | 12 | 0 |
| tune-Best-black-4952 | /installed-agent/routed-harness/policy.yaml | 33 | 0 |
| tune-Best-isort-2491 | /installed-agent/routed-harness/policy.yaml | 40 | 0 |
| tune-BestD-black-4952 | /installed-agent/routed-harness/policy.yaml | 25 | 0 |
| tune-BestD2-isort-2491 | /installed-agent/routed-harness/policy.yaml | 39 | 0 |

## Totals

- Pi sessions: 19; compactions: 0; largest context: 67,594 tokens.
- openai-codex: 221 calls, 189 with cache reads, 32 without (13 of them a session's first call on that provider).
- openrouter: 251 calls, 242 with cache reads, 9 without (6 of them a session's first call on that provider).
- Route decisions: 210; with non-null `floorTier`: 0.
