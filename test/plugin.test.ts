// Loads the extension against a fake Pi and drives a short session through it.
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import plugin from "../src/index.ts";
import { initialState } from "../src/policy.ts";
import { policy } from "./helpers.ts";

function fakePi() {
  const handlers: Record<string, Function[]> = {};
  const commands: Record<string, any> = {};
  const tools: Record<string, any> = {};
  const usage: any[] = [];
  const entries: { type: "custom"; customType: string; data: unknown }[] = [];
  let vm: any;
  const api: any = {
    on: (e: string, h: Function) => ((handlers[e] ??= []).push(h), () => {}),
    registerVirtualModel: (m: any) => (vm = m),
    registerCommand: (n: string, c: any) => (commands[n] = c),
    registerTool: (tool: any) => (tools[tool.name] = tool),
    appendUsage: (r: any) => usage.push(r),
    appendEntry: (customType: string, data: unknown) => entries.push({ type: "custom", customType, data }),
  };
  const ctx: any = {
    hasUI: false,
    cwd: process.cwd(),
    sessionManager: { getSessionId: () => "test", getBranch: () => entries },
    modelRegistry: {
      find: (provider: string, id: string) => ({ provider, id, reasoning: true }),
      findOfType: () => undefined,
    },
  };
  const emit = async (e: string, ev: any) => {
    for (const h of handlers[e] ?? []) {
      const result = await h(ev, ctx);
      if (result !== undefined) return result;
    }
  };
  return { api, ctx, emit, commands, tools, usage, get vm() { return vm; } };
}

const jevReply = (probabilities: unknown, usd = 0, stopReason = "stop") => ({
  stopReason, usage: { cost: { total: usd } }, answers: { step: { type: "choice", probabilities } },
});
const hardStep = { mechanical: 0.1, routine: 0.1, hard: 0.8 };

async function startJev(classify: () => Promise<unknown>, classifierExists = true) {
  const dir = mkdtempSync(join(tmpdir(), "route-"));
  vi.stubEnv("ROUTE_TRACE_DIR", dir);
  vi.stubEnv("ROUTE_ENGINE", "jev");
  vi.stubEnv("ROUTE_OFF", "0");
  vi.stubEnv("ROUTE_DELEGATE", "1");
  const pi = fakePi();
  pi.ctx.modelRegistry.findOfType = () => classifierExists ? { id: "jev" } : undefined;
  pi.ctx.modelRegistry.classify = vi.fn(classify);
  plugin(pi.api);
  await pi.emit("session_start", {});
  const readTrace = () => readFileSync(join(dir, "route-test.jsonl"), "utf8").trim().split("\n")
    .map((line) => JSON.parse(line));
  return { pi, dir, readTrace, classify: pi.ctx.modelRegistry.classify };
}

const firstRequest = { messages: [{ role: "user", content: "Fix it." }], thinkingLevel: "medium", reason: "user" };

async function startRules(onTestFinished: (cleanup: () => void) => void) {
  const dir = mkdtempSync(join(tmpdir(), "route-guard-"));
  vi.stubEnv("ROUTE_TRACE_DIR", dir);
  vi.stubEnv("ROUTE_ENGINE", "rules");
  vi.stubEnv("ROUTE_OFF", "0");
  vi.stubEnv("ROUTE_DELEGATE", "1");
  onTestFinished(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });
  const pi = fakePi();
  pi.ctx.cwd = dir;
  pi.ctx.model = { provider: "router", id: "auto" };
  plugin(pi.api);
  await pi.emit("session_start", {});
  const readTrace = () => readFileSync(join(dir, "route-test.jsonl"), "utf8").trim().split("\n")
    .map((line) => JSON.parse(line));
  const requestAtCeiling = { ...firstRequest,
    state: { router: { ...initialState(policy), spentUsd: policy.costCeilingPerTask }, ledger: {} } };
  return { pi, dir, readTrace, requestAtCeiling };
}

