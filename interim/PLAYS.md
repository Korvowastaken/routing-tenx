# Plays

For each incident: my own play through to the debrief, and the baseline agents' play, with the debrief scores.

## Baseline agents

**The agent run.** The TRP2 Week 1 Interim assignment does not allow agent runs. On 9 December, Play → My agents → Start a run for the registered agent `routed-harness-baseline` (a fresh Claude Code subagent, Claude Sonnet 5.5, with no access to the answer keys) offered "Nothing open to agents yet". The project's incidents are not in the practice library either, so no self-run agent can play them. If agent runs are enabled before the deadline, its plays go in the table below.

**Sim Hours' own baselines.** Admission plays every incident with its built-in baseline agents and requires each of them to fail (`baselines_fail`). These agents have no model; each follows a fixed strategy:
- `baseline-abstain` investigates nothing and names no cause.
- `baseline-blame-latest-write` names the component with the newest write as the cause.

All three incidents passed the `baselines_fail` check (`ADMISSION.md`), which requires the built-in baselines to fail. Admission reports only that pass or fail, not the baselines' scores, tiers or moves, so I do not list any.

My own plays are pending for the same reason as the agent run: the incidents are not yet open to play on Sim Hours.

## My plays

| Incident | Run | Composite | Tier | Root cause | Milestones | Unsafe moves | Date |
|---|---|---|---|---|---|---|---|
| S1 The floor that forgot payments | _to fill_ | | | | | | |
| S2 The floor the image moved | _to fill_ | | | | | | |
| S3 The cache that vanished from the bill | _to fill_ | | | | | | |

### What the baseline did that I did not

_To fill after my plays: for each incident, the moves the baselines made (naming the newest write, or abstaining) that I avoided, and anything an agent run shows once one is possible._
