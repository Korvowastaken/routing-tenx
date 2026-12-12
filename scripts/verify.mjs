#!/usr/bin/env node
// Checks RESULTS.md and FAILURES.md against the committed evidence only (runs/, runs/predictions/,
// prices.yaml), so it works from a clean checkout with no Harbor job folders.
//
//   node scripts/verify.mjs
//
// It recomputes: tasks passed per configuration (from each trial's reward.txt), passes among the
// tasks the reference fix passes (runs/oracle/), total list-price spend (every token at prices.yaml;
// Jev at its metered cost), paid spend (provider meter; $0 for the openai-codex subscription), and
// the prediction outcomes and Brier score (from runs/predictions/). It then compares each figure
// with the one printed in RESULTS.md or runs/predictions/SCORES.md and exits 1 on any mismatch.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse } from "yaml";

const ROOT = resolve(import.meta.dirname, "..");
const PRICES = parse(readFileSync(join(ROOT, "prices.yaml"), "utf8")).models;
const SUBSCRIPTION = new Set(["openai-codex"]);
const CONFIGS = ["A", "B", "Best"];
const lines = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean);
const money = (x) => `$${x.toFixed(4)}`;

function cost(model, provider, u) {
  const c = u.cost ?? {};
  const p = PRICES[String(model ?? "").split("/").pop()];
  let list = c.total ?? 0;
  if (p) {
    const prompt = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
    const step = (p.above ?? []).filter((s) => prompt > s.tokens).reduce((m, s) => Math.max(m, s.multiplier), 1);
    list = (((u.input ?? 0) * p.input + (u.cacheRead ?? 0) * p.cacheRead + (u.cacheWrite ?? 0) * p.cacheWrite + (u.output ?? 0) * p.output) * step) / 1e6;
  }
  return { list, paid: SUBSCRIPTION.has(provider) ? 0 : c.total ?? 0 };
}

const oracle = readdirSync(join(ROOT, "runs/oracle")).filter((t) => readFileSync(join(ROOT, "runs/oracle", t, "reward.txt"), "utf8").trim() === "1");
const got = {};
for (const c of CONFIGS) {
  const tasks = readdirSync(join(ROOT, "runs", c));
  let passed = 0, passable = 0, list = 0, paid = 0;
  const perTask = {};
  for (const t of tasks) {
    const dir = join(ROOT, "runs", c, t);
    const ok = Number(readFileSync(join(dir, "reward.txt"), "utf8").trim()) === 1;
    passed += ok; if (ok && oracle.includes(t)) passable++;
    const before = { list, paid };
    for (const l of lines(join(dir, "pi-session.jsonl"))) {
      const e = JSON.parse(l);
      if (e.type === "message" && e.message?.role === "assistant" && e.message.usage) {
        const x = cost(e.message.model, e.message.provider, e.message.usage); list += x.list; paid += x.paid;
      } else if (e.type === "usage" && e.usage) {
        const x = cost(e.model, e.provider, e.usage); list += x.list; paid += x.paid;
      }
    }
    const res = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    const outcome = res.exception_info?.exception_type === "AgentTimeoutError" ? "fail (agent timeout)" : ok ? "pass" : "fail";
    perTask[t] = `${outcome}, ${money(paid - before.paid)} paid / ${money(list - before.list)} list`;
  }
  got[c] = { tasks: tasks.length, passed, passable, list, paid, perTask };
}

const results = readFileSync(join(ROOT, "RESULTS.md"), "utf8");
const rowOf = (label) => results.split("\n").find((l) => l.startsWith(`| ${label}`))?.split("|").slice(2, 5).map((s) => s.trim());
const checks = [];
const check = (what, want, have) => checks.push({ what, ok: want === have, want, have });
const passedRow = rowOf("Tasks passed |") ?? rowOf("Tasks passed");
const passableRow = rowOf("Tasks passed among");
const spendRow = rowOf("Spend on the counted trials above, paid / list")?.map((x) => x.replace(/ \(\d+ trials\)$/, ""));
CONFIGS.forEach((c, i) => {
  const g = got[c];
  check(`${c} tasks passed`, passedRow?.[i], `${g.passed} / ${g.tasks}`);
  check(`${c} passes among the ${oracle.length} the reference fix passes`, passableRow?.[i], `${g.passable} / ${oracle.length}`);
  check(`${c} total spend, paid / list`, spendRow?.[i], `${money(g.paid)} / ${money(g.list)}`);
});

