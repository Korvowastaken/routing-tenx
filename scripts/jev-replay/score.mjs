// Scores a results file: per variant, mean tier confidence, share >= 0.8, tier accuracy vs hindsight label,
// and confidence when right vs wrong. Usage: node score.mjs results-r1.json [verbose]
import fs from "node:fs";
const rows = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const by = {};
for (const r of rows) (by[r.variant] ??= []).push(r);
for (const [v, rs] of Object.entries(by)) {
  let conf = 0, hi = 0, right = 0, confR = 0, confW = 0, nW = 0, bad = 0, strongHit = 0, strongN = 0;
  for (const r of rs.sort((a, b) => a.run.localeCompare(b.run) || a.call - b.call)) {
    const [tier, p] = Object.entries(r.tierProbs).sort((a, b) => b[1] - a[1])[0] ?? ["?", 0];
    if (r.stop !== "stop") bad++;
    conf += p; if (p >= 0.8) hi++;
    if (tier === r.tier) { right++; confR += p; } else { nW++; confW += p; }
    if (r.tier === "strong") { strongN++; if (tier === "strong") strongHit++; }
    if (process.argv[3]) console.log(`  ${r.run.slice(0, 18)} ${String(r.call).padStart(2)} ${r.label.padEnd(10)} -> ${tier} ${p.toFixed(2)} ${tier === r.tier ? "" : "WRONG"}`);
  }
  const n = rs.length;
  console.log(`${v.padEnd(28)} n=${n} meanConf=${(conf / n).toFixed(3)} >=0.8=${hi}/${n} acc=${(right / n).toFixed(2)} ` +
    `hardCaught=${strongHit}/${strongN} confRight=${(confR / Math.max(1, right)).toFixed(2)} confWrong=${(confW / Math.max(1, nW)).toFixed(2)}${bad ? " errors=" + bad : ""}`);
}