describe("plugin", () => {
  it.each([
    { toolName: "read", input: { path: "payments/charge.ts" }, path: "payments/charge.ts" },
    { toolName: "bash", input: { command: "cat 'billing/invoice.ts'" }, path: "billing/invoice.ts" },
  ])("blocks the first protected $toolName call and sends the next request to the floor", async ({ toolName, input, path }) => {
    const { pi, readTrace, requestAtCeiling } = await startRules(onTestFinished);
    const first = await pi.vm.route(requestAtCeiling, pi.ctx);
    expect(first.state.router.tier).toBe("cheap");

    const result = await pi.emit("tool_call", { type: "tool_call", toolName, input, toolCallId: "protected" });
    expect(result).toEqual({ block: true, reason: `Protected path ${path} needs the strong tier. The next call will be routed there.` });
    expect(readTrace().find((entry) => entry.kind === "floor_guard")).toMatchObject({
      tool: toolName, path, tierAtCall: "cheap", floorTier: "strong",
    });
    const next = await pi.vm.route({ ...requestAtCeiling, state: first.state }, pi.ctx);
    expect(next.state.router).toMatchObject({ tier: "strong", floorTier: "strong" });
  });

  it("allows a protected directory at the floor and keeps the floor for the next call", async ({ onTestFinished }) => {
    const { pi, requestAtCeiling } = await startRules(onTestFinished);
    const first = await pi.vm.route(firstRequest, pi.ctx);
    expect(first.state.router.tier).toBe("strong");
    const result = await pi.emit("tool_call", { type: "tool_call", toolName: "ls", input: { path: "payments" }, toolCallId: "protected" });
    expect(result).toBeUndefined();
    const resumed = fakePi();
    resumed.ctx.sessionManager.getBranch = pi.ctx.sessionManager.getBranch;
    plugin(resumed.api);
    await resumed.emit("session_start", { reason: "resume" });
    const next = await resumed.vm.route({ ...requestAtCeiling, state: {
      router: { ...first.state.router, spentUsd: policy.costCeilingPerTask }, ledger: {},
    } }, resumed.ctx);
    expect(next.state.router).toMatchObject({ tier: "strong", floorTier: "strong" });
  });

  it("allows a protected call when routing is switched off", async ({ onTestFinished }) => {
    const { pi, readTrace, requestAtCeiling } = await startRules(onTestFinished);
    const first = await pi.vm.route(requestAtCeiling, pi.ctx);
    expect(first.state.router.tier).toBe("cheap");
    await pi.commands.route.handler("off", pi.ctx);
    const result = await pi.emit("tool_call", { type: "tool_call", toolName: "read", input: { path: "payments/charge.ts" }, toolCallId: "protected" });
    expect(result).toBeUndefined();
    expect(readTrace().some((entry) => entry.kind === "floor_guard")).toBe(false);
  });

  // Starts Pi's own CLI (offline: a fixture model, in-memory auth, a temp folder). Opt in with
  // ROUTE_TEST_REAL_PI=1, best inside a container: Pi runs with full access to the machine it runs on.
  it.skipIf(!process.env.ROUTE_TEST_REAL_PI)("blocks a cheap child's protected write before it runs and raises the parent's floor", async ({ onTestFinished }) => {
    const { pi, dir, readTrace, requestAtCeiling } = await startRules(onTestFinished);
    const first = await pi.vm.route(requestAtCeiling, pi.ctx);
    vi.stubEnv("PI_CODING_AGENT_DIR", join(dir, "pi-agent"));
    vi.stubEnv("ROUTE_DELEGATE_PI", fileURLToPath(new URL("./fixtures/floor-pi.mjs", import.meta.url)));

    const result = await pi.tools.delegate.execute("d-guard", { kind: "edit", spec: "Write the fixture." }, undefined, undefined, pi.ctx);
    expect(result.content[0].text).toContain("Finished the fixture sub-task.");
    expect(result.content[0].text).toContain("Protected path payments/charge.ts needs the strong tier.");
    expect(readFileSync(join(dir, "open.txt"), "utf8")).toBe("fixture");
    expect(existsSync(join(dir, "payments", "charge.ts"))).toBe(false);
    expect(readTrace().find((entry) => entry.kind === "floor_guard")).toMatchObject({
      child: true, tool: "write", path: "payments/charge.ts", tierAtCall: "cheap", floorTier: "strong",
    });
    const next = await pi.vm.route({ ...requestAtCeiling, state: first.state }, pi.ctx);
    expect(next.state.router).toMatchObject({ tier: "strong", floorTier: "strong" });
  }, 20_000);

  it.each([
    ["missing classifier", async () => jevReply(hardStep), false],
    ["non-stop completion", async () => jevReply(hardStep, 0, "error"), true],
    ["missing probabilities", async () => jevReply(undefined), true],
    ["missing class", async () => jevReply({ mechanical: 0.6, hard: 0.4 }), true],
    ["non-finite probability", async () => jevReply({ ...hardStep, hard: Infinity }), true],
    ["out-of-range probability", async () => jevReply({ mechanical: -0.1, routine: 0, hard: 1.1 }), true],
    ["unnormalized probabilities", async () => jevReply({ ...hardStep, hard: 0.5 }), true],
    ["thrown classifier error", async () => { throw new Error("classifier down"); }, true],
  ] as const)("uses rules advice and traces engine fallback for %s", async (_name, classify, classifierExists) => {
    try {
      const { pi, readTrace } = await startJev(classify, classifierExists);
      const messages = [...firstRequest.messages, ...Array.from({ length: 3 }, () => ({ role: "assistant", content: "Still reading." }))];
      const result = await pi.vm.route({ ...firstRequest, messages,
        state: { router: { ...initialState(policy), quietCalls: 3 }, ledger: {} } }, pi.ctx);
      expect(result.state.router.tier).toBe("cheap");
      expect(readTrace()).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "engine fallback", engine: "jev", fallback: "rules" }),
        expect.objectContaining({ kind: "decision", rule: "step-down", advice: expect.objectContaining({ engine: "rules" }) }),
      ]));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("shares the ceiling between Jev, delegates, and the main router", async ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const { pi, dir, readTrace, classify } = await startJev(async () => jevReply(hardStep, 0.2));
    const first = await pi.vm.route(firstRequest, pi.ctx);
    expect(first.state.router).toMatchObject({ tier: "strong", spentUsd: 0.2 });
    await pi.emit("message_end", { message: {
      role: "assistant", provider: first.model.provider, model: first.model.id, usage: { output: 15_000 },
    } });
    const script = join(dir, "ceiling-pi.mjs");
    writeFileSync(script, `
if (process.argv.at(-1).includes("Meter this review")) {
  for (let i = 0; i < 3; i++) {
    console.log(JSON.stringify({ type: "message_end", message: {
      role: "assistant", provider: "openai-codex", model: "gpt-6.2-sol",
      usage: { cacheWrite: 200_000, output: 40_000 },
    } }));
  }
}
`);
    vi.stubEnv("ROUTE_DELEGATE_PI", script);
    const review = (spec: string) => pi.tools.delegate.execute("d", { kind: "review", spec }, undefined, undefined, pi.ctx);
    const metered = await review("Meter this review");
    expect(metered.details.route).toMatchObject({ tier: "strong", rule: "delegate-kind" });
    expect(metered.details.listUsd).toBeCloseTo(2.7);
    expect((await review("Check this diff")).details.route).toMatchObject({ tier: "cheap", rule: "cost-ceiling" });
    expect((await review("Check src/auth/login.py")).details.route).toMatchObject({ tier: "strong", rule: "cost-ceiling" });

    const next = await pi.vm.route({ ...firstRequest, state: first.state }, pi.ctx);
    expect(next.state.router.spentUsd).toBeCloseTo(3.05);
    expect(next.state.router.tier).toBe("cheap");
    expect(classify).toHaveBeenCalledTimes(1);
    expect(readTrace().filter((entry) => entry.kind === "decision").at(-1)).toMatchObject({
      rule: "cost-ceiling", advice: { engine: "rules" }, economics: { decidedBy: "ceiling" },
    });
  });

  it("applies and saves the ceiling when the first Jev call reaches it", async ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllEnvs(); });
    const { pi, readTrace, classify } = await startJev(async () => jevReply(hardStep, 3));
    const first = await pi.vm.route(firstRequest, pi.ctx);
    expect(first.state.router).toMatchObject({ tier: "cheap", spentUsd: 3, switches: 0 });
    expect(readTrace().find((entry) => entry.kind === "decision")).toMatchObject({ from: null, rule: "cost-ceiling" });
    await pi.vm.route({ ...firstRequest, state: first.state }, pi.ctx);
    expect(classify).toHaveBeenCalledTimes(1);
  });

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
