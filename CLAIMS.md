# Claims

What the held-out run supports, how sure I am, and what would change my mind. Every figure comes from [RESULTS.md](RESULTS.md), which `scripts/summarize.mjs` generates from the trial files in `runs/` and `traces/`. Failures and their causes are in [FAILURES.md](FAILURES.md); limits of the evidence are in [KNOWN_GAPS.md](KNOWN_GAPS.md).

**What was compared.**
- **A** is Pi pinned to GPT-6.2 Sol.
- **B** is Pi pinned to DeepSeek V4.1 Flash.
- **Best** is Pi with this plugin: the `router/auto` model, policy 0.5.0, the Jev engine, and the `delegate` tool for sub-tasks.

Best differs from A and B in three ways at once: per-call routing, the delegate tool, and the tool's guidance text. The pilot can't separate them, so every claim below is about the **Best configuration as a whole**, not about routing alone.

**How much evidence there is.**
- 5 held-out SWE-rebench tasks, one scored trial per configuration.
- The maintainers' own fix passes 4 of them in this environment (`runs/oracle/`). On ytmusicapi-909, the reference fix and all three configurations failed in the same way, on missing YouTube Music credentials and live-API responses (FAILURES.md). I treat it as not passable in this environment and show results both with and without it.
- With so few tasks, a single task flipping moves a pass rate by 20 points (25 points over the 4 passable tasks). I state each claim so that one flip wouldn't overturn it, or I say that it would.

## Claims

### C1. Best passed exactly the tasks A passed. Supported, but it doesn't show the two are equally good.

- **Evidence:**
  - A, B and Best each passed 2 of 5: copier-2646 and fusesoc-776. Over the 4 passable tasks that is 2 of 4 each.
  - Best failed no task that A passed, and passed none that A failed (RESULTS.md, "Where Best did worse than A").
- **Confidence:** certain, as a description of these 15 trials.
- **What it doesn't show:** that Best is as good as A in general.
  - Both failed the same two passable tasks, but not identically. On pyinfra they failed the same single test. On hermes they failed different tests: A missed the unnamed skip switch; Best missed it and also the "key usable at once" behaviour (FAILURES.md). One trial per task can't say why.
  - With 4 passable tasks, a real gap of one task in five would often not show up at all.
- **What would change it:** a larger run (KNOWN_GAPS.md suggests 20–50 tasks) where Best fails tasks A passes.

### C2. At list price, Best cost about 37% less than A per passed task, and less than A on 4 of 5 tasks. Supported, but driven by a few tasks.

- **Evidence (list prices from the frozen rate sheet `prices.yaml`; RESULTS.md, "Summary" and "Per task"):**

  | | A | B | Best |
  |---|---|---|---|
  | List spend, all 5 tasks | $0.9947 | $0.4589 | $0.6227 |
  | List spend per passed task | $0.4974 | $0.2294 | $0.3114 |

  - Best per passed task: 1 − 0.3114 / 0.4974 = **37% below A**.
  - Per task, Best was cheaper than A on hermes (−22%), pyinfra (−78%), copier (−63%) and ytmusicapi (−54%), and dearer on fusesoc (+38%).
  - Counting the 4 passable tasks only, Best is still cheaper, at 31% below A ($0.2511 against $0.3656 per passed task).
- **Confidence:** high that Best spent less than A at list price on these 5 tasks; this claim stops there. Whether a saving holds on other tasks is a prediction, not a claim (R1 below, P = 0.75). In money actually paid, Best spent more than A ($0.24 against $0, because A ran on a flat subscription; C7).
  - 4 of 5 is a sign test with p = 0.375 (two-sided), which isn't statistically significant.
  - The saving depends heavily on what the tasks are like: on a short task such as fusesoc, climbing tiers cost more than starting on Sol (FAILURES.md).
- **Not claimed:** the receipt's "cost on the pinned model" figure, an estimate of Best's own tokens at Sol prices. Against what A actually spent on the same task it ranged from 0.56× to 6.3×: pyinfra $0.07 against $0.12, copier $0.49 against $0.21, hermes $1.57 against $0.25. A different model uses a different number of tokens, so the figure can be wrong in either direction. Only real A runs are compared here.
- **What would change it:** a larger run where Best's list cost per passed task comes within 10% of A's or above it.

### C3. Most of Best's calls went to the middle tier. Supported (as a description, not a cause).

- **Evidence (traces):**
  - Of Best's 92 main-session calls, 23 went to the cheap tier (DeepSeek), 55 to the middle tier (GPT-6.1 Terra) and 14 to the strong tier (Sol, all of them on fusesoc).
  - All 8 model switches are listed in RESULTS.md ("Switch economics"): 7 step-ups (6 to the middle tier, 1 to Sol) and 1 step-down.
  - Every task opened on the cheap tier and moved to the middle tier by its sixth call.
