// States for every call of several finished runs, from the Pi session alone, with a hindsight label.
// Label = what the agent actually did in that call: an edit that designs the fix (the first edit, or an
// edit right after a failure) is "hard"; other edits are "routine"; reading, searching, running commands
// and the final summary are "mechanical". Tier: hard -> strong, otherwise cheap.
// Usage: node build-all.mjs <out.json> <split>=<session.jsonl> ...
import fs from "node:fs";
const [outPath, ...inputs] = process.argv.slice(2);
const blocks = (m) => (Array.isArray(m.content) ? m.content : [{ type: "text", text: m.content }]);
const show = (m) => blocks(m).map((b) => b.type === "text" ? b.text
  : b.type === "toolCall" ? `${b.name}(${JSON.stringify(b.arguments)})` : "").filter(Boolean).join("\n");
const note = (m) => blocks(m).map((b) => b.type === "thinking" ? b.thinking : b.type === "text" ? b.text : "").filter(Boolean).join("\n");
const clip = (s, head, tail) => !s ? null : s.length <= head + tail ? s : s.slice(0, head) + "\n[...]\n" + s.slice(-tail);
const failed = (s) => /exited with code [1-9]|Traceback|FAILED|error:/i.test(s ?? "");

const out = [];
for (const arg of inputs) {
  const [split, path] = arg.split(/=(.*)/s);
  const msgs = fs.readFileSync(path, "utf8").trim().split("\n").map((l) => JSON.parse(l))
    .filter((x) => x.type === "message").map((x) => x.message);
  const task = show(msgs.find((m) => m.role === "user")).slice(0, 2000);
  const asst = [];
  let results = [];
  for (const m of msgs) {
    if (m.role === "assistant") { asst.push({ m, before: results.join("\n---\n") }); results = []; }
    else if (m.role === "toolResult") results.push(show(m));
  }
  let edited = false;
  asst.forEach(({ m, before }, i) => {
    const tools = blocks(m).filter((b) => b.type === "toolCall").map((b) => b.name);
    const isEdit = tools.some((t) => t === "edit" || t === "write");
    let label = "mechanical";
    if (isEdit) label = !edited || failed(before) ? "hard" : "routine";
    if (isEdit) edited = true;
    const prev = asst[i - 1], prev2 = asst[i - 2];
    out.push({
      split, run: path.split("/").slice(-6)[0], callIndex: i, label, tier: label === "hard" ? "strong" : "cheap",
      task, call_number: i,
      last_action: prev ? clip(show(prev.m), 400, 0) : null,
      last_result: prev ? clip(before, 300, 500) : null,
      earlier_action: prev2 ? clip(show(prev2.m), 200, 0) : null,
      agent_note: prev ? clip(note(prev.m), 0, 400) : null,
    });
  });
}
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
const c = {}; for (const s of out) c[`${s.split}/${s.label}`] = (c[`${s.split}/${s.label}`] ?? 0) + 1;
console.log(out.length, "states", c);
