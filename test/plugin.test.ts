// Loads the extension against a fake Pi and drives a short session through it.
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import plugin from "../src/index.ts";
import { initialState } from "../src/policy.ts";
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
    sessionManager: { getSessionId: () => "test", getBranch: () => [] },
    modelRegistry: {
      find: (provider: string, id: string) => ({ provider, id, reasoning: true }),
      findOfType: () => undefined,
    },
  };
  const emit = async (e: string, ev: any) => { for (const h of handlers[e] ?? []) await h(ev, ctx); };
  return { api, ctx, emit, commands, tools, usage, get vm() { return vm; } };
}

describe("plugin", () => {
  it("restores a resumed ledger once and ignores it after compaction", async ({ onTestFinished }) => {
    const dir = mkdtempSync(join(tmpdir(), "route-"));
    vi.stubEnv("ROUTE_TRACE_DIR", dir);
    vi.stubEnv("ROUTE_ENGINE", "rules");
    vi.stubEnv("ROUTE_OFF", "0");
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const pi = fakePi();
    plugin(pi.api);
    await pi.emit("session_start", { reason: "resume" });

    const router = initialState(policy);
    const timestamp = Date.now();
    const ledger = Object.fromEntries(policy.tiers.map(({ model }) =>
      [model, { lastRequestStartMs: timestamp, cachedTokens: 10_000 }]));
    const kept = { role: "assistant", content: "Kept answer.", usage: { input: 10_000, output: 20, cacheRead: 0, cacheWrite: 0 } };
    const request = { messages: [{ role: "user", content: "Fix it" }, kept], thinkingLevel: "medium",
      reason: "user", state: { router, ledger } };
    const resumed = await pi.vm.route(request, pi.ctx);
    expect(resumed.state.ledger).toEqual(ledger);

    await pi.emit("session_compact", { reason: "threshold" });
    const messages = [{ role: "user", content: "Summary." }, kept];
    await pi.vm.route({ ...request, messages, reason: "direct", state: resumed.state }, pi.ctx);
    const after = await pi.vm.route({ ...request, messages, state: resumed.state }, pi.ctx);
    expect(after.state.ledger).toEqual({});

    const message = { ...kept, timestamp, provider: after.model.provider, model: after.model.id,
      usage: { ...kept.usage, input: 50 } };
    await pi.emit("message_end", { message });
    await pi.vm.route({ ...request, messages: [...messages, message], state: after.state }, pi.ctx);

    const decisions = readFileSync(join(dir, "route-test.jsonl"), "utf8").trim().split("\n")
      .map((line) => JSON.parse(line)).filter((line) => line.kind === "decision");
    expect(decisions[0].estimates.stay.cacheWarm).toBe(true);
    expect(decisions[1].features).toMatchObject({ prefixTokens: 0, newTokensEstimate: 5 });
    const { stay, candidates } = decisions[1].estimates;
    expect([stay, ...candidates].map((estimate) => estimate.cacheWarm)).toEqual([false, false, false]);
    expect(decisions[2].features.prefixTokens).toBe(50);
    expect(decisions[2].estimates.stay.cacheWarm).toBe(true);
  });

  it("stays cold when resuming after compaction with only a pre-compaction ledger", async ({ onTestFinished }) => {
    const dir = mkdtempSync(join(tmpdir(), "route-"));
    vi.stubEnv("ROUTE_TRACE_DIR", dir);
    vi.stubEnv("ROUTE_ENGINE", "rules");
    vi.stubEnv("ROUTE_OFF", "0");
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const pi = fakePi();
    const now = Date.now();
    pi.ctx.sessionManager.getBranch = () => [{ type: "compaction", timestamp: new Date(now).toISOString() }];
    plugin(pi.api);
    await pi.emit("session_start", { reason: "resume" });
    const ledger = { [policy.tiers[0].model]: { lastRequestStartMs: now - 1_000, cachedTokens: 10_000 } };
    const messages = [{ role: "user", content: "Summary." }, { role: "assistant", content: "Kept answer.",
      usage: { input: 10_000, output: 20, cacheRead: 0, cacheWrite: 0 } }];
    const response = await pi.vm.route({ messages, thinkingLevel: "medium", reason: "user",
      state: { router: initialState(policy), ledger } }, pi.ctx);
    expect(response.state.ledger).toEqual({});
    const decisions = readFileSync(join(dir, "route-test.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
    expect(decisions.find((line) => line.kind === "decision").features.prefixTokens).toBe(0);
  });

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