- **Confidence:** high for these traces.
- **Meaning:** in practice, policy 0.5.0 behaved like "Terra with a cheap opening and an escape hatch to Sol". Terra handling 55 of 92 calls fits Best being cheaper than A, since Terra costs half Sol's list price per token. But this pilot can't separate Terra's part in the saving from the cheap opening, the delegations or the shorter runs. That needs a run pinned to Terra (MEMO.md). On the 2 passed tasks, every line that matches the maintainers' fix was written by Terra (RESULTS.md, overlap table).

### C4. Most of Best's actual spend went to delegated sub-tasks, not to routing. Supported.

- **Evidence (session files in `runs/Best/`):**
  - Best paid $0.2437 in total. Of that, delegated sub-tasks cost $0.2261 (152 DeepSeek calls from 4 delegations, on copier, hermes ×2 and ytmusicapi).
  - The router's own Jev calls cost $0.0033.
  - At list price, sub-tasks and Jev together were $0.2847 of Best's $0.6227.
- **Confidence:** high.
- **Meaning:** the second level of routing, sending sub-tasks to the cheap model, is where Best's money went. Three of the four delegations were on tasks Best failed (hermes twice, ytmusicapi once). Whether a delegation saved anything can't be told from one run: there is no paired run without the tool (KNOWN_GAPS.md).

### C5. Best had the lowest median agent time per task. Supported, but this is the weakest of the cost and speed claims.

- **Evidence:** median agent time per task was Best 3.2 min, A 5.2 min, B 13.4 min. Median latency per call was Best 3.4 s, A 6.8 s, B 2.9 s.
- **Confidence:** medium. Medians over 5 tasks move a lot if one task changes, and B's figure includes a 53.8-minute timeout.
- **What would change it:** a larger run where Best's median agent time matches or exceeds A's.

### C6. The router's cost estimate for the next call is about right on average, but not call by call. Supported.

- **Evidence:** across 87 Best calls with an estimate, reported cost ÷ estimated cost had a median of 1.02, with a 10th–90th percentile of 0.59–1.79 (RESULTS.md, "Switch economics").
  - **7 of the 8 switches were overestimated, and 1 was underestimated.**
    - The six cold step-ups cost 21–48% less than estimated. For example, fusesoc's move to Sol was estimated at $0.0810 and reported at $0.0638. The estimate prices every uncached token at the cache-write rate, and the Codex login bills uncached tokens at the lower input rate (KNOWN_GAPS.md, "Money and prices").
    - The return to Terra on ytmusicapi (call 14) was priced warm, which was right. It expected to read 12,363 cached tokens and read 12,416. But it guessed 11,703 new tokens (characters ÷ 4), against 6,601 reported, so it cost $0.0081 against $0.0166 estimated.
    - The one step-down (ytmusicapi, call 6, Terra → DeepSeek) cost $0.0043 against $0.0031 estimated, **42% over**. The output was 704 tokens against 137 guessed, and 11,610 uncached input tokens against about 9,600.
  - Each decision's estimate and reported usage are side by side in `traces/<task>.jsonl` (the `estimates` and `actual` fields).
- **Confidence:** high for these 87 calls.
- **What it means for decisions:** step-ups follow the engine bars, not the estimate, so overpricing them changed no decision. The step-down passed its payback check ("pays back in 2 calls"). As a sensitivity check, I kept the estimated cost of staying and the per-call saving, and replaced the switch estimate with the reported $0.0043. Payback then takes about 3 calls, still inside the 8-call limit. Staying wasn't observed, so this is a calculation, not a measurement.

### C7. Paid spend says more about subscriptions than about routing. Supported.

- **Evidence:** A paid $0, because Sol ran on a flat ChatGPT subscription. Best paid $0.2437 and B $0.3305 (RESULTS.md).
- **Meaning:** Best's middle and strong tiers ran on the same flat subscription as A, so their tokens were paid at $0 per token; that is the main reason Best paid less than B, alongside its lower DeepSeek use. At list price, B was cheapest ($0.2294 per passed task, against $0.3114 for Best). I don't claim that Best beats B on cost.

## What I don't claim

