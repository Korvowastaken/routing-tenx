# Memo: should we route our coding agent's model calls?

**To:** the engineering lead who owns the agent budget
**From:** Robel Yakob
**Date:** 12 December 2026
**Decision asked for:** whether to run Pi with the Routed Harness (configuration "Best") in place of Pi pinned to our strongest model (configuration "A").

## Recommendation

**Run a 20-task trial of the router before adopting it. Don't adopt it yet, and don't drop it.**

- On a 5-task pilot it matched the strongest model's results and cost about a third less at list price.
- But 5 tasks can't show that it is as good. Most of its saving came from one model tier and one tool, and both should be checked on their own.
- The trial costs about $10–15 at list price, or a few dollars actually paid. It answers the question in a day.

## What the pilot showed

These are 5 held-out SWE-rebench tasks, one run each, scored by hidden tests. The maintainers' own fix passes 4 of them here.

| | A: GPT-6.2 Sol | Best: router | B: DeepSeek V4.1 Flash |
|---|---|---|---|
| Tasks passed (of the 4 passable) | 2 | 2 (the same two) | 2 (the same two) |
| List cost per passed task | $0.50 | $0.31 (37% less) | $0.23 |
| Actually paid, all tasks | $0 (subscription) | $0.24 | $0.33 |
| Median agent time per task | 5.2 min | 3.2 min | 13.4 min |

Sources: [RESULTS.md](RESULTS.md) for the figures, [CLAIMS.md](CLAIMS.md) for what each one supports.

**Three walkthroughs.**

1. **copier-2646: the router at its best.**
   - It opened on DeepSeek. On the second call, Jev judged the step "hard" with probability 0.47, above the 0.3 bar, so the router moved up to GPT-6.1 Terra and stayed there.
   - It passed in 3.2 minutes for $0.08 at list price. A passed in 11.3 minutes for $0.21.
   - Evidence: `traces/copier-org__copier-2646.jsonl`; switch row in RESULTS.md, "Switch economics".
2. **fusesoc-776: the router costing more.**
   - It climbed twice, to Terra and then to Sol at Jev probability 0.93, and made 28 calls.
   - A solved it in 15 calls. Best cost $0.20 against A's $0.15.
   - On a short task, starting cheap and climbing costs more than starting strong. The policy has no rule for that, and I didn't add one after seeing this result, because the held-out tasks aren't for tuning.
   - Evidence: `traces/olofk__fusesoc-776_interface.jsonl`.
3. **pyinfra-1679: a failure routing didn't cause.**
   - Best and A failed the same hidden test for the same reason. The test also wants a timeout on the jump host's own connection, which the task never asks for.
   - Best spent $0.03 on its attempt and A spent $0.12.
   - B never got that far: its search of the whole disk ran until the 50-minute limit.
   - Evidence: FAILURES.md, section 2.

## What to watch before relying on it

- **Most of Best's work ran on the middle tier.** 55 of 92 calls went to Terra. A trial should include a run pinned to Terra. If Terra alone matches Best, the router adds little but complexity.
- **Sub-tasks were most of the bill.** The 4 delegated sub-tasks were 93% of what Best actually paid. A trial should include Best with the delegate tool turned off.
- **The safety rules haven't met a real task.** No task touched a protected path (`payments/`, `auth/`), and none came near the $3 ceiling. Review after the run found four edge-case defects in these rules (KNOWN_GAPS.md), none of which was triggered here.
- **Our sandbox leaked twice.**
  - The code-host block stayed on during grading and failed one task's tests. That is fixed, and the task was rerun.
  - The cheap model also found a proxy around the block.
  - A trial should block egress at the network level, not in `/etc/hosts`.

## Next step

**The trial:** 20 fresh tasks, one run each, in four configurations: A, Best, Terra pinned, and Best without delegation, all under network-level egress blocking.

**Decide this way:**
- **Adopt** Best if it passes at least as many tasks as A and costs at least 25% less per passed task at list price.
- **Pin to Terra instead** if Terra alone does as well as Best at a lower cost.
- **Otherwise keep A.**

CLAIMS.md gives my probabilities for these outcomes.
