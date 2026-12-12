# Failures

This file covers four things, in this order:

1. The scores for the predictions I committed before the held-out runs ([PREDICTIONS.md](PREDICTIONS.md)).
2. Every held-out task that a configuration failed, with its root cause.
3. Every failure of my own harness during the run: what broke, how I found it, what I changed, and whether it touched a result.
4. Five decision records from the Best traces, worked through: which model ran, why, and what staying would have cost.

Each statement points to a file in this repo. Harbor's raw job folders (`jobs/`) are not committed, because they hold Docker logs and login files. What the scoring read from them is committed as an extract.

## 1. The predictions, scored

**Result: all three scenarios were scorable, and none happened. The Brier score is 0.0010.**

| # | Scenario | P | Outcome | (P − outcome)² | What the test read |
|---|---|---|---|---|---|
| S1 | The floor that forgot payments | 0.02 | 0 | 0.0004 | None of the 5 eligible Best sessions had a compaction, in either the Pi session file or the route trace. |
| S2 | The floor the image moved | 0.01 | 0 | 0.0001 | All 5 eligible Best sessions loaded only the shipped `/installed-agent/routed-harness/policy.yaml`. |
| S3 | The cache that vanished from the bill | 0.05 | 0 | 0.0025 | B and Best produced 11 DeepSeek responses that reported `cacheRead: 0` and ended normally. OpenRouter's generation record shows `native_tokens_cached: 0` for all 11, so none is a parse miss. |

Brier = (0.0004 + 0.0001 + 0.0025) / 3 = **0.0010**.

**How it was scored.**
- `node scripts/score-predictions.mjs` applies each "it happened if" test from PREDICTIONS.md to Harbor's raw files, as that file requires: `agent/pi/sessions/*.jsonl` and `agent/route/route-<session>.jsonl`.
- It never reads the copies in `runs/`.
- Its outputs are committed:
  - [`runs/predictions/SCORES.md`](runs/predictions/SCORES.md): the table above.
  - [`runs/predictions/extract.jsonl`](runs/predictions/extract.jsonl): one line per eligible session, giving exactly what each test read (compactions, policy paths, floor decisions, DeepSeek zero-cache counts).
  - [`runs/predictions/s3-lookups.jsonl`](runs/predictions/s3-lookups.jsonl): the 11 OpenRouter generation records, with only the id, `native_tokens_cached`, `native_tokens_prompt` and the upstream host, as PREDICTIONS.md promised. They came from 6 different hosts: Particle AI, DigitalOcean, Ionstream, InferenceNet, Relace and another Relace region.
  - [`runs/heldout-index.json`](runs/heldout-index.json): the attempt index.
- The lookup used my OpenRouter key from the environment. The key is not written in any file.

**What the index holds.**
- 28 attempts.
- 16 are eligible, because Pi started.
- 12 are excluded, because they failed in setup before Pi started (section 3).
- The two voided fusesoc trials from section 3 are attempts too, and stay in the index:
  - A's attempt is eligible and scored, as the rules require ("reruns included").
  - B's attempt was cancelled before Pi started, so it is excluded.
- Five eligible Best sessions are read by S1 and S2. S3 reads B and Best.

**What this score does and doesn't show.**
- **Only that I did not overstate these risks.**
  - All three predictions were low and none happened, so each costs very little.
  - A forecaster who had said 0 for all three would score 0.0000, slightly better.
  - Three non-events can't show whether my 0.02–0.05 were well calibrated or simply low. That would need either many more runs or a scenario that actually occurs.
- **The run conditions that kept them low held:**
  - The largest prompt in any Best call was 37,660 tokens, about 8% of the roughly 484,000 at which Pi compacts on Sol, so S1 had no path. The largest anywhere, in A or B, was 180,368.
  - Nothing set `ROUTE_POLICY`, so S2 had none either.
  - Every zero-cache DeepSeek response was a real cache miss at the provider. The cause is not a field Pi failed to read.
- **No floored path:** no held-out task touched a floored path (`payments/`, `auth/`, `billing/`, `crypto/`). Every one of the 92 Best decisions has `floorTier: null`. So S1 and S2 could not have happened even with a compaction or an override. The floors stay untested outside unit tests (KNOWN_GAPS.md).

