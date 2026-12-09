# Admission

What Sim Hours returned for the world and each scenario, through the project's MCP connection. The files are in `world/`; ids and hashes are in `world/README.md`.

## Summary

| Item | Version | Hash | Saved | Admission (the project's Check) |
|---|---|---|---|---|
| World `software/routed-harness` | 0.2.1 | `sha256:e6f5b932…a1938` | yes | checklist: compiles, in domain, observed through `agent-spend-dashboard`, 14 of 6 components |
| S1 `s1-floor-after-compaction` | 0.2.1 | `sha256:a3bf13d7…c745b3` | yes | queued (job `cd5a91eb`), result pending |
| S2 `s2-prefix-changed` | 0.2.0 | `sha256:c58d6b57…bc12cb` | yes | queued (job `50e7ea91`), result pending |
| S3 `s3-usage-shape` | 0.2.0 | `sha256:9819bca6…4cd507` | yes | **admitted**: all six checks passed (report `01a25a57-d9b7-71a6-a0d3-7a60159b5498`, 9 Dec 10:27 UTC) |

## What changed after the first run

The first versions (world 0.2.0, S1 0.1.0, S2 0.1.0, S3 0.1.1) all failed Admission on 8 December with the same four reasons:

| Check | Code | Cause | Fix in the current versions |
|---|---|---|---|
| Oracle 5×, no-op no drift | `no_symptom_checks` | The answer keys had no fix checks, so Admission could not observe the symptom or confirm a healthy run stays healthy | Each scenario has a `component_state` fix check: S1 `routed-harness` `derive.floor eq 3`, S2 `pi-sessions` `derive.cached_tokens gt 0`, S3 `model-providers` `derive.version eq v1` |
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
- S3 calls `pin_api_version` with `v1`.

The task runner has no action that restores the prompt cache. S2's fix check therefore only observes the symptom, the oracle's image rollback is what the team would do, and `weights.fixed` is 0.

## How it was checked

- `scenario_save_draft` compiles each version against the pinned world and saves only what compiles. All three saved with no issues or warnings.
- `project_scenario_check` queues the Admission of the newest stored version; `project_scenario_check_status` reports it. This is the check the project page shows. The earlier `scenario_check` preview only answered `admission_busy` or `world_compile` and is not used.
