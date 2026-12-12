# Memo: should Copperline route its agents' model calls?

**To:** Copperline's VP of Engineering · **From:** Robel Yakob · **12 December 2026**

## Recommendation

**Don't roll the router out yet. Run a 20-task trial first, about $14 at list price and a day of machine time.** On five held-out tasks it passed the same two tasks as the frontier model and cost 37% less per passed task at list price (it paid more in actual money, $0.24 against $0, because the frontier model ran on a flat subscription; and on one failed task it passed one fewer hidden test), but five tasks can't prove "no loss of quality". The cheapest model tied it on these tasks. If the trial shows that routing doesn't pay, that's the answer you asked for.

## What routing saved and cost on these tasks

These are 5 held-out SWE-rebench tasks, one run each, graded by each repository's hidden tests ([RESULTS.md](RESULTS.md)). The maintainers' own fix passes only 4 of them in this environment.

| | Frontier model pinned (A) | Router (Best) | Cheapest model pinned (B) |
|---|---|---|---|
| Tasks passed | 2 of 5 | 2 of 5, the same two | 2 of 5, the same two |
| List cost per passed task | $0.50 | **$0.31 (37% less than A)** | $0.23 |
| Actually paid, all 5 tasks | **$0** (flat subscription) | $0.24 | $0.33 |
| Median agent time per task | 5.2 min | **3.2 min** | 13.4 min |

- **Failed tasks:** none added. The router failed no task that the frontier model passed.
- **Where it cost more:** on the short fusesoc task it climbed from the cheap model to the frontier model and spent $0.20 against A's $0.15. Starting cheap on a short task costs more than starting strong.
- **Where the money went:** most of Best's main-session calls (55 of 92) went to the middle tier, GPT-6.1 Terra; its sub-agents made another 152 calls on the cheap model. Sub-tasks handed to the cheap model were 93% of what Best actually paid.
- **How sure:** these are 5 tasks, and if Best had lost one pass it would cost 25% more than A per pass. [CLAIMS.md](CLAIMS.md) gives a confidence for each claim.

## What an engineer will see

- **`/route`** shows the router's state and its latest decision: the model, the effort and the reason, for example "Move up to middle: the jev engine gives strong 0.47 (bar 0.3)". A notice appears when a sub-task starts. There is no running status line on every call yet.
- **`/route why`** explains the last decisions in plain words, with the estimated cost of staying against switching.
- **A receipt at the end of each task:** the model mix, cost, cache hit rate, and an estimate of the same work on the frontier model, labelled as an estimate.
- **Protected code:** a file tool or shell command naming a path under `payments/`, `auth/`, `billing/` or `crypto/` runs on the frontier model only; a cheaper model's attempt is blocked before it runs. This guard was added after the held-out run and matches paths by name, so a symlink or `cd` trick can get past it ([KNOWN_GAPS.md](KNOWN_GAPS.md)). No held-out task touched such a path.

## How to turn it off

**`/route off`.** From the next call on, every call and sub-task goes to the pinned frontier model. `/route on` restores routing, and `ROUTE_OFF=1` starts a session with it off. The rules themselves live in one file, [POLICY.md](POLICY.md), which a non-engineer can read.

## The trial I'd run next

- **Design:** 20 fresh tasks, each run once in five setups: the frontier model, the router, the router without sub-tasks, Terra pinned, and the cheapest model.
- **Rules:** network egress blocked, and every rule fixed before the trial starts ([CLAIMS.md](CLAIMS.md), "Predictions for the trial").
- **Adopt the router** (with or without sub-tasks, whichever is cheaper per pass) if it passes at least as many tasks as the frontier model at 25% less per passed task.
- **Otherwise pin Terra** if it meets the same test; **otherwise pin the cheapest model** if it passes at least as many tasks as the frontier model.
- **Failing all of those, keep the frontier model.**

Details, walkthroughs and every limit: [FAILURES.md](FAILURES.md), [KNOWN_GAPS.md](KNOWN_GAPS.md).
