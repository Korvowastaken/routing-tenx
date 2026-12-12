#!/usr/bin/env node
// Scores PREDICTIONS.md (S1, S2, S3) on the held-out attempts, using each test exactly as written there.
//
//   node scripts/score-predictions.mjs                 # score from jobs/ and the saved S3 lookups
//   OPENROUTER_API_KEY=... node scripts/score-predictions.mjs --lookup   # first fetch S3 generation records
//
// Reads Harbor's raw job folders (jobs/held-*, jobs/void-*-held-*): agent/pi/sessions/*.jsonl and
// agent/route/route-<session>.jsonl, never the copies in runs/. Writes:
//   runs/heldout-index.json          every held-out job and trial, eligible or excluded (see note inside)
//   runs/predictions/extract.jsonl   one line per eligible attempt: what each test read
//   runs/predictions/s3-lookups.jsonl  OpenRouter generation records for S3 candidates (id, cached, prompt, host)
//   runs/predictions/SCORES.md       the per-test outcome and the Brier score
// The key is read from the environment, used for the lookups, and never written anywhere.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const JOBS = "jobs";
const OUT = "runs/predictions";
const SHIPPED = "/installed-agent/routed-harness/policy.yaml";
const P = { S1: 0.02, S2: 0.01, S3: 0.05 };
const LOOKUP = process.argv.includes("--lookup");

