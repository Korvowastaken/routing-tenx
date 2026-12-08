# Admission

What Sim Hours returned for the world and each scenario on 8 December 2026, through the project's MCP connection. The files are in `world/`; ids and hashes are in `world/README.md`.

## Summary

| Item | Version | Hash | Saved as draft | Compile and lint (on save) | Import & check (Admission) |
|---|---|---|---|---|---|
| World `software/routed-harness` | 0.2.0 | `sha256:e94a93a8…a8db1` | yes | `world_validate`: ok, 0 issues, every pinned component published | see below |
| S1 `s1-floor-after-compaction` | 0.1.0 | `sha256:42d7ed1b…07f7ec6` | yes | passed, 0 warnings | not yet confirmed |
| S2 `s2-prefix-changed` | 0.1.0 | `sha256:2e784301…cdc236` | yes | passed, 0 warnings | not yet confirmed |
| S3 `s3-usage-shape` | 0.1.1 | `sha256:21a10814…d405f4` | yes | passed, 0 warnings | not yet confirmed |

## Details

- **Save-time checks.** `scenario_save_draft` compiles the public and sealed halves and the rubric against the pinned world and refuses anything that does not compile. Each scenario above was saved (`saved: true`, no issues). The checks it ran include: brief fields and times, one `solver.page` beat, persona cards (`background`, `normal`, timed `saw`, `knows`), facts inside each persona's knowledge scope, evidence titles and generators (`component.observations`, `kb.doc`), action effects on modelled components, fault hooks declared by the target component, and decoy and unsafe-action references. An earlier S3 draft (0.1.0, `sha256:31286822…fef4b`) saved with two `persona_card_thin` warnings; 0.1.1 fixes them.
- **Import & check.** `scenario_check` runs the full Admission (Oracle 5x, no-op no drift, baselines fail). On this connection it answered `admission_busy` on almost every call through the afternoon of 8 December. The one call that ran (S3 against world 0.1.0) returned `compiles: false`, `world_compile: 1 world issue(s)`, with no report. The same world passes `world_validate` with every pin published and saves cleanly, so the issue looks like the check path not compiling an unpublished world v2 draft. The Admission result for each scenario is therefore still to be read from the project page.
- **Diagnostic evidence.** Each scenario lists, as diagnostic, evidence generated from the component the fault changes, so it reads differently from a healthy world:
  - S1: the routing dashboard (floor drops to 0, floor-path tasks routed under tier 3) and the Pi sessions dashboard (review/plan answered by the premium model falls).
  - S2: the Agent Spend meter (cached input share falls to 0%, spend jumps).
  - S3: the Agent Spend meter (cached share 0%, spend up) and the provider status page (API version v2).

## To finish on the site

1. Open the Week 1 project on https://simhours.10academy.org/practice/play.
2. Run Import & check (or the project checklist) on the three scenarios and the world, and copy each result into the table above.
3. Submit from the project page.
