# Tuning, smoke and rehearsal runs: manifest

Rebuilt from `tuning-extract.jsonl` (committed; one line per Pi session, extracted from Harbor's uncommitted `jobs/` and frozen at sessions started before 2026-12-09T16-17-58 UTC) by `research/observed/tuning_manifest.py report`.
Counts are what Pi reported: "positive" = calls with `cacheRead > 0`, "zero" = calls with `cacheRead` 0. A zero report alone shows neither a cache miss nor a schema change.

| Job | Session | Calls | Largest reported input prompt (tokens) | Compactions | OpenRouter calls / positive / first-call zero | Codex calls / positive / first-call zero |
|---|---|---|---|---|---|---|
| best-v9-markdownify-200 | 01a25a26-bc92 | 15 | 16,632 | 0 | 7/7/0 | 8/6/1 |
| rehearse-A-Colin-b__httpx_auth-105 | 01a25b6b-9b7a | 27 | 34,074 | 0 | - | 27/25/1 |
| rehearse-A-Delgan__loguru-1306 | 01a25b2c-c76e | 11 | 12,574 | 0 | - | 11/9/1 |
| rehearse-A-fabfuel__circuitbreaker-67 | 01a25b90-5b56 | 10 | 10,802 | 0 | - | 10/6/1 |
| rehearse-B-Colin-b__httpx_auth-105 | 01a25b79-322c | 18 | 26,476 | 0 | 18/16/1 | - |
| rehearse-B-Delgan__loguru-1306-r2 | 01a25b5c-8956 | 20 | 28,308 | 0 | 20/20/0 | - |
| rehearse-B-fabfuel__circuitbreaker-67 | 01a25b95-6c03 | 13 | 14,716 | 0 | 13/13/0 | - |
| rehearse-Best-Colin-b__httpx_auth-105 | 01a25b7e-39f0 | 35 | 42,180 | 0 | 16/16/0 | 19/18/1 |
| rehearse-Best-Delgan__loguru-1306 | 01a25b62-11b2 | 11 | 20,110 | 0 | 5/4/1 | 6/5/1 |
| smoke-A-markdownify-200 | 01a25698-b42d | 14 | 12,189 | 0 | - | 14/10/1 |
| smoke-B-markdownify-200-r2 | 01a25686-8a79 | 28 | 24,375 | 0 | 28/27/1 | - |
| smoke-Best-markdownify-200 | 01a259f3-41c7 | 12 | 12,429 | 0 | - | 12/8/1 |
| tune-A-isort-2491 | 01a25a50-0c9b | 26 | 27,673 | 0 | - | 26/24/1 |
| tune-B-black-4952 | 01a25a2b-7999 | 24 | 16,660 | 0 | 24/24/0 | - |
| tune-B-isort-2491 | 01a25a38-0704 | 71 | 67,594 | 0 | 71/71/0 | - |
| tune-Best-black-4952 | 01a25a30-7e2f | 33 | 19,502 | 0 | 23/21/1 | 10/9/1 |
| tune-Best-isort-2491 | 01a25a44-0790 | 40 | 40,827 | 0 | 11/11/0 | 29/26/1 |
| tune-BestD-black-4952 | 01a25a9c-c5b8 | 25 | 14,505 | 0 | 8/7/1 | 17/13/1 |
| tune-BestD2-isort-2491 | 01a25aa7-5517 | 39 | 33,029 | 0 | 7/5/1 | 32/30/1 |

## Route traces (Best runs), joined by session id

| Job | Session | `plugin_loaded` records | policyPath(s) | Decisions | Decisions with non-null `floorTier` |
|---|---|---|---|---|---|
| best-v9-markdownify-200 | 01a25a26-bc92 | 1 | /installed-agent/routed-harness/policy.yaml | 15 | 0 |
| rehearse-Best-Colin-b__httpx_auth-105 | 01a25b7e-39f0 | 1 | /installed-agent/routed-harness/policy.yaml | 35 | 0 |
| rehearse-Best-Delgan__loguru-1306 | 01a25b62-11b2 | 1 | /installed-agent/routed-harness/policy.yaml | 11 | 0 |
| smoke-Best-markdownify-200 | 01a259f3-41c7 | 1 | /installed-agent/routed-harness/policy.yaml | 12 | 0 |
| tune-Best-black-4952 | 01a25a30-7e2f | 1 | /installed-agent/routed-harness/policy.yaml | 33 | 0 |
| tune-Best-isort-2491 | 01a25a44-0790 | 1 | /installed-agent/routed-harness/policy.yaml | 40 | 0 |
| tune-BestD-black-4952 | 01a25a9c-c5b8 | 1 | /installed-agent/routed-harness/policy.yaml | 25 | 0 |
| tune-BestD2-isort-2491 | 01a25aa7-5517 | 1 | /installed-agent/routed-harness/policy.yaml | 39 | 0 |

## Totals

- Pi sessions: 19; compactions: 0; largest reported input prompt (input + cacheRead + cacheWrite): 67,594 tokens.
- openai-codex: 221 calls; Pi reported positive cache reads on 189 and zero on 32 (13 of the zeros on a session's first call to that provider).
- openrouter: 251 calls; Pi reported positive cache reads on 242 and zero on 9 (6 of the zeros on a session's first call to that provider).
- Route traces: 8; `plugin_loaded` records: 8; decisions: 210; with non-null `floorTier`: 0.
- Excluded: rehearse-B-Delgan__loguru-1306 and smoke-B-markdownify-200 have no Pi session file (both failed in setup before Pi started, one on an nvm install error and one on a container lookup error) and were rerun as -r2.