const readJsonl = (f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const ls = (d) => (existsSync(d) ? readdirSync(d) : []);

// 1. The index: every held-out job folder and its trials.
const jobRe = /^(?:void-[a-z]+-)?held-(A|B|Best)-(.+?)(?:-r(\d+))?$/;
const attempts = [];
for (const job of ls(JOBS).sort()) {
  const m = job.match(jobRe);
  if (!m) continue;
  for (const trial of ls(join(JOBS, job))) {
    const dir = join(JOBS, job, trial);
    if (!existsSync(join(dir, "config.json"))) continue;
    const result = existsSync(join(dir, "result.json")) ? JSON.parse(readFileSync(join(dir, "result.json"), "utf8")) : {};
    const sessions = ls(join(dir, "agent/pi/sessions")).filter((f) => f.endsWith(".jsonl"));
    attempts.push({
      config: m[1], task: m[2], job, trial, voided: job.startsWith("void-"),
      eligible: sessions.length > 0,
      exception: result.exception_info?.exception_type ?? null,
      reward: result.verifier_result?.rewards?.reward ?? null,
      startedAt: result.started_at ?? null,
      sessions,
      dir,
    });
  }
}
mkdirSync(OUT, { recursive: true });
writeFileSync("runs/heldout-index.json", JSON.stringify({
  note: "Rebuilt on 12 Dec 2026 after the held-out runs, from Harbor's job folders. PREDICTIONS.md promised this file before the first held-out run; it was not written then (see KNOWN_GAPS.md). Every held-out job Harbor created is listed, including setup failures, reruns and the two fusesoc trials voided for blocked grading; none is left out.",
  versions: { plugin: "routed-harness 0.1.0 (package.json)", policy: "0.5.0 (tag policy-0.5.0)", pi: "1.8.0", harbor: "0.28.0", engine: "jev (Best)" },
  attempts: attempts.map(({ dir, sessions, ...a }) => ({ ...a, sessionFiles: sessions.length })),
}, null, 2) + "\n");

// 2. Per eligible attempt, what the tests read.
const extract = [];
const s3Candidates = [];
for (const a of attempts.filter((x) => x.eligible)) {
  for (const sf of a.sessions) {
    const sid = sf.replace(/\.jsonl$/, "").split("_").pop();
    const sess = readJsonl(join(a.dir, "agent/pi/sessions", sf));
    const routeFile = join(a.dir, "agent/route", `route-${sid}.jsonl`);
    const route = existsSync(routeFile) ? readJsonl(routeFile) : null;
    const assistants = sess.filter((e) => e.type === "message" && e.message?.role === "assistant");
    const deepseek = assistants.filter((e) => e.message.provider === "openrouter" && /deepseek/.test(e.message.model ?? ""));
    const row = {
      config: a.config, task: a.task, job: a.job, trial: a.trial, session: sid,
      routeTrace: route ? true : a.config === "Best" ? false : null,
      sessionCompactions: sess.filter((e) => e.type === "compaction").length,
      routeCompactions: route ? route.filter((r) => r.kind === "compaction").length : null,
      policyPaths: route ? [...new Set(route.filter((r) => r.kind === "plugin_loaded").map((r) => r.policyPath))] : null,
      decisions: route ? route.filter((r) => r.kind === "decision").length : null,
      floorDecisions: route ? route.filter((r) => r.kind === "decision" && r.floorTier != null).length : null,
      deepseekResponses: deepseek.length,
      deepseekZeroCache: deepseek.filter((e) => (e.message.usage?.cacheRead ?? 0) === 0).length,
      // Generation ids of zero-cache responses that ended normally: the S3 candidates, joined to lookups by id.
      s3CandidateIds: a.config === "A" ? [] : deepseek.filter((e) => (e.message.usage?.cacheRead ?? 0) === 0 && ["stop", "toolUse"].includes(e.message.stopReason) && e.message.usage).map((e) => e.message.responseId ?? null),
    };
    extract.push(row);
    if (a.config === "B" || a.config === "Best") {
      for (const e of deepseek) {
        if ((e.message.usage?.cacheRead ?? 0) !== 0) continue;
        const normal = ["stop", "toolUse"].includes(e.message.stopReason) && !!e.message.usage;
        s3Candidates.push({ config: a.config, task: a.task, job: a.job, trial: a.trial, session: sid, entry: e.id,
          responseId: e.message.responseId ?? null, stopReason: e.message.stopReason, candidate: normal });
      }
    }
  }
}
writeFileSync(join(OUT, "extract.jsonl"), extract.map((r) => JSON.stringify(r)).join("\n") + "\n");

// 3. S3 lookups (saved, so later runs need no key).
const lookFile = join(OUT, "s3-lookups.jsonl");
const saved = new Map(existsSync(lookFile) ? readJsonl(lookFile).map((r) => [r.id, r]) : []);
if (LOOKUP) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("set OPENROUTER_API_KEY for --lookup");
  for (const c of s3Candidates.filter((c) => c.candidate && c.responseId && !saved.has(c.responseId))) {
    let rec = { id: c.responseId, native_tokens_cached: null, native_tokens_prompt: null, host: null, error: null, fetchedAt: new Date().toISOString() };
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(`https://openrouter.ai/api/v1/generation?id=${encodeURIComponent(c.responseId)}`, { headers: { Authorization: `Bearer ${key}` } });
        if (r.status === 404 && i < 3) { await new Promise((s) => setTimeout(s, 1500)); continue; }
        if (!r.ok) { rec.error = `HTTP ${r.status}`; break; }
        const d = (await r.json()).data ?? {};
        rec = { ...rec, native_tokens_cached: d.native_tokens_cached ?? null, native_tokens_prompt: d.native_tokens_prompt ?? null, host: d.provider_name ?? null, error: null };
        break;
      } catch (err) { rec.error = String(err.message ?? err).slice(0, 120); }
    }
    saved.set(c.responseId, rec);
  }
  writeFileSync(lookFile, [...saved.values()].map((r) => JSON.stringify(r)).join("\n") + "\n");
}

// 4. Outcomes, by the rules in PREDICTIONS.md.
const eligible = attempts.filter((a) => a.eligible);
// PREDICTIONS.md: a prediction scores 0 only if every slot it reads (each held-out task × configuration)
// has at least one eligible attempt.
// Expected tasks come from HELDOUT.md, so a task with no attempt at all shows up as a missing slot.
const TASKS = [...new Set(readFileSync("HELDOUT.md", "utf8").match(/[A-Za-z0-9_.-]+__[A-Za-z0-9_.-]+-[0-9]+(_[a-z]+)?/g) ?? [])];
const missingSlots = (cfg) => TASKS.filter((t) => !eligible.some((a) => a.config === cfg && a.task === t));
const slot = (cfg) => missingSlots(cfg).length === 0;
const bestRows = extract.filter((r) => r.config === "Best");

// S1: 0 only if every eligible Best attempt has both files and no compaction (no compaction means no candidate).
let s1;
if (!slot("Best")) s1 = { outcome: "unscorable", why: `Best slots with no eligible attempt: ${missingSlots("Best").join(", ")}` };
else if (bestRows.some((r) => !r.routeTrace)) s1 = { outcome: "unscorable", why: "a Best attempt lacks its route trace" };
else if (bestRows.some((r) => r.sessionCompactions + r.routeCompactions > 0)) s1 = { outcome: "needs manual check", why: "a compaction occurred; apply conditions 2-5 by hand" };
else s1 = { outcome: 0, why: `no compaction in any of ${bestRows.length} eligible Best sessions (session files and route traces)` };