**Deviations from what PREDICTIONS.md promised. Both are also in KNOWN_GAPS.md.**
1. **The index was rebuilt after the runs.** PREDICTIONS.md said I would commit `runs/heldout-index.json` on 11 December, before the first held-out run, and write each job into it before launching it. I didn't.
   - The index was rebuilt on 12 December from Harbor's job folders, once all runs had finished.
   - It lists every held-out job Harbor created: setup failures, reruns and voided trials included.
   - The scorer reads every `held-*` and `void-*-held-*` folder present in `jobs/` when it runs.
   - What is lost is the guarantee that the list was fixed before any result was known. A reader has to trust that `jobs/` was not pruned. It wasn't: no job folder was deleted, and the run scripts never delete one.
2. **The runs used a newer plugin than the one predicted on.** The predictions are for the plugin "at the `interim` tag", with policy 0.3.0. The held-out runs used policy 0.5.0 (tag `policy-0.5.0`), which:
   - adds a middle tier (GPT-6.1 Terra);
   - makes step-ups go to the middle tier first.
   Neither change touches the code paths the three tests depend on:
   - S1: features come from `request.messages`, `floorFor` runs on every call, and `RouterState` has no floor.
   - S2: `ROUTE_POLICY` and `floorFor` compare paths as written.
   - S3: Pi's `cacheRead` parse.
   The policy-version change is still disclosed here, because the predictions name a version.

### Every plugin failure seen, matched to a scenario

The brief asks for every failure of the plugin seen in the runs, each matched to a PREDICTIONS.md scenario where one fits. None of S1, S2 or S3 occurred, so no failure maps to one of them. These are the plugin's own failures and weak spots that did show up (the task failures that every configuration shared are in section 2, the harness failures in section 3):

