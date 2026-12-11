# Known gaps

Every gap we know of, in the work and in the evidence. Draft of 9 December, written before the held-out runs; the held-out results will add to it.

## Money and prices

- **Most of the cost figures are estimates, not money spent.**
  - The strong model (GPT-6.2 Sol) ran on a ChatGPT subscription login (`openai-codex`). Its tokens cost $0 per token, and every dollar figure for it is the list price times the tokens reported.
  - DeepSeek and Jev ran through OpenRouter on about $10 of prepaid credit. Those figures are what OpenRouter reported billing.
  - RESULTS.md shows both "paid" and "list".
- **Three price sources disagree for DeepSeek V4.1 Flash.**
  - `prices.yaml` uses DeepSeek's peak-hour list price ($0.30 input, $1.20 output per million), so in-run estimates aren't optimistic.
  - Pi's own catalog prices it lower.
  - OpenRouter's billed amount matches neither, call by call. On the tuning runs it averaged 0.82× of Pi's catalog figure, but single calls were up to about 3×, probably because OpenRouter sends each call to a different upstream host.
  - RESULTS.md uses the billed amount. The receipt's "list-price estimate" uses `prices.yaml`.
- **The Codex login never reports cache-write tokens.** Uncached prompt tokens come back as plain input, which Pi prices at $2.00 per million. Our switch estimator prices them at OpenAI's $2.50 cache-write rate (from the API price page), so on cold Codex calls the estimate is about 25% above Pi's figure (`research/observed/README.md`).
- **Harbor's `cost_usd` leaves out the router's own Jev calls and the delegate sub-agents.** `scripts/summarize.mjs` adds them back from the Pi session file, so RESULTS.md's totals are higher than Harbor's.

## Lookups and recall (found 10 December, before the held-out runs)

- **In practice runs, the cheap model fetched the maintainers' fix from the internet.** The task containers reach the internet, because Pi calls the model APIs from inside them.
  - On pycqa__isort-2491, DeepSeek searched the repo's issues and downloaded the merged pull request as a `.diff`.
  - On Delgan__loguru-1306, it listed the commits to `_colorama.py` through the GitHub API and read them.
  - On python-markdownify-200, it ran `pip download` for a later release and cloned the repo.
  - All three runs passed. GPT-6.2 Sol never did this: it only opened pages that the task text itself links to.
- **What we changed.** `harbor/pi_routed.py` now points GitHub, GitLab, Bitbucket, PyPI, Hugging Face and the SWE-rebench site at 0.0.0.0 inside every container, for A, B and Best alike. If the block didn't take, the trial fails at setup.
  - `scripts/summarize.mjs` lists every shell command that still names one of these hosts, blocked or not, under "Code-host fetches".
  - **Limits of the block:**
    - The agent runs as root, so it could edit `/etc/hosts` back.
    - It only covers named hosts, not mirrors or search engines.
    - It also blocks GitHub links that a task legitimately gives. loguru-1306 links pytest's source as prior art, and that link is now unreachable.
    - The tuning and rehearsal results in this file were produced before the block.
  - **Check with the block on** (jobs `clean-B-*`, 10 December): we reran B on the three tasks where it had fetched the fix.
    - It tried again in two of them: the GitHub API, `git ls-remote` and `pip download`. Every attempt failed with "Couldn't connect to server".
    - B went from 3 of 3 to 1 of 3. It failed loguru-1306 and isort-2491 and still passed markdownify-200, whose fix is three short lines.
- **Recall can't be blocked, only measured.** With no lookup, DeepSeek's passing fixes for Colin-b__httpx_auth-105 (4 of 4 distinctive lines), fabfuel__circuitbreaker-67 (1 of 1) and psf__black-4952 (27 of 27) match the merged patch word for word.
  - On httpx that includes the odd key names `_httpx_auth_client_id` and the CHANGELOG sentence.
  - GPT-6.2 Sol's fixes for httpx and circuitbreaker were correct in spirit, but they differed in exactly the details the hidden tests check: a precomputed cache-key hash, and the literal name `unnamed_CircuitBreaker`. On circuitbreaker, Sol built what the issue itself proposed (`unnamed_CircuitBreaker_1`).
  - RESULTS.md now has an "Overlap with the maintainers' fix" table for every run. A high overlap is a sign of recall, not proof: a one-line fix can match by chance.