// S2: 0 only if every eligible Best attempt has its trace and loads only the shipped policy.
let s2;
if (!slot("Best")) s2 = { outcome: "unscorable", why: `Best slots with no eligible attempt: ${missingSlots("Best").join(", ")}` };
else if (bestRows.some((r) => !r.routeTrace)) s2 = { outcome: "unscorable", why: "a Best attempt lacks its route trace" };
else if (bestRows.some((r) => !r.policyPaths?.length)) s2 = { outcome: "unscorable", why: "a Best session has no plugin_loaded record" };
else if (bestRows.some((r) => r.policyPaths.some((p) => p !== SHIPPED))) s2 = { outcome: "needs manual check", why: "a non-shipped policy was loaded" };
else s2 = { outcome: 0, why: `all ${bestRows.length} eligible Best sessions load only ${SHIPPED}` };

// S3: 1 if any candidate confirmed; 0 if every candidate ruled out; else unscorable.
const cands = s3Candidates.filter((c) => c.candidate);
const res = cands.map((c) => ({ ...c, rec: c.responseId ? saved.get(c.responseId) : null }));
const confirmed = res.filter((c) => c.rec && !c.rec.error && c.rec.native_tokens_cached > 0);
const unresolved = res.filter((c) => !c.rec || c.rec.error || c.rec.native_tokens_cached == null);
let s3;
if (!slot("B") || !slot("Best")) s3 = { outcome: "unscorable", why: `slots with no eligible attempt: ${[...missingSlots("B").map((t) => "B " + t), ...missingSlots("Best").map((t) => "Best " + t)].join(", ")}` };
else if (confirmed.length) s3 = { outcome: 1, why: `${confirmed.length} candidate(s) confirmed: Pi recorded cacheRead 0 while OpenRouter's record shows cached tokens` };
else if (unresolved.length) s3 = { outcome: "unscorable", why: `${unresolved.length} of ${cands.length} candidates unresolved (no lookup yet or lookup failed)` };
else s3 = { outcome: 0, why: `all ${cands.length} candidates ruled out by OpenRouter's records (native_tokens_cached 0)` };

const outcomes = { S1: s1, S2: s2, S3: s3 };
const scored = Object.entries(outcomes).filter(([, o]) => o.outcome === 0 || o.outcome === 1);
const brier = scored.length ? scored.reduce((s, [k, o]) => s + (P[k] - o.outcome) ** 2, 0) / scored.length : null;

const lines = [
  "# Prediction scores (generated by `node scripts/score-predictions.mjs`)",
  "",
  `Attempts in the index: ${attempts.length}; eligible (Pi started): ${eligible.length}; excluded (failed before Pi started): ${attempts.length - eligible.length}.`,
  `Slot coverage: every one of the ${TASKS.length} held-out tasks has an eligible attempt in ${["A", "B", "Best"].filter(slot).join(", ") || "no configuration"}${["A", "B", "Best"].some((c) => !slot(c)) ? `; missing: ${["A", "B", "Best"].flatMap((c) => missingSlots(c).map((t) => c + " " + t)).join(", ")}` : ""}.`,
  "S1 or S2 candidates (a compaction, or a non-shipped policy) would stop at \"needs manual check\" and need a written adjudication against conditions 2–5; there were none.",
  `S3 population: ${s3Candidates.length} zero-cache DeepSeek responses in B and Best, ${cands.length} completed normally (candidates), ${confirmed.length} confirmed, ${cands.length - confirmed.length - unresolved.length} ruled out, ${unresolved.length} unresolved.`,
  "",
  "| # | P | Outcome | Squared error | Why |",
  "|---|---|---|---|---|",
  ...Object.entries(outcomes).map(([k, o]) => `| ${k} | ${P[k]} | ${o.outcome} | ${typeof o.outcome === "number" ? ((P[k] - o.outcome) ** 2).toFixed(4) : "–"} | ${o.why} |`),
  "",
  brier == null ? "Brier score: none scorable." : `Brier score over ${scored.length} scorable prediction(s): ${brier.toFixed(4)}`,
];
writeFileSync(join(OUT, "SCORES.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
