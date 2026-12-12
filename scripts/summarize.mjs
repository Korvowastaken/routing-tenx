#!/usr/bin/env node
// Builds RESULTS.md, runs/ and traces/ from Harbor job folders. Every figure comes from files
// the script copies into runs/ (or traces/), so each number can be checked against them.
//
//   node scripts/summarize.mjs --heldout HELDOUT.md --jobs jobs --prefix held- --out RESULTS.md --copy
//   node scripts/summarize.mjs --tasks psf__black-4952,pycqa__isort-2491 --jobs jobs --prefix tune- --out /tmp/TUNING.md
//
// A trial belongs to a configuration by how it was started: route_enabled=false on the pinned
// model is A, on the cheapest tier's model is B, and router/auto is Best. When one task has
// several trials of one configuration, the latest finished one without an infrastructure error
// counts; the others are listed under "Reruns".
//
// Costs: "list" prices every token at prices.yaml (frozen 2026-12-07); a model not on that sheet (Jev)
// uses the cost Pi recorded. "Paid" is the provider meter: for OpenRouter the amount it billed
// (totalFromProvider), and $0 for providers reached on a flat subscription (openai-codex).

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { parse } from "yaml";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) =>
  x.startsWith("--") ? [...a, [x.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : true]] : a, []));
const ROOT = resolve(import.meta.dirname, "..");
const jobsDir = resolve(args.jobs ?? join(ROOT, "jobs"));
const prefix = args.prefix ?? "";
const DEST = resolve(args.dest ?? ROOT); // where runs/ and traces/ go with --copy
const SUBSCRIPTION = new Set((args.subscription ?? "openai-codex").split(","));
const policy = parse(readFileSync(join(ROOT, "policy.yaml"), "utf8"));
const cheapModel = policy.tiers[0].model;

