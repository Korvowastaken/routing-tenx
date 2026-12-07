// Loads the extension against a fake Pi and drives a short session through it.
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import plugin from "../src/index.ts";
import { policy } from "./helpers.ts";

function fakePi() {
  const handlers: Record<string, Function[]> = {};
  const commands: Record<string, any> = {};
  let vm: any;
  const api: any = {
    on: (e: string, h: Function) => ((handlers[e] ??= []).push(h), () => {}),
    registerVirtualModel: (m: any) => (vm = m),
    registerCommand: (n: string, c: any) => (commands[n] = c),
  };
  const ctx: any = {
    hasUI: false,
    sessionManager: { getSessionId: () => "test" },
    modelRegistry: {
      find: (provider: string, id: string) => ({ provider, id, reasoning: true }),
      findOfType: () => undefined,
    },
  };
  const emit = async (e: string, ev: any) => { for (const h of handlers[e] ?? []) await h(ev, ctx); };
  return { api, ctx, emit, commands, get vm() { return vm; } };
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
    await pi.emit("session_compact", { reason: "threshold" });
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
    for (const d of lines.filter((l) => l.kind === "decision")) expect(d.why).toBeTruthy();
    delete process.env.ROUTE_TRACE_DIR;
  });
});
