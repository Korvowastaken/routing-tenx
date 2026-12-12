# Known gaps

Every gap we know of, in the work and in the evidence. First written on 9 December, before the held-out runs. The section "The held-out run (11–12 December)" was added after them.

## Money and prices

- **Most of the cost figures are estimates, not money spent.**
  - The strong model (GPT-6.2 Sol) ran on a ChatGPT subscription login (`openai-codex`). Its tokens cost $0 per token, and every dollar figure for it is the list price times the tokens reported.
  - DeepSeek and Jev ran through OpenRouter on about $10 of prepaid credit. Those figures are what OpenRouter reported billing.
  - RESULTS.md shows both. "Paid" is the provider meter. "List" prices every token at one frozen rate sheet, `prices.yaml`; Jev isn't on that sheet, so its metered cost is used.
- **Three price sources disagree for DeepSeek V4.1 Flash.**
  - `prices.yaml` uses DeepSeek's peak-hour list price ($0.30 input, $1.20 output per million), so in-run estimates aren't optimistic.
  - Pi's own catalog prices it lower.
  - OpenRouter's billed amount matches neither, call by call. On the tuning runs it averaged 0.82× of Pi's catalog figure, but single calls were up to about 3×, probably because OpenRouter sends each call to a different upstream host.
  - RESULTS.md's "paid" uses the billed amount. Its "list" and the receipt's "list-price estimate" both use `prices.yaml`. Before 12 December, RESULTS.md's list column used the billed amount for OpenRouter calls; that mixed two price sources, and it was fixed before the final results.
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

## The held-out run (11–12 December)

The full account of each failure is in FAILURES.md. These are the gaps it leaves in the evidence.

- **The router was frozen; the harness wasn't.**
  - The router code, policy and prices last changed in `4d53331` (10 December, 15:55 UTC), before the held-out ids were published. `HELDOUT.md` was added in `c45097d` (11 December, 15:17:12 UTC). The tag `policy-0.5.0` sits on the next commit, `b481209`, two seconds later, which only taught the scripts to read ids ending in `_interface`. The first trial started at 15:20:54 UTC. `git diff 4d53331..c8722a2 -- src policy.yaml prices.yaml test package.json` is empty; `c8722a2` added the held-out results. Later commits change `src/` and `test/` to fix edge cases found in review (POLICY.md, "Changes after the held-out run"). Those fixes were not part of the evaluated router.
  - During the run, I changed how the adapter installs Pi, the setup timeouts, how a timeout is counted, and when the code-host block is lifted. These changes are listed in FAILURES.md, section 3. Each applied to A, B and Best alike, and none changed a model, the policy or the grading.
  - So the 15 scored trials didn't all run under the same adapter revision (start times are in `runs/heldout-index.json`):
    - Five ran on 11 December, before the install fixes: hermes for all three configurations, pyinfra Best and copier A. The install fixes affect only how Pi gets into the container.
    - Twelve were graded with the code-host block still on. Only the three fusesoc trials (from 10:42 UTC on 12 December) were graded with it lifted. I checked every test log: only fusesoc's tests use the network, and fusesoc was rerun for all three configurations after the fix.
- **One task isn't passable in this environment.** ytmusicapi-909's tests error on a missing YouTube Music login (14 tests) and fail on live-API responses (3). The maintainers' own fix scores the same 22 of 39 that all three configurations scored (`runs/oracle/`). RESULTS.md shows the pass count over all 5 tasks and over the 4 passable ones.
- **The code-host block can be bypassed.**
  - It points hostnames at 0.0.0.0 in `/etc/hosts`. Docker Desktop also gives containers an HTTP proxy (192.168.65.7:3128), and on ytmusicapi B found it and cloned the upstream repo through it. Its fix matched the merged patch on 20 of 20 lines.
  - No pass count changed: the reference fix fails that task here too. B's cost, time and overlap figures for it are contaminated. No other trial used the proxy.
  - A real fix would be network policy: drop all outbound traffic except the model APIs, and unset proxy variables. The agent runs as root, so the fix has to live outside the container.
  - RESULTS.md flags any command that sets a proxy.
