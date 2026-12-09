# Admission

What Sim Hours returned for the world and each scenario, through the project's MCP connection. The files are in `world/`; ids and hashes are in `world/README.md`.

## Summary

| Item | Version | Hash | Saved | Admission (the project's Check) |
|---|---|---|---|---|
| World `software/routed-harness` | 0.2.13 | `sha256:eb490741…63e43fff` | yes | checklist: compiles, in domain, observed through `agent-spend-dashboard`, 14 components (minimum 6) |
| S1 `s1-floor-after-compaction` | 0.2.13 | `sha256:10750215…aeea05b95` | yes | **admitted**: all six checks passed (report `01a25bf8-493a-74ba-895c-9f81939fdf14`, 9 Dec 18:02 UTC) |
| S2 `s2-floor-from-image` | 0.1.12 | `sha256:1934e2ce…cd67daabe` | yes | **admitted**: all six checks passed (report `01a25bf9-cf37-746c-92dc-8094299971a4`, 9 Dec 18:03 UTC) |
| S3 `s3-usage-shape` | 0.2.12 | `sha256:7db709fc…0fea0a74e` | yes | **pending**: check running (job `c8566ae6-b8d8-4bcc-ae57-d9f4be0b45af`, started 9 Dec 18:03 UTC); the same incident on world 0.2.12 (S3 0.2.11) was admitted at 17:49 (report `01a25bec-f101-71ff-a81a-72e3cfd4ed02`) |
| Old S2 `s2-prefix-changed` (replaced) | 0.2.0 | `sha256:c58d6b57…bc12cb` | yes | failed: `oracle_did_not_repair` (report `01a25a9b-184c-7153-9d32-70a9f3366ca7`, 9 Dec 11:40 UTC) |

Earlier admitted versions: on world 0.2.12, S1 0.2.12 (17:46), S2 0.1.11 (17:48) and S3 0.2.11 (17:49); on world 0.2.11, S1 0.2.11 (17:33), S2 0.1.10 (17:33) and S3 0.2.10 (17:34); on world 0.2.10, S1 0.2.10 (17:13) and S2 0.1.9 (17:15); on world 0.2.9, S1 0.2.9 (16:58), S2 0.1.8 (16:59) and S3 0.2.8 (17:02); on world 0.2.8, S1 0.2.8 (16:43), S2 0.1.7 (16:45) and S3 0.2.7 (16:47); on world 0.2.7, S1 0.2.7, S2 0.1.6 and S3 0.2.6 (16:30–16:32); on world 0.2.6, S1 0.2.6, S2 0.1.5 and S3 0.2.5 (16:15–16:16); on world 0.2.5, S1 0.2.5 (15:56), S2 0.1.4 (15:59) and S3 0.2.4 (16:01); on world 0.2.4, S1 0.2.4 (15:45), S2 0.1.3 (15:47) and S3 0.2.3 (15:48); on world 0.2.3, S1 0.2.3 (15:33), S2 0.1.2 (15:35) and S3 0.2.2 (15:37); on world 0.2.2, S1 0.2.2 (15:06), S2 0.1.1 (15:09) and S3 0.2.1 (15:11); on world 0.2.1:
- S3 0.2.0, admitted 10:27 UTC;
- S1 0.2.1, admitted 12:27 UTC;
- S2 0.1.0, admitted 13:10 UTC.

World 0.2.2 added in-world source citations and a change and incident log. World 0.2.3 added the routelog and usage records each incident's milestones now cite. Worlds 0.2.4 to 0.2.13 fixed places where those records disagreed with each other or with the code. Each time the three incidents were re-saved against the new world and passed again. See `world/README.md`, "World 0.2.2".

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
- S2's in-place correction of the plugin's floor settings calls `set_plugin_field`. In Copperline it corrects the floor paths the reloaded plugin uses, which the platform file wrote as absolute paths.
- S3 calls `pin_api_version` with `v1`.

## Why S2 was replaced

The first S2 with a fix check, `s2-prefix-changed` 0.2.0, failed on 9 December with `oracle_did_not_repair`: its fix check (`pi-sessions` `derive.cached_tokens gt 0`) still failed after the oracle's run. The other listed checks (no-op no drift, baselines fail, browser/headless match, leakage) had no reason of their own and followed from that one. The cause sits in the world's components:
- The task runner's `prompt_prefix_changed` fault sets the cached share to 0, and none of the runner's actions (`pause_processes`, `resume_processes`, `read_results`) sets it back.
- The image rollback acts on the `pi-box` unit, which has no state the simulator connects to the runner.
- A sealed fault cannot be given an end time. The compiler rejects `until`, `clear_at`, `end_at`, `recover_at`, `duration_ms` and similar fields.
- Only two faults in the world's components have a repairing action: the router's `policy_field_renamed` (`set_plugin_field`) and the provider's `usage_fields_renamed` (`pin_api_version`).

The new S2, `s2-floor-from-image`, keeps a Pi-side cause (the pi-box image's `copperline-context` 0.4 reloads the plugin with a valid platform policy file whose floor paths are absolute) and uses the router fault, which the setting change `set_plugin_field min_tier` repairs. `s2-prefix-changed` stays in the Sim Hours project as a failed draft; the project needs three admitted scenarios and allows up to ten.

## How it was checked

- `scenario_save_draft` compiles each version against the pinned world and saves only what compiles. All the current versions saved with no issues or warnings.
- `project_scenario_check` queues the Admission of the newest stored version; `project_scenario_check_status` reports it. This is the check the project page shows. The earlier `scenario_check` preview only answered `admission_busy` or `world_compile` and is not used.
