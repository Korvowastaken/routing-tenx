// Loads the extension against a fake Pi and drives a short session through it.
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import plugin from "../src/index.ts";
import { policy } from "./helpers.ts";

function fakePi() {
  const handlers: Record<string, Function[]> = {};
  const commands: Record<string, any> = {};
  const tools: Record<string, any> = {};
  const usage: any[] = [];
  let vm: any;
  const api: any = {
    on: (e: string, h: Function) => ((handlers[e] ??= []).push(h), () => {}),
    registerVirtualModel: (m: any) => (vm = m),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    registerTool: (tool: any) => (tools[tool.name] = tool),
    appendUsage: (r: any) => usage.push(r),
  };
  const ctx: any = {
    hasUI: false,
    cwd: process.cwd(),
    sessionManager: { getSessionId: () => "test" },
    modelRegistry: {
      find: (provider: string, id: string) => ({ provider, id, reasoning: true }),
      findOfType: () => undefined,
    },
  };
  const emit = async (e: string, ev: any) => { for (const h of handlers[e] ?? []) await h(ev, ctx); };
  return { api, ctx, emit, commands, tools, usage, get vm() { return vm; } };
}

describe("plugin", () => {
  it("routes, records usage, writes traces and a receipt", async () => {
    const dir = mkdtempSync(join(tmpdir(), "route-"));
    process.env.ROUTE_TRACE_DIR = dir;
    const pi = fakePi();
    plugin(pi.api);
    await pi.emit("session_start", {});
    const msgs: any[] = [{ role: "user", content: "Fix the failing test" }];
    let state: any;
    for (let i = 0; i < 6; i++) {
      const r = await pi.vm.route({ messages: msgs, thinkingLevel: "medium", reason: "user", state }, pi.ctx);
      state = r.state;
      const m = { role: "assistant", provider: r.model.provider, model: r.model.id, timestamp: Date.now(),
        content: [{ type: "toolCall", id: `t${i}`, name: "read", arguments: { path: "src/a.py" } }],
        usage: { input: 100, output: 200, cacheRead: 5_000 * i, cacheWrite: 5_000, cost: { total: 0 } } };
      msgs.push(m);
      await pi.emit("message_end", { message: m });
      msgs.push({ role: "toolResult", toolName: "read", toolCallId: `t${i}`, isError: false, content: [{ type: "text", text: "x".repeat(400) }] });
    }
    // A sub-task through the delegate tool, run by a fake child Pi that prints two model calls.
    const fake = join(dir, "fake-pi.mjs");
    writeFileSync(fake, `
const args = process.argv.slice(2);
const model = args[args.indexOf("--model") + 1].split("/");
for (const [i, text] of ["looking", "parse() is in src/a.py:12"].entries())
  console.log(JSON.stringify({ type: "message_end", message: { role: "assistant", provider: model[0], model: model.slice(1).join("/"),
    content: [{ type: "text", text }], usage: { input: 1000, output: 100, cacheRead: i * 500, cacheWrite: 0, cost: { total: 0.001 } } } }));
`);
    process.env.ROUTE_DELEGATE_PI = fake;
    const res = await pi.tools.delegate.execute("d1", { kind: "search", spec: "Find where parse() is defined." }, undefined, undefined, pi.ctx);
    delete process.env.ROUTE_DELEGATE_PI;
    expect(res.content[0].text).toContain("src/a.py:12");
    expect(res.details.status).toBe("completed");
    expect(pi.usage.filter((u) => u.kind === "subagent")).toHaveLength(2);
    expect(`${pi.usage[0].provider}/${pi.usage[0].model}`).toBe(policy.tiers[0].model);

    await pi.emit("session_compact", { reason: "threshold" });
    await pi.commands.route.handler("why 3", pi.ctx);
    await pi.commands.route.handler("off", pi.ctx);
    const off = await pi.vm.route({ messages: msgs, thinkingLevel: "medium", reason: "user", state }, pi.ctx);
    expect(`${off.model.provider}/${off.model.id}`).toBe(policy.pinnedModel);
    await pi.emit("agent_end", { messages: msgs });

    const files = readdirSync(dir);
    const lines = readFileSync(join(dir, "route-test.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const kinds = lines.map((l) => l.kind);
    expect(kinds).toContain("plugin_loaded");
    expect(kinds.filter((k) => k === "decision")).toHaveLength(6);
    expect(kinds).toContain("compaction");
    expect(kinds).toContain("receipt");
    expect(files).toContain("route-test.receipt.md");
    expect(kinds).toContain("delegate_route");
    expect(kinds).toContain("delegate_end");
    const receipt = lines.find((l) => l.kind === "receipt");
    expect(receipt.delegations).toBe(1);
    expect(receipt.delegateCalls).toBe(2);
    expect(receipt.cacheHitRate).toBeGreaterThan(0);
    const why = lines.find((l) => l.kind === "command" && l.args === "why 3");
    expect(why.reply.split("\n")).toHaveLength(3);
    expect(why.reply).toMatch(/^Call \d+: /);
    expect(why.reply).toMatch(/stay \$\d/);
    for (const d of lines.filter((l) => l.kind === "decision")) expect(d.why).toBeTruthy();
    delete process.env.ROUTE_TRACE_DIR;
  });
});
