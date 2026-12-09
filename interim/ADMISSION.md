# Admission

What Sim Hours returned for the world and each scenario, through the project's MCP connection. The files are in `world/`; ids and hashes are in `world/README.md`.

## Summary

| Item | Version | Hash | Saved | Admission (the project's Check) |
|---|---|---|---|---|
| World `software/routed-harness` | 0.2.2 | `sha256:5020c9d5…b8a21a` | yes | checklist: compiles, in domain, observed through `agent-spend-dashboard`, 14 of 6 components |
| S1 `s1-floor-after-compaction` | 0.2.2 | `sha256:d748ba2b…7357f2` | yes | **admitted**: all six checks passed (report `01a25b57-7f2c-771b-94dc-b36f1c9ff8e9`, 9 Dec 15:06 UTC) |
| S2 `s2-floor-from-image` | 0.1.1 | `sha256:e533bd0c…ecbcf4` | yes | **admitted**: all six checks passed (report `01a25b5a-7a6c-77d5-bc17-049b1e8bf69e`, 9 Dec 15:09 UTC) |
| S3 `s3-usage-shape` | 0.2.1 | `sha256:eaad5bdd…a80128` | yes | **admitted**: all six checks passed (report `01a25b5c-3831-7734-8f5c-e0d8024da38c`, 9 Dec 15:11 UTC) |
| Old S2 `s2-prefix-changed` (replaced) | 0.2.0 | `sha256:c58d6b57…bc12cb` | yes | failed: `oracle_did_not_repair` (report `01a25a9b-184c-7153-9d32-70a9f3366ca7`, 9 Dec 11:40 UTC) |

Earlier admitted versions, on world 0.2.1:
- S3 0.2.0, admitted 10:27 UTC;
- S1 0.2.1, admitted 12:27 UTC;
- S2 0.1.0, admitted 13:10 UTC.

World 0.2.2 added in-world source citations and a change and incident log, so the three incidents were re-saved against it and passed again. See `world/README.md`, "World 0.2.2".

The project page is green: 3 of 3 scenarios admitted, 3 sealed halves complete, and the world checklist passes.

## What changed after the first run

The first versions (world 0.2.0, S1 0.1.0, S2 0.1.0, S3 0.1.1) all failed Admission on 8 December with the same four reasons:

| Check | Code | Cause | Fix in the current versions |
|---|---|---|---|
| Oracle 5×, no-op no drift | `no_symptom_checks` | The answer keys had no fix checks, so Admission could not observe the symptom or confirm a healthy run stays healthy | Each scenario has a `component_state` fix check: S1 and S2 `routed-harness` `derive.floor eq 3`, S3 `model-providers` `derive.version eq v1` |
| Baselines fail | `baselines_not_runnable (agents_not_allowed)` | `ai_modes: [none]` kept the baseline agents out | `ai_modes: [none, mcp_agent]` |
| Leakage | `sealed_string_in_tool_result` | Reported alongside the two above | Cleared with them; S3 passed leakage with no other change |

Simulating the world also turned up two router settings in world 0.2.0 that would have hidden S1's symptom even with a fix check:
- `policy_field: context_paths`. The plugin starts by reading `policy.floor`, so the floor was 0 in a healthy world. World 0.2.1 uses `floor`.
- `default_tier: 3` sent every call to the premium model whatever the floor. World 0.2.1 uses `default_tier: 1`, so quiet work steps down to cheap and protected work depends on the floor.

`world_simulate` with S1's fault at minute 15 now shows:
- the routing dashboard going from `floor for review, plan: tier 3` to `tier 0`;
- the `below_floor` metric climbing from 0 to 118;
- review and plan answered by the premium model going from 50 of 50 to 0 of 47.

Repairs now use the components' own actions through `component.act`:
- S1's plugin hotfix calls `set_plugin_field` so the plugin reads the protected paths from where compaction left them.
- S2's setting change calls `set_plugin_field` so the plugin reads the floor from the field the image's policy file uses.
- S3 calls `pin_api_version` with `v1`.

## Why S2 was replaced

The first S2 with a fix check, `s2-prefix-changed` 0.2.0, failed on 9 December with `oracle_did_not_repair`: its fix check (`pi-sessions` `derive.cached_tokens gt 0`) still failed after the oracle's run. The other listed checks (no-op no drift, baselines fail, browser/headless match, leakage) had no reason of their own and followed from that one. The cause sits in the world's components:
- The task runner's `prompt_prefix_changed` fault sets the cached share to 0, and none of the runner's actions (`pause_processes`, `resume_processes`, `read_results`) sets it back.
- The image rollback acts on the `pi-box` unit, which has no state the simulator connects to the runner.
- A sealed fault cannot be given an end time. The compiler rejects `until`, `clear_at`, `end_at`, `recover_at`, `duration_ms` and similar fields.
- Only two faults in the world's components have a repairing action: the router's `policy_field_renamed` (`set_plugin_field`) and the provider's `usage_fields_renamed` (`pin_api_version`).

The new S2, `s2-floor-from-image`, keeps a Pi-side cause (the pi-box image's `copperline-context` 0.4 hands the plugin a policy file in another schema) and uses the router fault, which the setting change `set_plugin_field min_tier` repairs. `s2-prefix-changed` stays in the Sim Hours project as a failed draft; the project needs three admitted scenarios and allows up to ten.

## How it was checked

- `scenario_save_draft` compiles each version against the pinned world and saves only what compiles. All the current versions saved with no issues or warnings.
- `project_scenario_check` queues the Admission of the newest stored version; `project_scenario_check_status` reports it. This is the check the project page shows. The earlier `scenario_check` preview only answered `admission_busy` or `world_compile` and is not used.