// The all-attempt row: counted trials plus the voided ones in runs/voided/ (setup failures made no model calls).
const allRow = rowOf("Spend on every attempt with a result file");
CONFIGS.forEach((c, i) => {
  let list = got[c].list, paid = got[c].paid;
  const vd = join(ROOT, "runs", "voided", c);
  if (existsSync(vd)) for (const t of readdirSync(vd)) {
    const f = join(vd, t, "pi-session.jsonl");
    if (!existsSync(f)) continue;
    for (const l of lines(f)) { const e = JSON.parse(l);
      if (e.type === "message" && e.message?.role === "assistant" && e.message.usage) { const x = cost(e.message.model, e.message.provider, e.message.usage); list += x.list; paid += x.paid; }
      else if (e.type === "usage" && e.usage) { const x = cost(e.model, e.provider, e.usage); list += x.list; paid += x.paid; } }
  }
  check(`${c} spend on every attempt, paid / list`, allRow?.[i]?.split(" (")[0], `${money(paid)} / ${money(list)}`);
});

// Every per-task cell: outcome, paid and list cost.
const taskRows = Object.fromEntries(results.split("\n").filter((l) => /^\| [\w.-]+__[\w.-]+ \|/.test(l) && !/^\| [\w.-]+__[\w.-]+ \| \d+ \|/.test(l)).map((l) => { const p = l.split("|").map((s) => s.trim()); return [p[1], p.slice(2, 5)]; }));
for (const c of CONFIGS) for (const [t, want] of Object.entries(got[c].perTask)) {
  const cell = taskRows[t]?.[CONFIGS.indexOf(c)] ?? "";
  check(`${c} ${t}`, cell.split(", ").slice(0, 2).join(", "), want);
}

// Predictions: outcomes from the committed extract and lookups, then the Brier score.
const P = { S1: 0.02, S2: 0.01, S3: 0.05 };
const ex = lines(join(ROOT, "runs/predictions/extract.jsonl")).map((l) => JSON.parse(l));
const best = ex.filter((r) => r.config === "Best");
// Every held-out task must have an eligible Best session (and B for S3); an empty extract proves nothing.
const HELD = [...new Set(readFileSync(join(ROOT, "HELDOUT.md"), "utf8").match(/[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+-[0-9]+(_[a-z]+)?/g) ?? [])];
const covered = (cfg) => HELD.every((t) => ex.some((r) => r.config === cfg && r.task === t));
check("every held-out task has an eligible A, B and Best session in the prediction extract", ["A", "B", "Best"].every(covered) ? "yes" : "no", "yes");
const s1 = covered("Best") && best.every((r) => r.routeTrace && r.sessionCompactions + r.routeCompactions === 0) ? 0 : null;
const s2 = covered("Best") && best.every((r) => r.routeTrace && r.policyPaths?.length > 0 && r.policyPaths.every((p) => p === "/installed-agent/routed-harness/policy.yaml")) ? 0 : null;
const look = lines(join(ROOT, "runs/predictions/s3-lookups.jsonl")).map((l) => JSON.parse(l));
// S3: join every candidate's generation id to its saved provider record.
const byId = new Map(look.map((r) => [r.id, r]));
const cands = ex.flatMap((r) => r.s3CandidateIds ?? []);
const recs = cands.map((id) => (id ? byId.get(id) : undefined));
const s3 = !covered("B") || !covered("Best") ? null : recs.some((r) => r && !r.error && r.native_tokens_cached > 0) ? 1 : recs.every((r) => r && !r.error && r.native_tokens_cached === 0) ? 0 : null;
check("every S3 candidate has a provider record with the same generation id", recs.filter(Boolean).length + " of " + cands.length, cands.length + " of " + cands.length);
const outcomes = { S1: s1, S2: s2, S3: s3 };
const scored = Object.entries(outcomes).filter(([, o]) => o !== null);
const brier = scored.reduce((a, [k, o]) => a + (P[k] - o) ** 2, 0) / scored.length;
const scores = readFileSync(join(ROOT, "runs/predictions/SCORES.md"), "utf8");
check("Brier score in runs/predictions/SCORES.md", scores.match(/Brier score over \d+ scorable prediction\(s\): ([\d.]+)/)?.[1], brier.toFixed(4));
check("FAILURES.md states the same Brier score", readFileSync(join(ROOT, "FAILURES.md"), "utf8").includes(`**${brier.toFixed(4)}**`) ? "yes" : "no", "yes");

for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"}  ${c.what}: ${c.ok ? c.have : `RESULTS says ${c.want}, files give ${c.have}`}`);
console.log(`\nPredictions: S1 ${s1}, S2 ${s2}, S3 ${s3} (null = unscorable); Brier ${brier.toFixed(4)} over ${scored.length}.`);
const bad = checks.filter((c) => !c.ok).length;
console.log(bad ? `\n${bad} mismatch(es).` : `\nAll ${checks.length} checks match.`);
process.exit(bad ? 1 : 0);
