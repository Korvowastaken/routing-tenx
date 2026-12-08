# Sim Hours world and scenarios

The files in this folder are the ones saved to Sim Hours (TRP2 Week 1 project) on 8 December 2026.

| Item | Sim Hours id | Version | Hash |
|---|---|---|---|
| World | `software/routed-harness` | 0.2.0 | `sha256:e94a93a8e0ef6dd84f9645c79c4e0aff85a50cd68a78545d17f3d488f49a8db1` |
| S1, plugin: The floor that forgot payments | `s1-floor-after-compaction` | 0.1.0 | `sha256:42d7ed1b91495b25f43b9b90b22987b4757d4ed5e921def45f90cd51507f7ec6` |
| S2, Pi extension: The cache that stopped matching | `s2-prefix-changed` | 0.1.0 | `sha256:2e784301e25d806c6bc572350d09c35d29a5f3e038adaf4c5585683278cdc236` |
| S3, provider: The cache that vanished from the bill | `s3-usage-shape` | 0.1.1 | `sha256:21a10814b7da363dd5e16d77ebe4684abde720f74d31910a96d41be7e0d405f4` |

Each scenario folder holds the public half (`scenario.yaml`), the sealed half (`sealed.yaml`: fault, root cause, milestones, decoys, unsafe actions) and the rubric (`rubric.yaml`). The world is a world v2 (`world.yaml`); Sim Hours stores it as JSON, the content is the same.

## How the world maps to Copperline

| Component | Sim Hours part | Stands for |
|---|---|---|
| `pi-sessions` | `software/task-runner@1.0.0` | Engineers' Pi 1.8.0 sessions in the pi-box container. Task paths `review`/`plan` stand for work on protected paths (payments/, auth/, billing/, crypto/); `summarize` for everything else. |
| `routed-harness` | `software/model-router@1.0.0` | The plugin's virtual model `router/auto`. Tier 3 = strong (`openai-codex/gpt-6.2-sol`), tier 1 = cheap (`openrouter/deepseek/deepseek-v4.1-flash`). The floor is policy.yaml's floors list. |
| `model-providers` | `software/llm-provider@1.0.0` | The Codex backend (ChatGPT Business login) and OpenRouter, prices from `prices.yaml` in cents per million tokens. |
| `agent-spend` | `software/usage-meter@1.0.0` | FinOps' Agent Spend meter, reading provider usage records. |
| `routelog`, `receipts`, `agent-spend-dashboard` | units | The plugin's JSONL decision/usage traces, per-session receipts and the spend dashboard. |
| `pi-box`, `plugin-release` | units | The dev container image (with `copperline-context`) and the plugin's release channel; they carry the scenarios' fix and the tempting wrong moves. |
| `agent-eval`, `ci`, `openrouter-account`, `agent-tooling`, `platform-docs` | units | Nightly Harbor eval, GitHub Actions, the OpenRouter account, the #agent-tooling channel, and docs (owners, POLICY.md, prices, pi-box notes). |

## Where the world simplifies

- Sim Hours can only plant the faults its published components declare, so each scenario uses the nearest declared fault and says so in `../SOURCES.md` ("Sim fault"):
  - S1 uses `policy_field_renamed`: in the plugin the field the floor reads (`pathsTouched`, rebuilt from the compacted context) stops holding the protected paths; the simulator models this as the floor field the plugin reads no longer holding the floor.
  - S2 uses `prompt_prefix_changed`: a per-request value at the top of the prompt. In Pi 1.8.0 this needs a `context_with_system` hook; `before_agent_start` alone would not miss every call.
  - S3 uses `usage_fields_renamed`: the provider's usage moves to the other field names (`cache_read_tokens` vs `cached_tokens`), and the meter reads only one.
- Traffic is uniform (8 processes, 4 calls a minute each); real Pi sessions are bursty and long.
- The plugin's per-call decision records are described in the docs and personas, not generated as evidence; the simulated evidence is the components' dashboards, metrics and logs.
- Fixes that need a code change (a sticky floor in router state, a meter that reads both field names) have no action in the simulator; the actions offered are the image rollback, container restart and plugin rollback.