- **What this means for the comparison.**
  - On these tasks, B's pass rate partly measures what DeepSeek remembers about public repositories.
  - Best inherits the same advantage only on the calls it routes to DeepSeek.
  - We don't tune the policy toward this: steering edits to the model that remembers more would score better here and mean nothing elsewhere.

## The switch estimates

- **They underestimate uncached tokens.** The estimator assumes a warm model reads its whole cached prefix. In practice the provider served only 80–87% of prompt tokens from cache. After we fixed the output guess (DESIGN.md), whole-task estimates on the tuning runs landed between 0.63× and 1.05× of the cost reported afterwards.
- **The cache lifetime isn't measured.** The 30-minute (OpenAI) and 60-minute (DeepSeek) lifetimes come from the providers' documents. Our probe only covered gaps of seconds.
- **The new-token count is a guess** of characters ÷ 4, not a tokenizer count.

## The evidence

- **The held-out run is a pilot, not a ranking.** It has 5 tasks with one trial per configuration. Each task moves the pass rate by 20 points, and a single run can't separate luck from consistency (pass@1 is pass^1). Anthropic's guidance on agent evals suggests 20–50 tasks for firm conclusions. RESULTS.md reports per-task outcomes, and CLAIMS.md claims nothing that one task flipping would undo.
- **Tuning was small.** We tuned the policy on three SWE-rebench tasks (markdownify-200, black-4952, isort-2491), one run per configuration, and tuned the Jev question on 54 steps from those same runs. These numbers set the bars (0.85 down, 0.3 up), the `notMidFix` rule and the output estimate.
- **One run per task and configuration.** Models vary from run to run, and a single pass or fail is weak evidence about any one task.
- **On the tuning tasks, routing didn't beat the cheap model.**
  - B (DeepSeek alone) passed all three tasks at the lowest cost, but on isort-2491 and markdownify-200 it fetched the upstream fix (see "Lookups and recall"), and on black-4952 its fix matches the merged one line for line.
  - A failed isort-2491, and the router failed it too, after a move down mid-fix. A also failed that task without any switch, so the switch wasn't proven to be the cause. We added the `notMidFix` rule anyway.
- **Rules that the tuning runs never triggered:**
  - The floors: no SWE-rebench task touched `payments/`, `auth/`, `billing/` or `crypto/`.
  - The cost ceiling ($3.00).
  - The latency target. Median calls took 2–4 seconds against the 60-second target.
  - These are covered by unit tests only (`test/policy.test.ts`).
- **The delegate tool (second level of routing) has little evidence from real tasks.**
  - It works end to end in a real Pi: a container smoke test is in `research/observed/delegate-smoke-20261209.jsonl`.
  - On psf__black-4952 the agent never called it.
  - We then made the tool's description say plainly that a search across files runs cheaper as a sub-task. On pycqa__isort-2491 the agent then delegated one search: 10 DeepSeek calls, 31 seconds, $0.012. That task failed, on the same hidden test that A failed.
  - On the held-out tasks the agent decides whether to delegate. It may not delegate at all.
- **Effort and model aren't tested separately.** When the router steps up, it raises effort first. We didn't run the tasks at high effort without switching, so we can't say how much the effort change alone does.

## Platform

- **Effort changes on DeepSeek are assumed to lose the cache.** `effortChangeKeepsCache: false` comes from documents, not from a probe. The Codex result (the cache was kept) was observed.
- **The interim world says something the router no longer does.** `interim/world/world.yaml` describes policy 0.1.0, including "advice under 0.8 confidence is ignored". It was submitted at the interim deadline and is left unchanged. Policy 0.5.0 uses separate bars for moving down (0.85) and up (0.3, or 0.6 to go straight to the strongest tier) and has three tiers.