let ids;
if (args.heldout) {
  // HELDOUT.md: every token that looks like owner__repo-NUMBER is a task id.
  ids = [...new Set(readFileSync(args.heldout, "utf8").match(/[\w.-]+__[\w.-]+-\d+(?:_[a-z]+)?/g) ?? [])];
} else ids = String(args.tasks ?? "").split(",").filter(Boolean);
if (!ids.length) throw new Error("no task ids: pass --heldout HELDOUT.md or --tasks a,b");

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const sec = (a, b) => (Date.parse(b) - Date.parse(a)) / 1000;
const readJsonl = (f) => readFileSync(f, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
// Places an upstream fix can be read from (the Harbor adapter blocks the same hosts). A shell
// command naming one counts as an attempt to look the answer up, blocked or not.
// The maintainers' fix for each task (solution/solve.sh in the Harbor task cache). Used only to
// measure overlap after the run: how many of its added source lines the agent wrote word for word.
const WSL_TASKS = "//wsl.localhost/Ubuntu-24.04/home/korvo/rebench/tasks/swe-rebench-leaderboard";
const tasksDir = args["tasks-dir"] ?? (existsSync(WSL_TASKS) ? WSL_TASKS : null);
const squash = (s) => s.replace(/\s+/g, " ").trim();
function referenceLines(id) {
  const f = tasksDir && join(tasksDir, id, "solution", "solve.sh");
  if (!f || !existsSync(f)) return null;
  const patch = readFileSync(f, "utf8").split("__SOLUTION__")[1] ?? ""; // the heredoc body
  const lines = [];
  for (const part of patch.split(/^diff --git /m).slice(1)) {
    const file = part.split("\n")[0].split(" b/")[1] ?? "";
    // Source only: tests, docs and changelogs say little about whether the code was recalled.
    if (/(^|\/)(tests?|docs?)\/|(^|\/)test_|_test\.py$|CHANGELOG|CHANGES|HISTORY|README|\.(md|rst|txt)$/i.test(file)) continue;
    for (const l of part.split("\n")) {
      if (!l.startsWith("+") || l.startsWith("+++")) continue;
      const s = squash(l.slice(1));
      // Short or comment-only lines ("return True", "# fix") match by chance; keep distinctive ones.
      if (s.length >= 15 && !s.startsWith("#")) lines.push(s);
    }
  }
  return lines;
}
const CODE_HOST =/\b(github\.com|githubusercontent\.com|gitlab\.com|bitbucket\.org|pypi\.org|pythonhosted\.org|huggingface\.co|sourcegraph\.com|codeberg\.org|swe-rebench)\b|\bpip3? download\b|\bgit (clone|fetch|pull|ls-remote) +\S*:\/\//i;

// A command that sets a proxy can reach hosts the /etc/hosts block points at 0.0.0.0.
const PROXY = /\bhttps?_proxy=|\bALL_PROXY=|--proxy\b/i;

function configOf(r) {
  const a = r.config.agent;
  const k = a.kwargs ?? {};
  if (a.model_name === "router/auto") return k.route_off ? "Best-off" : "Best";
  if (k.route_enabled === false && a.model_name === policy.pinnedModel) return "A";
  if (k.route_enabled === false && a.model_name === cheapModel) return "B";
  return `other:${a.model_name}`;
}

function zero() {
  return { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0,
    list: { cached: 0, uncached: 0, output: 0, total: 0 }, paid: { cached: 0, uncached: 0, output: 0, total: 0 } };
}
// List: every token priced at the frozen rate sheet (prices.yaml, checked 2026-12-07), with its
// long-prompt price steps. A model missing from the sheet (Jev) falls back to the cost Pi recorded,
// which for OpenRouter is the metered amount. Paid: what was actually charged, by provider meter.
const PRICES = parse(readFileSync(join(ROOT, "prices.yaml"), "utf8")).models;
export const listPriced = new Set(); // models priced from the sheet, for the RESULTS note
export const meteredOnly = new Set(); // models with no sheet price
function listParts(model, u) {
  const p = PRICES[String(model ?? "").split("/").pop()];
  if (!p) return null;
  const prompt = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
  const step = (p.above ?? []).filter((s) => prompt > s.tokens).reduce((m, s) => Math.max(m, s.multiplier), 1);
  const r = (x) => (x * step) / 1e6;
  return { cached: (u.cacheRead ?? 0) * r(p.cacheRead), uncached: (u.input ?? 0) * r(p.input) + (u.cacheWrite ?? 0) * r(p.cacheWrite), output: (u.output ?? 0) * r(p.output) };
}
function add(t, provider, u, model) {
  const c = u.cost ?? {};
  t.input += u.input ?? 0; t.cacheRead += u.cacheRead ?? 0; t.cacheWrite += u.cacheWrite ?? 0; t.output += u.output ?? 0;
  // Paid: the provider's meter. OpenRouter reports what it billed (totalFromProvider); Pi's parts are
  // from its own catalog, so they are scaled to the billed total. Subscriptions pay $0 per token.
  const metered = { cached: c.cacheRead ?? 0, uncached: (c.input ?? 0) + (c.cacheWrite ?? 0), output: c.output ?? 0 };
  const sum = metered.cached + metered.uncached + metered.output;
  const total = c.total ?? sum;
  if (c.totalFromProvider && sum > 0) for (const k of Object.keys(metered)) metered[k] *= total / sum;
  const paidShare = SUBSCRIPTION.has(provider) ? 0 : 1;
  const list = listParts(model, u);
  (list ? listPriced : meteredOnly).add(String(model));
  const L = list ?? metered;
  for (const k of ["cached", "uncached", "output"]) { t.list[k] += L[k]; t.paid[k] += metered[k] * paidShare; }
  t.list.total += L.cached + L.uncached + L.output; t.paid.total += total * paidShare;
}

/** Everything one trial folder says, read from its own files. */
function readTrial(dir) {
  const r = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
  const sessDir = join(dir, "agent", "pi", "sessions");
  const sessFile = existsSync(sessDir) ? readdirSync(sessDir).filter((f) => f.endsWith(".jsonl")).map((f) => join(sessDir, f))[0] : undefined;
  const routeDir = join(dir, "agent", "route");
  const routeFiles = existsSync(routeDir) ? readdirSync(routeDir).map((f) => join(routeDir, f)) : [];
  const agent = zero(); // the main session's own LLM calls
  const extra = zero(); // router (Jev) and delegate sub-agent calls
  const latencies = [];
  const lookups = []; // shell commands that reached for a code host or package index
  const written = []; // what each model wrote into files, whitespace squashed
  let switches = 0, effortChanges = 0, prev = null, prevEffort = null;
  if (sessFile) for (const e of readJsonl(sessFile)) {
    if (e.type === "message" && e.message?.role === "assistant" && e.message.usage) {
      const m = e.message;
      agent.calls++;
      add(agent, m.provider, m.usage, m.model);
      if (m.durationMs) latencies.push(m.durationMs / 1000);
      const id = `${m.provider}/${m.model}`;
      if (prev && id !== prev) switches++;
      else if (prevEffort && m.thinkingLevel && m.thinkingLevel !== prevEffort) effortChanges++;
      prev = id; prevEffort = m.thinkingLevel;
      for (const c of m.content ?? []) {
        if (c.type !== "toolCall") continue;
        const a = c.arguments ?? {};
        const cmd = c.name === "bash" ? String(a.command ?? "") : "";
        if (CODE_HOST.test(cmd)) lookups.push({ model: m.model, command: cmd.slice(0, 300), proxied: PROXY.test(cmd) });
        // Everything the agent wrote into files: edit replacements, whole-file writes, shell commands.
        const text = c.name === "edit" ? (a.edits ?? [a]).map((x) => x.newText ?? "").join("\n") : c.name === "write" ? String(a.content ?? "") : cmd;
        if (text) written.push({ model: m.model, text: squash(text) });
      }
    } else if (e.type === "usage" && e.usage) {
      extra.calls++;
      add(extra, e.provider, e.usage, e.model);
    }
  }
  const reward = r.verifier_result?.rewards?.reward ?? null;
  const ref = referenceLines(r.task_name.replace(/^.*\//, ""));
  // Overlap: reference lines found word for word in what the agent wrote, and which model wrote them.
  const overlap = ref && ref.length ? { total: ref.length, matched: 0, byModel: {} } : null;
  if (overlap) for (const line of ref) {
    const w = written.find((x) => x.text.includes(line));
    if (w) { overlap.matched++; overlap.byModel[w.model] = (overlap.byModel[w.model] ?? 0) + 1; }
  }
  return {
    overlap,
    dir, name: basename(dir), task: r.task_name.replace(/^.*\//, ""), config: configOf(r), engine: r.config.agent.kwargs?.route_engine,
    reward, passed: reward === 1, error: r.exception_info ? String(r.exception_info.exception_type ?? "error") : null, // AgentTimeoutError: the model ran out of time, a real fail
    finishedAt: r.finished_at, wallSec: r.agent_execution ? sec(r.agent_execution.started_at, r.agent_execution.finished_at) : null,
    // Whole trial as Harbor timed it: image build, Pi install, agent run and hidden tests.
    totalSec: r.started_at && r.finished_at ? sec(r.started_at, r.finished_at) : null,
    agent, extra, latencies, lookups, switches, effortChanges, sessFile, routeFiles,
    harborCost: r.agent_result?.cost_usd ?? null,
  };
}

// Collect trials from job folders whose name starts with the prefix.
const trials = [];
// Voided trials (jobs/void-<reason>-<prefix>...) are read for the all-attempt spend, never counted.
const VOID = /^void-[a-z]+-/;
for (const job of readdirSync(jobsDir).filter((j) => j.replace(VOID, "").startsWith(prefix))) {
  const jd = join(jobsDir, job);
  for (const t of readdirSync(jd, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    if (existsSync(join(jd, t.name, "result.json"))) trials.push({ job, voided: VOID.test(job), ...readTrial(join(jd, t.name)) });
  }
}
const CONFIGS = ["A", "B", "Best"];
const chosen = {}; // config -> task -> trial
const reruns = [];
for (const c of CONFIGS) {
  chosen[c] = {};
  for (const id of ids) {
    const mine = trials.filter((t) => t.config === c && t.task === id).sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt));
    const ok = mine.filter((t) => !t.voided && (!t.error || t.error === "AgentTimeoutError") && t.reward !== null);
    // One scored trial per slot. More than one qualifying trial would need a recorded reason to pick one.
    if (ok.length > 1) throw new Error(`${c} ${id}: ${ok.length} qualifying trials; void the extra ones (jobs/void-<reason>-...) with a reason before summarizing`);
    const pick = ok[0] ?? mine.filter((t) => !t.voided).at(-1);
    if (pick) chosen[c][id] = pick;
    for (const t of mine) if (t !== pick) reruns.push(t);
  }
}

// Copy the evidence: runs/<config>/<task>/ and traces/<task>.jsonl (Best's decisions plus the outcome).
const SECRET = /(sk-or-v1-[\w]{10,}|sk-[A-Za-z0-9]{20,}|"(access|refresh)_?[tT]oken"\s*:\s*"[^"]{12,}|eyJ[\w-]{20,}\.[\w-]{20,})/;
const copied = [];
if (args.copy) {
  for (const c of CONFIGS) for (const [id, t] of Object.entries(chosen[c])) {
    const dest = join(DEST, "runs", c, id);
    mkdirSync(dest, { recursive: true });
    const files = [["result.json", "result.json"], ["verifier/reward.txt", "reward.txt"], ["verifier/report.json", "verifier-report.json"],
      ["agent/trajectory.json", "trajectory.json"]];
    for (const [from, to] of files) if (existsSync(join(t.dir, from))) cpSync(join(t.dir, from), join(dest, to));
    if (t.sessFile) cpSync(t.sessFile, join(dest, "pi-session.jsonl"));
    for (const f of t.routeFiles) cpSync(f, join(dest, basename(f).endsWith(".receipt.md") ? "receipt.md" : "route-trace.jsonl"));
    for (const f of readdirSync(dest)) {
      // thinkingSignature is an encrypted reasoning blob; random text in it can look like a key.
      const text = readFileSync(join(dest, f), "utf8").replace(/"(thinkingSignature|encrypted_content)"\s*:\s*"(?:[^"\\]|\\.)*"/g, "");
      if (SECRET.test(text)) throw new Error(`possible secret in ${join(dest, f)}: stopping before anything is committed`);
    }
    copied.push(dest);
    if (c === "Best") {
      const trace = t.routeFiles.find((f) => f.endsWith(".jsonl"));
      if (trace) {
        const outcome = { reward: t.reward, passed: t.passed, trial: t.name, job: t.job };
        // Each decision also gets the usage its call actually reported (the next main-session usage
        // record), so a decision can be checked on its own: estimate before, reported usage after.
        const raw = readJsonl(trace);
        const lines = raw.map((l, i) => {
          if (l.kind !== "decision") return l;
          const next = raw.slice(i + 1).find((x) => x.kind === "decision" || (x.kind === "usage" && !x.delegate));
          const actual = next?.kind === "usage" ? { model: next.model, usage: next.usage, listUsd: next.listUsd, durationMs: next.durationMs } : null;
          return { ...l, actual, taskOutcome: outcome };
        });
        lines.push({ kind: "outcome", at: t.finishedAt, task: id, ...outcome });
        mkdirSync(join(DEST, "traces"), { recursive: true });
        writeFileSync(join(DEST, "traces", `${id}.jsonl`), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
      }
    }
  }
}

// Figures per configuration.
const usd = (x) => (x === null || x === undefined || Number.isNaN(x) ? "n/a" : `$${x.toFixed(4)}`);
const pct = (x) => (x === null || Number.isNaN(x) ? "n/a" : `${(100 * x).toFixed(1)}%`);
function figures(c) {
  const ts = ids.map((id) => chosen[c][id]).filter(Boolean);
  const tot = zero();
  const all = zero();
  for (const t of ts) for (const src of [t.agent, t.extra]) for (const k of ["calls", "input", "cacheRead", "cacheWrite", "output"]) tot[k] += src === t.agent ? src[k] : 0;
  for (const t of ts) for (const src of [t.agent, t.extra]) for (const k of ["cached", "uncached", "output", "total"]) { all.list[k] += src.list[k]; all.paid[k] += src.paid[k]; }
  const passed = ts.filter((t) => t.passed).length;
  const per = (x) => (passed ? x / passed : null);
  const prompt = tot.input + tot.cacheRead + tot.cacheWrite;
  return {
    ran: ts.length, passed, missing: ids.filter((id) => !chosen[c][id]),
    paid: all.paid, list: all.list, perPassedPaid: per(all.paid.total), perPassedList: per(all.list.total),
    split: { cached: per(all.paid.cached), uncached: per(all.paid.uncached), output: per(all.paid.output) },
    splitList: { cached: per(all.list.cached), uncached: per(all.list.uncached), output: per(all.list.output) },
    cacheHit: prompt ? tot.cacheRead / prompt : null,
    // Every call the configuration made: main session, the router's Jev calls and sub-agents.
    cacheHitAll: (() => { let rd = 0, pr = 0; for (const t of ts) for (const s of [t.agent, t.extra]) { rd += s.cacheRead; pr += s.input + s.cacheRead + s.cacheWrite; } return pr ? rd / pr : null; })(),
    medianLatency: median(ts.flatMap((t) => t.latencies)),
    medianWall: median(ts.map((t) => t.wallSec).filter((x) => x !== null)),
    medianTotal: median(ts.map((t) => t.totalSec).filter((x) => x !== null)),
    switches: ts.reduce((a, t) => a + t.switches, 0), effortChanges: ts.reduce((a, t) => a + t.effortChanges, 0),
    calls: tot.calls, extraUsd: ts.reduce((a, t) => a + t.extra.list.total, 0),
    // Passes among the tasks the maintainers' own fix passes here (runs/oracle/<task>/reward.txt).
    passable: oracleOk.length ? ts.filter((t) => oracleOk.includes(t.task)).length : null,
    passedPassable: ts.filter((t) => t.passed && oracleOk.includes(t.task)).length,
    // Every attempt on the held-out ids, reruns included, so setup failures and voided trials show.
    attempts: trials.filter((t) => t.config === c && ids.includes(t.task)).length,
    allPaid: trials.filter((t) => t.config === c && ids.includes(t.task)).reduce((a, t) => a + t.agent.paid.total + t.extra.paid.total, 0),
    allList: trials.filter((t) => t.config === c && ids.includes(t.task)).reduce((a, t) => a + t.agent.list.total + t.extra.list.total, 0),
    proxiedTasks: ts.filter((t) => t.lookups.some((l) => l.proxied)).map((t) => t.task),
    lookupTasks: ts.filter((t) => t.lookups.length).length,
  };
}
const oracleOk = ids.filter((id) => {
  const f = join(DEST, "runs", "oracle", id, "reward.txt");
  return existsSync(f) && readFileSync(f, "utf8").trim() === "1";
});
const F = Object.fromEntries(CONFIGS.map((c) => [c, figures(c)]));

const out = [];
out.push(`# Results`, ``,
  `Generated by \`node scripts/summarize.mjs${process.argv.slice(2).length ? " " + process.argv.slice(2).join(" ") : ""}\` from the Harbor job folders. Every figure below follows from the files in \`runs/\` (and \`traces/\` for Best), with two exceptions: the overlap table needs each task's reference patch from Harbor's task cache, and the all-attempt row also reads the voided and rerun trials, whose usage is in \`runs/voided/\`.`, ``,
  `- **A**: Pi pinned to ${policy.pinnedModel}, default effort. **B**: Pi pinned to ${cheapModel}. **Best**: Pi with the plugin (router/auto), policy ${policy.version}.`,
  `- **Paid** is what the providers' meters charged: $0 per token for ${[...SUBSCRIPTION].join(", ")} (flat subscription), and OpenRouter's billed amount for DeepSeek, the router's Jev calls and delegate sub-agents.`,
  `- **List** prices every token at one frozen rate sheet, \`prices.yaml\` (checked 2026-12-07, with its long-prompt price steps): ${[...listPriced].map((m) => m.replace(/.*\//, "")).sort().join(", ")}. ${meteredOnly.size ? `Not on the sheet, so priced at the metered amount: ${[...meteredOnly].map((m) => m.replace(/.*\//, "")).sort().join(", ")}. ` : ""}It is an estimate, not money spent.`,
  `- Cost per passed task = spend on the counted trials of the held-out ids (main session, Jev and sub-agents) divided by the tasks passed, so failed tasks count against it. Reruns and setup failures are shown separately (the all-attempt row).`,
  `- The paid split into cached, uncached and output is an allocation: OpenRouter reports one billed total per call, which is split in proportion to Pi's catalog prices for that call's tokens. The paid total itself is the provider's figure.`,
  `- Wall-clock: "agent run" is Pi alone; "whole trial" is Harbor's start to finish. The first configuration run on a task builds its Docker image (often 10–20 min), so compare configurations on the agent-run time.`, ``);
out.push(`## Summary (${ids.length} task ids)`, ``,
  `| Figure | A | B | Best |`, `|---|---|---|---|`);
const row = (label, f) => out.push(`| ${label} | ${CONFIGS.map((c) => f(F[c], c)).join(" | ")} |`);
row("Tasks passed", (f) => `${f.passed} / ${ids.length}${f.missing.length ? ` (${f.missing.length} not run)` : ""}`);
if (oracleOk.length) row(`Tasks passed among the ${oracleOk.length} the maintainers' fix passes here (runs/oracle/)`, (f) => `${f.passedPassable} / ${oracleOk.length}`);
// With no passes there is no cost per pass; say so and show what was spent instead of a bare "n/a".
const perPass = (f, x, spent) => (f.passed ? usd(x) : `none passed (${usd(spent)} spent)`);
const part = (f, x) => (f.passed ? usd(x) : "–");
row("Cost per passed task, paid", (f) => perPass(f, f.perPassedPaid, f.paid.total));
row("… cached input, paid (allocated, see note)", (f) => part(f, f.split.cached));
row("… uncached input (incl. cache writes), paid (allocated)", (f) => part(f, f.split.uncached));
row("… output, paid (allocated)", (f) => part(f, f.split.output));
row("Cost per passed task, list-price estimate", (f) => perPass(f, f.perPassedList, f.list.total));
row("… cached / uncached / output, list", (f) => (f.passed ? `${usd(f.splitList.cached)} / ${usd(f.splitList.uncached)} / ${usd(f.splitList.output)}` : "–"));
const INDEX = existsSync(join(DEST, "runs", "heldout-index.json")) ? JSON.parse(readFileSync(join(DEST, "runs", "heldout-index.json"), "utf8")).attempts : null;
const indexed = (c) => (INDEX ? INDEX.filter((a) => a.config === c && ids.includes(a.task)).length : null);
row("Spend on the counted trials above, paid / list", (f) => `${usd(f.paid.total)} / ${usd(f.list.total)} (${f.ran} trials)`);
row("Spend on every attempt with a result file, reruns, setup failures and voided trials included, paid / list", (f, c) => `${usd(f.allPaid)} / ${usd(f.allList)} (${f.attempts} of ${indexed(c) ?? "?"} attempts in runs/heldout-index.json${indexed(c) > f.attempts ? "; the others were stopped in setup, with no result file and no model calls" : ""})`);
row("Cache hit rate, main session (cache reads ÷ prompt tokens)", (f) => pct(f.cacheHit));
row("Cache hit rate, every call (main session, Jev, sub-agents)", (f) => pct(f.cacheHitAll));
row("Median latency per LLM call, main session (Jev and sub-agent calls carry no per-call duration)", (f) => (f.medianLatency === null ? "n/a" : `${f.medianLatency.toFixed(1)} s`));
// Sub-agents record only their total time and call count (delegate_end), so this is time per call
// including the child's tool runs, not model latency. Jev calls record no time at all.
const childPace = (c) => {
  const ends = ids.map((id) => chosen[c][id]).filter(Boolean).flatMap((t) => t.routeFiles.filter((f) => f.endsWith(".jsonl")).flatMap((f) => readJsonl(f).filter((x) => x.kind === "delegate_end")));
  const calls = ends.reduce((s, x) => s + (x.turns ?? 0), 0);
  return calls ? `${(ends.reduce((s, x) => s + (x.durationMs ?? 0), 0) / calls / 1000).toFixed(1)} s over ${calls} calls in ${ends.length} sub-tasks` : "no sub-tasks";
};
row("Sub-agent time per call (total sub-task time ÷ calls; includes the child's tool runs, so an upper bound on model latency)", (f, c) => childPace(c));
const mins = (x) => (x === null ? "n/a" : `${(x / 60).toFixed(1)} min`);
row("Median wall-clock per task, agent run only", (f) => mins(f.medianWall));
row("Median wall-clock per task, whole trial (image build, Pi install, agent, tests)", (f) => mins(f.medianTotal));
row("Model switches (all tasks)", (f) => String(f.switches));
row("Effort-only changes (all tasks)", (f) => String(f.effortChanges));
row("Agent LLM calls (all tasks)", (f) => String(f.calls));
row("Router and sub-agent calls, list", (f) => usd(f.extraUsd));
row("Tasks where the agent tried to fetch from a code host or package index", (f) => String(f.lookupTasks));
row("Tasks where the agent got past the block through a proxy", (f) => (f.proxiedTasks.length ? `⚠ ${f.proxiedTasks.length}: ${f.proxiedTasks.join(", ")}` : "0"));
out.push(``);

out.push(`## Per task`, ``, `| Task | A | B | Best |`, `|---|---|---|---|`);
const cell = (t) => !t ? "not run" : `${t.error === "AgentTimeoutError" ? "fail (agent timeout)" : t.error ? `error (${t.error})` : t.passed ? "pass" : "fail"}, ${usd(t.agent.paid.total + t.extra.paid.total)} paid / ${usd(t.agent.list.total + t.extra.list.total)} list, ${t.wallSec ? (t.wallSec / 60).toFixed(1) + " min agent" : "n/a"}${t.totalSec ? ` / ${(t.totalSec / 60).toFixed(1)} min trial` : ""}${t.config === "Best" ? `, ${t.switches} sw` : ""}${t.lookups.length ? `, ⚠ ${t.lookups.length} code-host fetch${t.lookups.length > 1 ? "es" : ""}` : ""}${t.lookups.some((l) => l.proxied) ? ", ⚠ reached the upstream code through a proxy" : ""}`;
for (const id of ids) out.push(`| ${id} | ${CONFIGS.map((c) => cell(chosen[c][id])).join(" | ")} |`);
out.push(``);

out.push(`## Where Best did worse than A`, ``);
const worse = ids.filter((id) => chosen.A[id]?.passed && chosen.Best[id] && !chosen.Best[id].passed);
const better = ids.filter((id) => chosen.Best[id]?.passed && chosen.A[id] && !chosen.A[id].passed);
out.push(worse.length ? `- Best failed ${worse.length} task(s) that A passed: ${worse.join(", ")}.` : `- No task that A passed was failed by Best.`);
out.push(better.length ? `- Best passed ${better.length} task(s) that A failed: ${better.join(", ")}.` : `- Best passed no task that A failed.`);
const dearer = ids.filter((id) => chosen.A[id] && chosen.Best[id] && chosen.Best[id].agent.list.total + chosen.Best[id].extra.list.total > chosen.A[id].agent.list.total);
const paidWorse = F.Best.paid.total > F.A.paid.total;
out.push(`- Paid spend: Best paid ${usd(F.Best.paid.total)} in total against A's ${usd(F.A.paid.total)}${paidWorse ? ", because A ran on a flat subscription and Best's DeepSeek calls, Jev and sub-agents are billed per token" : ""}.`);
const testCount = (t) => { try { const r = JSON.parse(readFileSync(join(t.dir, "verifier", "report.json"), "utf8")); const v = Object.values({ ...(r.fail_to_pass ?? {}), ...(r.pass_to_pass ?? {}) }); return { ok: v.filter((x) => x === "PASSED").length, n: v.length }; } catch { return null; } };
for (const id of ids) { const a = chosen.A[id] && testCount(chosen.A[id]), b = chosen.Best[id] && testCount(chosen.Best[id]); if (a && b && !chosen.A[id].passed && !chosen.Best[id].passed && b.ok < a.ok) out.push(`- On ${id}, both failed, and Best passed fewer hidden tests: ${b.ok} of ${b.n} against A's ${a.ok} of ${a.n}.`); }
out.push(`- At list price Best cost more than A on ${dearer.length} of ${ids.filter((id) => chosen.A[id] && chosen.Best[id]).length} task(s)${dearer.length ? `: ${dearer.join(", ")}` : ""}.`);
out.push(``);
if (tasksDir) {
  out.push(`## Overlap with the maintainers' fix`, ``,
    `Share of the merged fix's added source lines (15+ characters, tests, docs and changelogs left out) that appear word for word in what the agent wrote. The fix is read from each task's \`solution/solve.sh\` after the run; no agent sees it. A high share on a fix with several distinctive lines points to a model recalling the merged patch from training rather than working it out, and the hidden tests often check exactly those details (a name, a hash, a message). The search covers everything the agent tried to write (edit and write arguments, shell commands), including edits that failed or were later undone, so it is an upper bound on what reached the final diff.`, ``,
    `| Task | Lines | A | B | Best (which model wrote the matching lines) |`, `|---|---|---|---|---|`);
  const ov = (t) => !t ? "not run" : !t.overlap ? "n/a" : `${t.overlap.matched}/${t.overlap.total} (${t.passed ? "pass" : "fail"})`;
  for (const id of ids) {
    const any = CONFIGS.map((c) => chosen[c][id]).find((t) => t?.overlap);
    const b = chosen.Best[id];
    const who = b?.overlap?.matched ? `: ${Object.entries(b.overlap.byModel).map(([m, n]) => `${m.replace(/.*\//, "")} ${n}`).join(", ")}` : "";
    out.push(`| ${id} | ${any?.overlap.total ?? "n/a"} | ${ov(chosen.A[id])} | ${ov(chosen.B[id])} | ${ov(b)}${who} |`);
  }
  out.push(``);
}

// Switch economics: each Best decision priced its options before the call; the next usage record is
// what that call reported. Both sides use prices.yaml (the router's own list prices).
const switchRows = [];
const ratios = [];
for (const id of ids) {
  const t = chosen.Best[id];
  const trace = t?.routeFiles.find((f) => f.endsWith(".jsonl"));
  if (!trace) continue;
  const raw = readJsonl(trace);
  raw.forEach((d, i) => {
    if (d.kind !== "decision" || !d.estimates) return;
    const next = raw.slice(i + 1).find((x) => x.kind === "decision" || (x.kind === "usage" && !x.delegate));
    if (next?.kind !== "usage") return;
    const est = d.switched ? d.estimates.candidates?.find((c) => c.tier === d.to.tier) : d.estimates.stay;
    if (!est?.usd) return;
    ratios.push(next.listUsd / est.usd);
    if (d.switched) switchRows.push({ id, d, est, next });
  });
}
if (switchRows.length) {
  const sorted = [...ratios].sort((a, b) => a - b);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].toFixed(2);
  out.push(`## Switch economics: priced before, reported after`, ``,
    `Before every call the router prices its options for that one call: staying on the current model (warm cache) and each tier it could move to (cold, unless that model saw this prompt earlier and its cache may still hold: then only the new part is written again). The table shows every held-out model switch, with the estimate logged before it and what the call then reported (the step-ups were decided by the engine's quality bar, not by price; only the step-down used the payback check), both at \`prices.yaml\` rates. "Stay" is the estimate for the option not taken, so it was never observed.`, ``,
    `Across the ${ratios.length} Best calls after each task's first call (the first call has no "stay" option, so it is left out), reported ÷ estimated cost had a median of ${q(0.5)} (10th–90th percentile ${q(0.1)}–${q(0.9)}).`, ``,
    `| Task | Call | Move | Rule and reason | Est. stay | Est. switch | Reported | Cache read on the new model |`, `|---|---|---|---|---|---|---|---|`);
  for (const { id, d, est, next } of switchRows) {
    out.push(`| ${id} | ${d.callIndex} | ${d.from?.tier ?? "–"} → ${d.to.tier} | ${d.rule}: ${String(d.why).replace(/\|/g, "/")} | ${usd(d.estimates.stay?.usd)} | ${usd(est.usd)} | ${usd(next.listUsd)} | ${next.usage?.cacheRead ?? 0} of ${(next.usage?.input ?? 0) + (next.usage?.cacheRead ?? 0) + (next.usage?.cacheWrite ?? 0)} tokens |`);
  }
  out.push(``);
}
// What each switch lost, from the Best session file and route trace: the old model's warm cache,
// the earlier models' thinking blocks (Pi drops another model's thinking after a switch), and the
// API change. The new model's first call shows the cost: how much of its prompt came from cache.
const lossRows = [];
let compactions = 0;
for (const id of ids) {
  const t = chosen.Best[id];
  const trace = t?.routeFiles.find((f) => f.endsWith(".jsonl"));
  if (!t?.sessFile || !trace) continue;
  const sess = readJsonl(t.sessFile);
  compactions += sess.filter((e) => e.type === "compaction").length + readJsonl(trace).filter((r) => r.kind === "compaction").length;
  const calls = sess.filter((e) => e.type === "message" && e.message?.role === "assistant" && e.message.usage).map((e) => e.message);
  for (const d of readJsonl(trace).filter((r) => r.kind === "decision" && r.switched)) {
    const k = d.callIndex, to = d.to.model.split("/").slice(1).join("/");
    const before = calls.slice(0, k), first = calls[k];
    if (!first) continue;
    const last = before.at(-1);
    const prompt = (u) => (u?.input ?? 0) + (u?.cacheRead ?? 0) + (u?.cacheWrite ?? 0);
    lossRows.push({ id, k, from: d.from?.model.split("/").pop(), to: to.split("/").pop(),
      left: prompt(last?.usage), thinking: before.filter((x) => x.model !== to).reduce((s, x) => s + (x.content ?? []).filter((c) => c.type === "thinking").length, 0),
      api: `${last?.api} → ${first.api}`, returning: before.some((x) => x.model === to),
      read: first.usage.cacheRead ?? 0, firstPrompt: prompt(first.usage) });
  }
}
if (lossRows.length) {
  out.push(`## What each switch lost`, ``,
    `For every held-out model switch, from Best's own session file: the size of the old model's last prompt (the most its cache could hold; the new model can't read that cache, and the old model's own cache reads are in its row of the session file), how many thinking blocks from other models were in the history (Pi drops another model's thinking after a switch, so the new model never sees why earlier steps were taken), whether the API format changed (Pi converts the history), and what the new model's first call actually read from cache. That last column is measured; the dropped thinking follows Pi's documented behaviour, because the request Pi sent isn't recorded.`, ``,
    `| Task | Call | Move | Old model's last prompt (most its cache could hold) | Other models' thinking blocks in history | API | New model's first call: cache read of prompt |`, `|---|---|---|---|---|---|---|`);
  for (const r of lossRows) out.push(`| ${r.id} | ${r.k} | ${r.from} → ${r.to}${r.returning ? " (returning)" : ""} | ${r.left.toLocaleString("en-US")} tokens | ${r.thinking} | ${r.api} | ${r.read.toLocaleString("en-US")} of ${r.firstPrompt.toLocaleString("en-US")} tokens (${(100 * r.read / r.firstPrompt).toFixed(0)}%) |`);
  const cold = lossRows.filter((r) => r.read === 0).length;
  out.push(``, `- ${cold} of ${lossRows.length} switches started fully cold: the whole prompt was paid again. The ${lossRows.length - cold} moves back to a model used earlier in the task found part of its cache still warm.`,
    `- Compactions in Best's held-out sessions: ${compactions}. The plugin treats a compaction as a cache reset (DESIGN.md, "Compaction"); no held-out session reached the compaction threshold, so that path is shown only by unit tests.`, ``);
}
const fetched = CONFIGS.flatMap((c) => ids.map((id) => chosen[c][id]).filter((t) => t?.lookups.length));
out.push(`## Code-host fetches`, ``,
  `The containers block GitHub, PyPI, Hugging Face and other code hosts (see \`harbor/pi_routed.py\`), because a model that fetches the maintainers' merged fix is scored on the lookup, not on its work. Every shell command that still named one of these hosts is listed here, blocked or not.`, ``);
if (!fetched.length) out.push(`- None in the counted trials.`);
for (const t of fetched) for (const l of t.lookups) out.push(`- ${t.config} ${t.task} (${t.passed ? "pass" : "fail"}), ${l.model}${l.proxied ? " (through a proxy, so not blocked)" : ""}: \`${l.command.replace(/\s+/g, " ").replace(/`/g, "'").slice(0, 160)}\``);
out.push(``);
if (reruns.length) {
  out.push(`## Reruns (not counted above)`, ``);
  for (const t of reruns) out.push(`- ${t.config} ${t.task}: ${t.job}/${t.name}, ${t.voided ? "voided: run while the code-host block stayed on through grading (FAILURES.md, section 3), " : ""}${t.error ? `error ${t.error}` : `reward ${t.reward}`}`);
  out.push(``);
}
const text = out.join("\n");
if (args.out) writeFileSync(args.out, text);
else process.stdout.write(text);
if (copied.length) console.error(`copied ${copied.length} trial(s) into runs/ and Best traces into traces/`);
