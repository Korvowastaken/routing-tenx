# Tuning, smoke and rehearsal runs: manifest

Generated from `jobs/` (Harbor job output, not committed) by `research/observed/tuning_manifest.py`, frozen at sessions started before 2026-12-09T16-17-58 UTC.
One row per Pi session. `cached` = calls with `cacheRead > 0`; `first-call misses` = a provider's first call in the session with `cacheRead 0`.

| Job | Session file | Calls | Largest reported input prompt (tokens) | Compactions | OpenRouter calls / cached / first-call misses | Codex calls / cached / first-call misses |
|---|---|---|---|---|---|---|
| best-v9-markdownify-200 | 2026-12-09T09-33-37-812Z | 15 | 16,632 | 0 | 7/7/0 | 8/6/1 |
| rehearse-A-Colin-b__httpx_auth-105 | 2026-12-09T15-28-28-542Z | 27 | 34,074 | 0 | - | 27/25/1 |
| rehearse-A-Delgan__loguru-1306 | 2026-12-09T14-19-51-024Z | 11 | 12,574 | 0 | - | 11/9/1 |
| rehearse-A-fabfuel__circuitbreaker-67 | 2026-12-09T16-08-36-954Z | 10 | 10,802 | 0 | - | 10/6/1 |
| rehearse-B-Colin-b__httpx_auth-105 | 2026-12-09T15-43-19-087Z | 18 | 26,476 | 0 | 18/16/1 | - |
| rehearse-B-Delgan__loguru-1306-r2 | 2026-12-09T15-12-00-855Z | 20 | 28,308 | 0 | 20/20/0 | - |
| rehearse-B-fabfuel__circuitbreaker-67 | 2026-12-09T16-14-08-900Z | 13 | 14,716 | 0 | 13/13/0 | - |
| rehearse-Best-Colin-b__httpx_auth-105 | 2026-12-09T15-48-48-755Z | 35 | 42,180 | 0 | 16/16/0 | 19/18/1 |
| rehearse-Best-Delgan__loguru-1306 | 2026-12-09T15-18-03-445Z | 11 | 20,110 | 0 | 5/4/1 | 6/5/1 |
| smoke-A-markdownify-200 | 2026-12-08T16-59-37-901Z | 14 | 12,189 | 0 | - | 14/10/1 |
| smoke-B-markdownify-200-r2 | 2026-12-08T16-39-47-579Z | 28 | 24,375 | 0 | 28/27/1 | - |
| smoke-Best-markdownify-200 | 2026-12-09T08-37-24-043Z | 12 | 12,429 | 0 | - | 12/8/1 |
| tune-A-isort-2491 | 2026-12-09T10-18-45-276Z | 26 | 27,673 | 0 | - | 26/24/1 |
| tune-B-black-4952 | 2026-12-09T09-38-48-347Z | 24 | 16,660 | 0 | 24/24/0 | - |
| tune-B-isort-2491 | 2026-12-09T09-52-30-982Z | 71 | 67,594 | 0 | 71/71/0 | - |
| tune-Best-black-4952 | 2026-12-09T09-44-17-201Z | 33 | 19,502 | 0 | 23/21/1 | 10/9/1 |
| tune-Best-isort-2491 | 2026-12-09T10-05-37-554Z | 40 | 40,827 | 0 | 11/11/0 | 29/26/1 |
| tune-BestD-black-4952 | 2026-12-09T11-42-33-406Z | 25 | 14,505 | 0 | 8/7/1 | 17/13/1 |
| tune-BestD2-isort-2491 | 2026-12-09T11-54-05-465Z | 39 | 33,029 | 0 | 7/5/1 | 32/30/1 |

## Route traces (Best runs)

| Job | `plugin_loaded` records | policyPath(s) | Decisions | Decisions with non-null `floorTier` |
|---|---|---|---|---|
| best-v9-markdownify-200 | 1 | /installed-agent/routed-harness/policy.yaml | 15 | 0 |
| rehearse-Best-Colin-b__httpx_auth-105 | 1 | /installed-agent/routed-harness/policy.yaml | 35 | 0 |
| rehearse-Best-Delgan__loguru-1306 | 1 | /installed-agent/routed-harness/policy.yaml | 11 | 0 |
| smoke-Best-markdownify-200 | 1 | /installed-agent/routed-harness/policy.yaml | 12 | 0 |
| tune-Best-black-4952 | 1 | /installed-agent/routed-harness/policy.yaml | 33 | 0 |
| tune-Best-isort-2491 | 1 | /installed-agent/routed-harness/policy.yaml | 40 | 0 |
| tune-BestD-black-4952 | 1 | /installed-agent/routed-harness/policy.yaml | 25 | 0 |
| tune-BestD2-isort-2491 | 1 | /installed-agent/routed-harness/policy.yaml | 39 | 0 |

## Totals

- Pi sessions: 19; compactions: 0; largest reported input prompt (input + cacheRead + cacheWrite): 67,594 tokens.
- openai-codex: 221 calls, 189 with cache reads, 32 without (13 of them a session's first call on that provider).
- openrouter: 251 calls, 242 with cache reads, 9 without (6 of them a session's first call on that provider).
- Route decisions: 210; with non-null `floorTier`: 0.
- Lines skipped as invalid JSON: 0.
- Failed or missing attempts: a Harbor trial with no Pi session file does not appear above; two jobs have no Pi session file and are excluded: rehearse-B-Delgan__loguru-1306 and smoke-B-markdownify-200 (both failed in setup before Pi started, one on an nvm install error and one on a container lookup error, and were rerun as -r2).