- **The held-out index was rebuilt after the runs.** PREDICTIONS.md promised `runs/heldout-index.json` before the first held-out run. It was written on 12 December, from every job folder Harbor created (FAILURES.md, section 1). It is complete, but it can't prove it was fixed in advance.
- **The predictions name an older plugin.** PREDICTIONS.md scores the plugin at the `interim` tag (policy 0.3.0). The runs used policy 0.5.0. The code paths the three tests read are the same in both (FAILURES.md, section 1).
- **Three non-events can't test calibration.** All three predictions were low (0.01–0.05) and none happened, so the Brier score of 0.0010 shows the risks weren't overstated, nothing more.
- **Most of Best's spend was in delegated sub-tasks.** Four delegations made 152 DeepSeek calls: $0.2261 of Best's $0.2437 paid. There is no paired run of Best without the delegate tool, so the pilot can't say whether delegation saved or cost money (CLAIMS.md, C4).
- **The middle tier did most of Best's work.** 55 of 92 calls went to GPT-6.1 Terra. Best's results are mostly Terra's results, which a run pinned to Terra would show.
- **The estimator guesses new tokens from characters.** It counts characters ÷ 4 for the part of the prompt a model hasn't seen. On ytmusicapi, a step back up to Terra was correctly priced warm (12,363 cached tokens expected, 12,416 read), but it guessed 11,703 new tokens where there were 6,601, so the estimate was twice the cost. On the one step-down, the output guess was 137 tokens against 704. Step-ups don't use the estimate (they follow the engine bars), so no decision changed; the step-down's payback would have been about 3 calls instead of 2, still inside the limit of 8 (CLAIMS.md, C6).
- **A command can run forever.** Pi's bash tool has no default time limit. B's `grep -rn ... /` on pyinfra ran until the 50-minute agent limit. Nothing in the policy limits a tool call's run time.
- **Defects found in review after the run.** Independent reviews of the code on 12 December found several gaps. None was triggered in any held-out trial: there were no compactions, no floored paths, no ceiling hits, and edits were made with `edit`/`write`. POLICY.md, "Changes after the held-out run", lists every fix; the first four were:
  1. After a compaction, the floor is recomputed from visible history, so a protected path cut by the compaction loses its floor. This is the mechanism behind prediction S1.
  2. After a compaction, the cache ledger could be restored from the saved state.
  3. The $3.00 ceiling was checked after the switch cap.
  4. `notMidFix` didn't count edits made through bash.
