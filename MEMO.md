# Memo: should we route our coding agent's model calls?

**To:** the engineering lead who owns the agent budget
**From:** Robel Yakob
**Date:** 12 December 2026
**Decision asked for:** which configuration to run Pi in:
- the strongest model pinned (A);
- the cheapest model pinned (B);
- the Routed Harness (Best).

## Recommendation

**Don't adopt the router yet, and don't drop it. Run a 20-task trial first.**

- The 5-task pilot ties all three configurations on outcome.
- At list price, the router cost 37% less than A but 36% more than B.
- The pilot is too small to rank them, and the router's saving rests on one tier (Terra) and one tool (delegation) that should each be tested alone.
- The trial costs about $14 at list price, about $3 actually paid. With two trials at a time it takes about a day.

## What the pilot showed

These are 5 held-out SWE-rebench tasks, one run each, scored by hidden tests. The maintainers' own fix passes 4 of them here.

| | A: Sol pinned | B: DeepSeek pinned | Best: router |
|---|---|---|---|
| Tasks passed, of the 4 passable | 2 | 2 | 2 (all three passed the same two) |
| List cost per passed task | $0.50 | **$0.23** | $0.31 |
| Actually paid, all 5 tasks | **$0** (subscription) | $0.33 | $0.24 |
| Median agent time per task | 5.2 min | 13.4 min | **3.2 min** |
| Upstream fix retrieved during a run | none seen | **1 confirmed**: on ytmusicapi it read the upstream fix through a proxy | none seen |
| Tasks where it was the most expensive at list price | 4 of 5 | 0 of 5 | 1 of 5 (fusesoc) |

Sources: [RESULTS.md](RESULTS.md) for the figures, [CLAIMS.md](CLAIMS.md) for what each supports and how sure I am.

**How fragile this is.**
- If Best had failed one of its two passed tasks, its list cost per pass would double to $0.62, 25% above A.
- If A had failed one, A's cost per pass would double to $0.99.
- One task decides the ranking, so the pilot can't settle the cost question either.

## Three walkthroughs

1. **copier-2646: the router at its best.**
   - It opened on DeepSeek. On the second call, Jev judged the step hard with probability 0.47, above the 0.3 bar, so the router moved up to GPT-6.1 Terra and stayed there.
   - It passed in 3.2 minutes for $0.08 at list price. A passed in 11.3 minutes for $0.21.
   - Evidence: `traces/copier-org__copier-2646.jsonl`, and the switch row in RESULTS.md, "Switch economics".
2. **fusesoc-776: the router costing more.**
   - It climbed twice, to Terra and then to Sol at a Jev probability of 0.93, and made 28 calls.
   - A solved it in 15 calls. Best cost $0.20 against A's $0.15.
   - On a short task, starting cheap and climbing costs more than starting strong. The policy has no rule for that, and I didn't add one after seeing this result, because the held-out tasks aren't for tuning.
   - Evidence: `traces/olofk__fusesoc-776_interface.jsonl`.
3. **pyinfra-1679: a failure routing didn't cause.**
   - Best and A failed the same single hidden test: it also wants a timeout on the jump host's own connection, which the task never asks for. Same failure, same cost of being wrong; one run can't say more.
   - Best spent $0.03 on its attempt and A spent $0.12.
   - B never got that far: its search of the whole disk ran until the 50-minute limit.
   - Evidence: FAILURES.md, section 2.

## The options

| Option | Evidence so far | Pass rate | List cost per task | Paid per task | Risks |
|---|---|---|---|---|---|
| **A: Sol pinned** | Measured (5 tasks) | 2/4 passable | $0.20 | $0 while the subscription lasts | Most expensive at list price; subscription limits stop runs |
| **B: DeepSeek pinned** | Measured (5 tasks, 1 contaminated) | 2/4 passable | $0.09 | $0.07 | Slowest; ran an unbounded command; looks things up online when it can |
| **Best: router** | Measured (5 tasks) | 2/4 passable | $0.12 | $0.05 | Most of its spend is delegation; floors and ceiling untested on real tasks |
| **Terra pinned** | Not run; Terra did 55 of Best's 92 calls | unknown | about $0.10 (assumed: half of A's rate) | $0 on the subscription | It may be all of the router's saving, with none of the complexity |
| **Best without delegation** | Not run; delegation was 93% of Best's paid spend and 45% of its list spend | unknown | about $0.07 (assumed: Best minus its sub-task spend) | under $0.01 | It may pass fewer tasks without its cheap search helper |

Per-task costs are pilot totals ÷ 5 (RESULTS.md). The two unmeasured options are my assumptions, and the trial measures them.

## The trial

- **Design:** 20 fresh SWE-rebench tasks, one run each, all five options (100 trials).
- **Egress:** blocked at the network level, with proxies unset, so no configuration can read the upstream fix (KNOWN_GAPS.md).
- **Cost, at list price:** 20 × ($0.20 + $0.09 + $0.12 + $0.10 + $0.07) = $11.60. With 20% added for reruns after setup failures, that's about **$14**.
- **Paid:** 20 × ($0.07 + $0.05 + $0.01) ≈ $2.60. A and Terra pinned run on the subscription.
- **Time:** the pilot's scored trials took 4–74 minutes each from start to finish, with medians of 6.4 (Best), 12.8 (A) and 22.4 (B) minutes (RESULTS.md, whole-trial row). At about 12 minutes a trial, 100 trials ÷ 2 at a time ≈ **10 hours**, plus image downloads.
- **Scoring rules, fixed before the trial:**
  - A trial that never reaches the model is rerun.
  - An agent timeout counts as a fail.
  - A trial that reaches the upstream fix is flagged and counted as a fail.
  - Cost per pass with zero passes is "no passes".

**The decision, checked in this order:**
1. If Best, or Best without delegation, passes at least as many tasks as A **and** costs at least 25% less per passed task at list price, **adopt the router**. If both qualify, take the one with the lower cost per pass.
2. Otherwise, if Terra pinned passes at least as many tasks as A and costs at least 25% less per pass, **pin to Terra**.
3. Otherwise, if B passes at least as many tasks as A, **pin to B**. The cheapest option is worth its slowness only if it loses nothing.
4. Otherwise, **keep A**.

CLAIMS.md, "Predictions for the trial", gives my probability for each of these outcomes.