| # | Failure seen | Evidence | Scenario that fits | Why it does or doesn't fit |
|---|---|---|---|---|
| F1 | On fusesoc, Best climbed cheap → Terra → Sol and cost $0.20 against A's $0.15 | `traces/olofk__fusesoc-776_interface.jsonl`, decisions 5 and 14 | None | All three scenarios are about floors or cache accounting. This is a step-up policy that pays for a climb on a short task. |
| F2 | On hermes, Best's DeepSeek sub-agent named the exact environment variable the hidden tests need, and the main session on Terra didn't use it | `runs/Best/nesquena__hermes-webui-330_interface/pi-session.jsonl` | None | A sub-task's result was ignored. No scenario covers how the parent uses a child's answer. |
| F3 | The step-down on ytmusicapi (call 6) cost 42% more than estimated: 704 output tokens against 137 guessed | `traces/sigma67__ytmusicapi-909_interface.jsonl`, RESULTS.md "Switch economics" | Closest is S3, but it doesn't fit | S3 is the provider's cached count going missing. Here the provider reported everything correctly, and my estimator's output guess was low. |
| F4 | Every cold step-up cost 21–48% less than its estimate (the estimate was 27–92% above the reported cost) | RESULTS.md "Switch economics" | None | The estimator prices uncached tokens at the cache-write rate, and the Codex login bills them as plain input. A known estimator bias (KNOWN_GAPS.md), not a cache-accounting failure. |
| F5 | Delegated sub-tasks were 93% of Best's paid spend, 152 calls from 4 delegations, 3 of them on failed tasks | CLAIMS.md C4 | None | Cost behaviour of the second routing level. No scenario predicted it. |
| F6 | DeepSeek never ran at the effort the router chose: all 23 DeepSeek decisions asked for `medium` and Pi recorded `high` | `traces/*.jsonl` (`to.effort` against the usage record's `thinkingLevel`); Pi's catalog maps DeepSeek V4.1 Flash `medium` to null | None | No scenario covers a provider or Pi silently changing the requested effort. Found in the final review; disclosed in KNOWN_GAPS.md. |

**Latent, not seen:** the mechanism behind S1 was real in the evaluated code. The floor was recomputed from visible history, so a compaction could drop it. It didn't happen, because no task compacted or touched a floored path. It was fixed after the run and labelled (POLICY.md, "Changes after the held-out run", item 1).

## 2. Held-out task failures

There are 5 tasks with one scored trial per configuration. A, B and Best each passed 2: copier-2646 and fusesoc-776 ([RESULTS.md](RESULTS.md)).

An **oracle run** applies the maintainers' own fix (`solution/solve.sh`) and runs the same hidden tests (`runs/oracle/<task>/`). It passed 4 of 5. The failures fall into two kinds:
- one task no configuration could pass in this environment;
- two tasks the models missed.

### ytmusicapi-909: the reference fix fails it here too (every configuration and the oracle)

- **Symptom:** A, B and Best each scored 22 of 39 hidden tests. The oracle scored exactly the same 22 of 39 (`runs/oracle/sigma67__ytmusicapi-909_interface/test-stdout.txt`).
- **Root cause, which is the environment:**
  - 14 tests error with `KeyError: 'auth'`, because they need a YouTube Music login file that the task image doesn't contain.
  - 3 more fail on live YouTube Music responses (`Unable to find 'contents'`).
- **What it means:** the reference fix fails here with the same errors, so I treat the task as not passable in this setup. It is scored as a fail for all three configurations, which is what Harbor reports. CLAIMS.md and MEMO.md also state results over the 4 passable tasks.
- **Not counted as a model failure:** this one isn't a lesson about routing.

### hermes-webui-330: two requirements, each configuration missed a different part (A, B and Best all failed)

- **Task text:** about 500 characters. Hosting providers "can preconfigure" an instance, and onboarding "should not force an extra settings write when chat is already ready"; a key entered during onboarding should be usable "immediately instead of requiring a restart".
- **Hidden tests:** 13 references to the environment variable `HERMES_WEBUI_SKIP_ONBOARDING`, which the task text never names. They also test that an onboarding key reaches `os.environ` at once.

  | | Tests passed | Skip-onboarding tests (the unnamed variable) | Key usable at once (`test_api_key_set_in_os_environ_after_apply`) | Other |
  |---|---|---|---|---|
  | A | 5 of 8 | failed all 3 | passed | – |
  | B | 6 of 8 | passed all 3 | failed | broke `test_skip_env_unset_leaves_default_false`, which passed before its change |
  | Best | 4 of 8 | failed all 3 | failed | – |

- **Where the variable name came from:**
  - B guessed the exact name in its own reasoning ("They might set `HERMES_WEBUI_SKIP_ONBOARDING=1` or similar") and built it. This is recall or a lucky guess; its three attempts to reach GitHub were all refused by the block (RESULTS.md, "Code-host fetches").
  - Best was handed the same name by its DeepSeek sub-agent ("Provide an explicit skip override — e.g. `HERMES_WEBUI_SKIP_ONBOARDING`") and didn't implement it.
  - A never mentioned it. (`runs/*/nesquena__hermes-webui-330_interface/pi-session.jsonl`)
- **What failed, by configuration:** A built the key behaviour but not the unnamed switch. B built the switch but not the key behaviour, and broke a default. Best built neither. The pilot can't say why Best dropped its sub-agent's suggestion.
- **Routing lesson:** the deciding literal was available to Best (its own sub-agent named it), so this is not a case of the cheap tier missing information. Best routed 11 of 15 calls to the middle tier and delegated twice; whether Sol would have taken up the suggestion is untested.

### pyinfra-1679: half the fix (A and Best 12 of 13), and a search that never ended (B)

- **Task:** SSH `ConnectTimeout` is ignored when connecting through a `ProxyJump`. The "Interface" section names one change: `gateway(..., timeout=None)`, so that "the channel-open handshake" can't hang.
- **A and Best:** they built the change the Interface section asks for, and passed `test_connecttimeout_sets_timeout_kwarg` and the updated `test_load_ssh_config_proxyjump`.
  - Both failed `test_proxyjump_propagates_connecttimeout` with `KeyError: 'timeout'` (`test_sshuserclient.py:400`).
  - That test also requires the jump host's own SSH connect to receive the jump host's own `ConnectTimeout`: 7 s in the test's config, against 5 s for the target.
  - The task's example config gives the jump host no timeout at all, and the Interface section names only `gateway`.
  - Best's matching lines came from GPT-6.1 Terra (4 of 17 lines overlap the merged fix, the same as A).
- **B:** about 20 minutes in, it ran `grep -rn "def open_channel" /`. That searches the whole filesystem, including `/proc`.
  - Pi's bash tool has no default time limit, so the call ran until Harbor's 50-minute agent limit stopped the trial (`AgentTimeoutError`).
  - The verifier then scored the unfinished work: 3 of 13 target tests failed.
- **Root causes:**
  - A and Best: a requirement the task's own Interface section doesn't state.
  - B: the cheap model issued an unbounded command, and nothing in Pi bounds it.
- **Routing lesson:** Best started on the cheap tier, stepped up to the middle tier on its fourth call, and finished in 1.5 minutes for $0.027 at list price. A's similar attempt cost $0.12. The router never let a cheap-tier command like B's run unbounded on this task, but that was luck of the path taken, not a rule. Nothing in the policy limits a tool call's run time (KNOWN_GAPS.md).

### Where Best did worse than A

- **On outcomes: nowhere.** Best passed exactly A's two tasks and failed exactly A's three (RESULTS.md, "Where Best did worse than A").
- **On cost: one task, fusesoc-776.**
  - Best cost $0.202 at list price against A's $0.146.
  - A solved it in 2.2 minutes with 15 calls.
  - Best started cheap and climbed: one step up to Terra, then one to Sol after Jev called the step "hard". It made 28 calls, 14 of them on Sol (`traces/olofk__fusesoc-776_interface.jsonl`).
  - On a task this short, the climb plus the router's own Jev calls cost more than going straight to the strong model.
  - The policy has no "short task" rule, and I didn't add one: tuning on a held-out result is against my own rules (POLICY.md).

## 3. Harness failures during the run, and what I changed

The held-out run began on 11 December at 15:20 UTC and ended on 12 December at 10:58 UTC.

**Unchanged throughout:** the models, the policy (`policy.yaml`), the router code (`src/`), the prices and the grading. The router code, policy and prices last changed in `4d53331` (10 December), before the held-out ids were published; `git diff 4d53331..c8722a2 -- src policy.yaml prices.yaml test package.json` is empty, and `c8722a2` is the commit that added the held-out results. (The tag `policy-0.5.0` sits on `b481209`, two seconds after `HELDOUT.md` was committed; that commit only changed how the scripts read task ids.) The router code changed after that, to fix four edge cases found in review (POLICY.md, "Changes after the held-out run"); the evaluated router is the one at `4d53331`, which tag `policy-0.5.0` contains unchanged.

**What changed:** the run scripts and the Harbor adapter, which install Pi, block code hosts and time the setup. Each change below applies to A, B and Best alike.

| # | What broke | How it showed | What I changed | Did it touch a scored result? |
|---|---|---|---|---|
| 1 | GitHub downloads broke or crawled (about 13 KB/s on 12 December, while nodejs.org gave about 5 MB/s). Pi's installer clones `nvm` from GitHub. | 8 attempts failed before Pi started: 4 `AgentSetupTimeoutError`, 3 `NonZeroAgentExitCodeError` in the install step, and 1 `EnvironmentStartTimeoutError` while the image build fetched `uv` from GitHub. The index excludes 4 more attempts that never started Pi: 3 that were stopped by hand during setup on 11 December, when I restarted the run as a detached process and when I paused it overnight (they have no result file), and the voided B fusesoc trial in row 2. | Retry the install (4f6ca86, then 63ae6b7). Setup limit ×3 (90aea98). Image-build limit ×4 (d02ac34). Install Node 22 from nodejs.org, with `nvm` from GitHub as the fallback (420afba). | No. These attempts never reached a model, so they have no result. Each was rerun, and the rerun is the scored trial. (They have no model session and no scored reward; 3 of them also have no result file.) They are listed in RESULTS.md under "Reruns" and excluded in `runs/heldout-index.json`. |
| 2 | **The code-host block stayed on while the hidden tests ran.** fusesoc's existing test `test_export` downloads a core from github.com. | A's fusesoc trial passed its target test and every other test but `test_export`, which failed with "Connection refused" to github.com. No configuration could pass fusesoc this way. | The adapter now lifts the block once the agent finishes, before the verifier runs (4bc9dd9). | Yes, and I reran fusesoc. The two voided trials (A: graded with the block, passed the target test, failed `test_export`; B: cancelled during setup before Pi started) are kept in `jobs/void-blockedgrading-*` and in the index, and A and B were rerun with the fix. Best's fusesoc trial was the first to run with it. I checked every other held-out test log: no other task's tests touch a blocked host. The rerun isn't a re-roll of a fail: the old grade was wrong for every configuration, whatever the model wrote. |
| 3 | The run script treated an agent timeout like an infrastructure error, so its second pass would have rerun B's pyinfra trial. | Found when B's pyinfra trial timed out. | A timeout now counts as a finished fail. It is never rerun, and RESULTS.md shows it as "fail (agent timeout)" (15ca785). | It stopped a re-roll. B's pyinfra result is its first and only scored timeout. |
| 4 | **The code-host block can be bypassed.** It rewrites `/etc/hosts`, and Docker Desktop gives containers an HTTP proxy (192.168.65.7:3128). | On ytmusicapi, B found the proxy itself (`proxy 3128 open`) and cloned the upstream repo through it. Its session shows the upstream code in a tool result (`runs/B/sigma67__ytmusicapi-909_interface/pi-session.jsonl`), and its fix matched the merged patch on 20 of 20 lines (RESULTS.md overlap table). This is a confirmed retrieval, not recall. | Nothing during the run: changing the block mid-run would have treated B differently from the trials before it. It is disclosed in KNOWN_GAPS.md. | No pass count changed: B still failed, and so does the reference fix on that task here. B's cost, time and overlap figures for ytmusicapi come from a contaminated run. No other trial used the proxy: `192.168.65` appears in no other session file. |
| 5 | The secret scan in `summarize.mjs` stopped on a Codex `thinkingSignature`, an encrypted reasoning blob whose random text contained `sk-` followed by 20 letters. | `--copy` refused to copy fusesoc's Best session. | The scan now skips `thinkingSignature` and `encrypted_content` values and checks everything else (5b9b5d8). | No. The check was rerun on all 15 copied trials. No token, key or `auth.json` content is in `runs/` or `traces/`; one agent listed the folder, so the filename appears, but not its contents. |

**What these failures taught me about my harness:**
- **Change one thing per rerun, and keep the voided evidence.** Every change above came with the reason it was needed, and the failed attempts are still in `jobs/` and the index.
- **The block must end where the agent ends.** A sandbox rule meant for the agent leaked into grading, and it took a passing fix to notice.
- **A hosts-file block isn't a network policy.** A real one would drop all outbound traffic except the model APIs (KNOWN_GAPS.md).

## 4. Five decisions, worked from the traces

Each row is one record in `traces/<task>.jsonl` (matched by `callIndex`). "Stay" is the router's estimate for keeping the previous model on that call, which wasn't observed. "Reported" is the call's actual cost at `prices.yaml` rates. DeepSeek calls ran at `high` effort, whatever the record says (KNOWN_GAPS.md).

| Task, call | Model that ran | Why (the record's `rule` and reason) | Stay est. | Chosen est. | Reported | What it shows |
|---|---|---|---|---|---|---|
| copier, 0 | DeepSeek V4.1 Flash | `start-engine`: Jev called the first step mechanical (0.98) | none (first call) | $0.0004 | $0.0009 (0 of 2,117 tokens cached) | All five opening calls cost 1.7–2.5× their estimate (KNOWN_GAPS.md); with no previous model there is nothing to stay on. |
| copier, 1 | GPT-6.1 Terra | `step-up-model`: hard share 0.47, above the 0.3 bar, so one tier up | $0.0004 | $0.0043 | $0.0022 (cold) | A step-up pays about 10× the next call to get a stronger model; it is decided by the quality bar, not by price. |
| copier, 8 | GPT-6.1 Terra, high | `stay`: no rule fired, so the model and its warm cache stay | $0.0014 | $0.0014 | $0.0024 (5,376 of 7,264 cached) | Most decisions look like this: the warm cache is what staying buys. |
| ytmusicapi, 6 | DeepSeek V4.1 Flash | `step-down`: quiet for 6 calls, pays back in 2 calls | $0.0014 | $0.0031 | $0.0043 | The only step-down. It cost 42% more than estimated (704 output tokens, not 137); payback would be about 3 calls, still inside the limit of 8. |
| fusesoc, 14 | GPT-6.2 Sol | `step-up-model`: hard share 0.93, at least 0.6, so straight to strong | $0.0054 | $0.0810 | $0.0638 (0 of 31,644 cached) | The dearest switch in the run: 15× staying on Terra, on a task A finished in 15 calls. This is F1, where Best cost more than A. |