- **The floor guard matches paths by name.** Since 12 December, a protected-path tool call below its floor is blocked before it runs (POLICY.md, rule 9). It reads the paths in tool arguments and shell commands, so symlinks, shell expansions, a `cd` before a relative path, and recursive searches that start above a protected folder can get past it. A shell command that only mentions a protected path is also blocked. It hasn't met a real task: no held-out task touched a protected path.
- **DeepSeek never ran at the effort the router asked for.** On all 23 Best main-session decisions that chose DeepSeek, the router asked for `medium`, and Pi recorded `high` on the response. The cause is in Pi's own model catalog: for DeepSeek V4.1 Flash on OpenRouter, `thinkingLevelMap` has `"medium": null` (only off, low, high and max exist), so Pi raises an unsupported `medium` to `high` without saying so. Configuration B ran at `high` throughout as well. So the router's effort label for DeepSeek, its traces and `/route` all show `medium` where the provider was asked for `high`; no provider record confirms which effort it actually applied. Terra and Sol recorded exactly what was asked on all 69 of their decisions. The cost estimates are unaffected (they use the session's real output sizes), but the policy's effort choices for DeepSeek were never in effect. Since 12 December (after the run), each decision records `appliedEffort`, the level Pi will really send (POLICY.md, "Changes after the held-out run", item 10). The policy still asks for `medium` on DeepSeek; choosing only supported levels would be a policy change, which I left for a tuning run.
- **What each RESULTS.md figure covers.** Spend and cost per pass count every call: main session, Jev and sub-agents. Median latency covers main-session calls only, because Jev and sub-agent usage records carry no per-call duration. For sub-agents RESULTS.md shows total sub-task time ÷ calls (4.8 s per call, including the child's tool runs); Jev calls record no time at all. Cache hit rate is shown both ways (main session, and every call). The paid split into cached, uncached and output is an allocation of OpenRouter's single billed total per call, in proportion to Pi's catalog prices.
- **What the committed files can and can't reproduce.** `node scripts/verify.mjs` checks 31 figures from `runs/` alone, including the all-attempt spend (the voided trials' usage is in `runs/voided/`). Two things need files outside the repo: the overlap table needs each task's reference patch from Harbor's task cache, and rebuilding RESULTS.md itself needs Harbor's `jobs/` folders.
- **Sub-task decisions are thinner in the trace than main-session ones.** A `delegate_route` record gives the sub-task's kind, tier, model and reason, but no stay-or-switch estimate (a sub-task is always a cold start), and `summarize.mjs` doesn't join it to its usage and outcome. The child's usage is in the session file, as `usage` entries of kind `subagent`. The trace writer also drops a record silently if appending to the file fails; no such failure is known in these runs.
- **No running status line.** An engineer sees decisions through `/route` and `/route why` on demand, a notice when a sub-task starts, and the receipt at the end; there is no per-call status line.
- **What Jev receives.** Jev receives clipped assistant thinking and visible text, serialized tool arguments, and tool results. The decision trace keeps those same recent features. I did not measure how often sensitive information appeared in those excerpts.
- **Pinned routes skip pricing.** A switch to the pinned model through `/route off` or a direct Pi request (such as Pi's compaction summary) skips stay and switch pricing. It writes a short `route` event and does not enter `/route why` history. The eight priced held-out switches are main-session routing decisions.
- **A sub-task doesn't inherit the parent's floor.** A delegate's starting tier comes from its own spec and file list, not from the parent session's sticky floor. A search or edit can start below that floor if its spec omits protected paths. The child's guard can block a later recognized tool call, but by then the child model has already received the spec. The held-out runs did not exercise this case.
- **Parallel sub-tasks can't be told apart in the usage records.** Sub-task route, usage and completion records share no child id. On hermes, Best launched two searches before either reported usage. The trace supports task-level totals and each `delegate_end` summary, but individual usage events can't reliably be assigned to one search.
- **Context loss at a switch is inferred, not captured.** The held-out traces show model transitions, saved history and reported usage. They don't capture the request Pi actually sent to the provider. So the loss of thinking blocks and changes to tool formatting at each switch are inferred from Pi's documented behaviour; the cache loss is measured (RESULTS.md, "What each switch lost": 6 of 8 switches read 0 cached tokens on the new model's first call). No held-out session compacted.
- **The estimate comparison leaves out the opening calls.** RESULTS.md's 87-call comparison excludes each task's first call, which has no "stay" option. Their chosen-tier estimates can still be checked: the reported list cost was 1.71–2.48 times those estimates. Across all 92 main-session calls the median ratio is 1.04.
- **What the clean-checkout verifier covers.** `scripts/verify.mjs` checks the outcome and spend cells, the aggregate and all-attempt spend, the S3 id join and the Brier score from the saved extract. It doesn't rebuild that extract from the raw sessions, check the attempt counts, or verify the cost splits, cache rates, timings, switch counts or overlap table. S1 or S2 candidates would need manual adjudication; there were none in these runs.
- **Known code gaps left open.** These came from the final review on 12 December. Per the tutors' guidance, I made no further routing changes after the floor guard; the one later code change records the effort Pi actually sends (`d97f337`, POLICY.md item 10) and changes no decision.
  - **An effort change on DeepSeek isn't priced as a cache loss.** `prices.yaml` marks DeepSeek `effortChangeKeepsCache: false`, but the cache estimate keys warmth by model only, so the `effort-only` rule's stay estimate for DeepSeek is too low. On the held-out runs every effort change was on Terra or Sol (the Codex login, which keeps the cache), so no estimate in `traces/` is affected.
  - **Spend can be undercounted after a resume.** The router saves its spend with the state it returns before the routed call completes, so a session resumed in a new process can start from a figure that misses the last call and any sub-tasks after it. Harbor runs never resume, so the held-out runs are unaffected.
  - **A sub-agent can read project context files.** The child Pi runs without `-nc`, so it may load files like `AGENTS.md` from the project folder, besides its written spec. I didn't check whether the held-out repositories contain such files. The claim in DESIGN.md is that the spec is the only part of the *parent's conversation* the child receives.
  - **The receipt and RESULTS.md count Jev differently.** The receipt's list-price estimate covers main and sub-agent calls and shows Jev's cost separately ("router's own calls"). RESULTS.md adds Jev into the list total at its metered price. So fusesoc shows $0.2009 on the receipt and $0.2019 in RESULTS.md; the $0.0010 is Jev.
- **The data Jev sees.** The issue text itself is never sent to Jev, but clipped tool outputs and the agent's own notes are, and they can repeat issue text. The decision trace stores the same features.

## The switch estimates

- **They underestimate uncached tokens.** The estimator assumes a warm model reads its whole cached prefix. In practice the provider served only 80–87% of prompt tokens from cache. After we fixed the output guess (DESIGN.md), whole-task estimates on the tuning runs landed between 0.63× and 1.05× of the cost reported afterwards.
- **The cache lifetime isn't measured.** The 30-minute (OpenAI) and 60-minute (DeepSeek) lifetimes come from the providers' documents. Our probe only covered gaps of seconds.
- **The new-token count is a guess** of characters ÷ 4, not a tokenizer count.

## The evidence

- **The held-out run is a pilot, not a ranking.** It has 5 tasks (4 passable here) with one trial per configuration. Each task moves the pass rate by 20 points, and a single run can't separate luck from consistency (pass@1 is pass^1). Anthropic's guidance on agent evals suggests 20–50 tasks for firm conclusions. RESULTS.md reports per-task outcomes, and CLAIMS.md claims nothing that one task flipping would undo.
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