- **That Best is better or worse than A at solving tasks.** C1 explains why the pilot can't tell.
- **That routing caused the saving on its own.** The delegate tool and its guidance were part of Best (C4).
- **That B is a fair baseline on every task.** On ytmusicapi, B got past the code-host block through Docker Desktop's proxy and read the upstream fix (FAILURES.md, section 3). It still failed, and so did the maintainers' own fix on that task here, so no pass count changes. But B's cost, time and overlap figures for that task come from a contaminated run. The trial is flagged in RESULTS.md.
- **That the floors, cost ceiling or latency target work in real tasks.** No held-out task touched a floored path or came near the ceiling. Those rules are covered only by unit tests (KNOWN_GAPS.md).

## Predictions for the trial

These are for the trial MEMO.md proposes: 20 fresh SWE-rebench tasks from the same leaderboard, one trial each, with A, B, Best, Terra pinned and Best without delegation, unchanged, and network-level egress blocking. Each probability is my judgement from this pilot and the tuning runs, not a frequency estimate. R7–R10 are the memo's decision rules.

| # | Prediction | P | Why this number |
|---|---|---|---|
| R1 | Best's list cost per passed task is below A's. | 0.75 | Best was cheaper on 4 of 5 tasks here. Short tasks like fusesoc can reverse it, and a run where Best passes fewer tasks raises its cost per pass. |
| R2 | Best passes within 2 tasks of A (out of 20). | 0.70 | Identical pass sets here, and Terra (Best's main tier) is a capable model. It isn't higher because 20 single trials still vary by a few tasks. |
| R3 | Best passes at least as many tasks as A. | 0.40 | Strictly fewer calls go to Sol, and I have no evidence that routing improves answers. |
| R4 | Best's median agent time is below A's. | 0.65 | Best was faster here and its per-call latency was lower. One configuration's long timeouts can move the median. |
| R5 | Best's list cost per passed task is below B's. | 0.25 | B was the cheapest here at list price, and Best's sub-tasks run on B's model anyway. |
| R6 | At least one Best task touches a floored path (`payments/`, `auth/`, `billing/`, `crypto/`). | 0.15 | None of the 8 tuning and held-out tasks so far has. Few SWE-rebench repositories have such paths. |
| R7 | Best passes at least as many tasks as A **and** costs at least 25% less per passed task at list price (memo rule 1). | 0.25 | R3 (0.40) times my chance that the saving clears 25% when the pass counts tie or favour Best (about 0.6). Losing one pass in the pilot would have put Best 25% above A. |
| R8 | Best without delegation passes at least as many tasks as Best and costs less per passed task at list price. | 0.35 | Delegation was 93% of Best's paid spend and 45% of its list spend, but three of four delegations were on failed tasks and the effect on passing is unmeasured. |
| R9 | Terra pinned passes at least as many tasks as A and costs at least 25% less per passed task (memo rule 2). | 0.30 | Terra did 55 of Best's 92 calls and both passes. Its list price per token is half of Sol's, but it may need more calls. |
| R10 | B passes at least as many tasks as A (memo rule 3). | 0.30 | B tied A in this pilot, but on the practice tasks with the lookup blocked it dropped from 3 of 3 to 1 of 3 (KNOWN_GAPS.md). |

Definitions: "cost per passed task" is total list spend ÷ passes; if an arm has zero passes, any comparison that needs its cost per pass counts as not met for that arm. R9 and R10 are standalone events, scored whether or not the memo's earlier rules already decided.

How they would be scored: each prediction is a yes/no outcome read from the trial's RESULTS.md and traces with the same scripts, then given a Brier score as in FAILURES.md. Scoring rules, fixed before the trial: a trial that never reaches the model is rerun; an agent timeout counts as a fail; a trial that reaches the upstream fix (by any route) is flagged and counts as a fail.

**The trial's budget, from this pilot.** Per-task list cost is pilot total ÷ 5: A $0.20, B $0.09, Best $0.12 (RESULTS.md). Two arms are assumptions: Terra pinned about $0.10 (half of A's per-token rate), Best without delegation about $0.07 (Best minus its sub-task spend). 20 tasks × $0.58 = $11.60, plus 20% for reruns ≈ **$14 list**; paid ≈ 20 × ($0.07 B + $0.05 Best + under $0.01 Best without delegation) ≈ **$2.60**, since A and Terra run on the subscription. Time: the pilot's medians were 6.4–22.4 minutes per whole trial; assuming 12 minutes on average across all five arms, 100 trials at 2 at a time is about 10 hours plus image downloads.

**The memo's decision, in order:** (1) adopt the router (Best, or Best without delegation, whichever is cheaper per pass) if it passes at least as many tasks as A at least 25% cheaper per pass at list price; (2) otherwise pin Terra if it meets the same test; (3) otherwise pin B if it passes at least as many tasks as A; (4) otherwise keep A.
