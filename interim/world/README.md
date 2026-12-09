# Sim Hours world and scenarios

The files in this folder are the ones saved to Sim Hours (TRP2 Week 1 project) on 8 December 2026 and revised on 9 December 2026 after the first admission run.

| Item | Sim Hours id | Version | Hash |
|---|---|---|---|
| World | `software/routed-harness` | 0.2.1 | `sha256:e6f5b93202edc19e3955beb33ffd958fda9787b304a6c819a9099fba7a6a1938` |
| S1, plugin: The floor that forgot payments | `s1-floor-after-compaction` | 0.2.1 | `sha256:a3bf13d7afd1f59c129f440f4a1759433fbd3cb6c5740b4de297e2d558c745b3` |
| S2, Pi extension: The cache that stopped matching | `s2-prefix-changed` | 0.2.0 | `sha256:c58d6b572bae8fa67174bdf981d297f9009d288d0b113940aa361e145bbc12cb` |
| S3, provider: The cache that vanished from the bill | `s3-usage-shape` | 0.2.0 | `sha256:9819bca67ab7d65456707cdd48556e002e54af41e59c075e5b1cedb77c4cd507` |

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
  - S1 uses `policy_field_renamed`: in the plugin the input the floor is computed from (`pathsTouched`, rebuilt from the compacted context) stops holding the protected paths, so the plugin applies floor 0. The simulator models this as the field the plugin reads no longer holding the floor; its dashboard says `plugin reads policy.floor`, and the hotfix's audit line names the simulator's field (`min_tier`), not the summary's file lists.
  - S2 uses `prompt_prefix_changed`: a per-request value at the top of the prompt. In Pi 1.8.0 this needs a `context_with_system` hook; `before_agent_start` alone would not miss every call.
  - S3 uses `usage_fields_renamed`: the provider's usage moves to the other field names (`cache_read_tokens` vs `cached_tokens`), and the meter reads only one.
- Traffic is uniform (8 processes, 4 calls a minute each); real Pi sessions are bursty and long.
- The plugin's per-call decision records are described in the docs and personas, not generated as evidence; the simulated evidence is the components' dashboards, metrics and logs.
- Repairs are component actions where the component has one: S1's plugin hotfix makes the plugin read the protected paths from where they now are (`set_plugin_field`), and S3 pins the provider account to API v1 (`pin_api_version`). The task runner has no action that restores the prompt cache, so S2's fix check only watches the symptom and its rubric gives no points for fixing.
- World 0.2.1 changed two router settings so a lost floor shows at all: the plugin now reads `policy.floor` (0.2.0 named a field the plugin never read, so the floor was 0 from the start) and quiet work starts on the cheap tier (`default_tier: 1`; with tier 3 every call was premium whatever the floor).
