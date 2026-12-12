// Second routing level. The agent calls the `delegate` tool with a written spec; the policy
// picks a model for that sub-task, and a separate Pi process does it with only the spec.
// The child's token use is priced, added to the receipt and reported to Pi with appendUsage.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Value } from "typebox/value";
import { CHILD_FLOOR_BLOCK_ENTRY, FloorBlockSchema, type FloorBlock } from "./floor-guard.ts";
import { floorFor, rank } from "./policy.ts";
import type { DelegateKind, Effort, Policy } from "./types.ts";

export const DELEGATE_KINDS: DelegateKind[] = ["search", "edit", "review"];

// Read-only kinds get no edit, write or shell tools.
export const TOOLS_BY_KIND: Record<DelegateKind, string[] | null> = {
  search: ["read", "grep", "find", "ls"],
  review: ["read", "grep", "find", "ls"],
  edit: null, // Pi's defaults
};

export interface DelegateRoute {
  ok: boolean;
  tier: string;
  model: string;
  effort: Effort;
  rule: string;
  why: string;
}

/** Paths a spec names, so floors can see them before the child touches anything. */
export function pathsInSpec(spec: string, files: string[] = []): string[] {
  const found = spec.match(/[\w.-]+(?:\/[\w.-]+)+/g) ?? [];
  return [...new Set([...files, ...found])];
}

/** Which model and effort a sub-task gets. Pure, so it is unit-tested. */
export function routeDelegate(
  policy: Policy,
  kind: DelegateKind,
  spec: string,
  files: string[],
  opts: { off: boolean; done: number; spentUsd?: number },
): DelegateRoute {
  const tierModel = (t: string) => policy.tiers[rank(policy, t)].model;
  const d = policy.delegate;
  const pinnedTier = policy.tiers.find((t) => t.model === policy.pinnedModel)?.name ?? policy.tiers[policy.tiers.length - 1].name;

  if (!d?.enabled) return { ok: false, tier: "", model: "", effort: "medium", rule: "delegate-disabled", why: "Delegation is turned off in the policy." };
  if (opts.done >= d.maxPerTask)
    return { ok: false, tier: "", model: "", effort: "medium", rule: "delegate-limit", why: `This task already used its ${d.maxPerTask} sub-tasks; do the work in the main session.` };
  const pick = d.byKind[kind];
  if (!pick) return { ok: false, tier: "", model: "", effort: "medium", rule: "delegate-kind-unknown", why: `Unknown kind "${kind}"; use one of ${DELEGATE_KINDS.join(", ")}.` };
  if (opts.off)
    return { ok: true, tier: pinnedTier, model: policy.pinnedModel, effort: pick.effort, rule: "delegate-off", why: "The router is off, so the sub-task runs on the pinned model." };

  const floor = floorFor(policy, pathsInSpec(spec, files));
  if ((opts.spentUsd ?? 0) >= policy.costCeilingPerTask) {
    const tier = floor ?? policy.tiers[0].name;
    return { ok: true, tier, model: tierModel(tier), effort: pick.effort, rule: "cost-ceiling",
      why: `The task reached its $${policy.costCeilingPerTask} ceiling, so the ${kind} sub-task runs on ${tier}, the cheapest tier allowed.` };
  }
  if (floor && rank(policy, floor) > rank(policy, pick.tier))
    return { ok: true, tier: floor, model: tierModel(floor), effort: pick.effort, rule: "delegate-floor",
      why: `The spec names a protected path, so the ${kind} sub-task runs on ${floor} instead of ${pick.tier}.` };
  return { ok: true, tier: pick.tier, model: tierModel(pick.tier), effort: pick.effort, rule: "delegate-kind",
    why: `A ${kind} sub-task goes to ${pick.tier} at ${pick.effort} effort; it starts with an empty cache, so there is no warm prefix to lose.` };
}

export const CHILD_PREAMBLE = [
  "You are a sub-agent. You see only the spec below, not the conversation that produced it.",
  "Do exactly what it asks, in the current directory. Do not widen the task.",
  "End with a short report: what you found or changed, with file paths and line numbers.",
].join(" ");

export interface ChildUsage {
  provider: string;
  model: string;
  usage: any; // pi-ai Usage, as the provider reported it
}

export interface ChildResult {
  status: "completed" | "failed" | "timeout" | "aborted";
  output: string;
  turns: number;
  messages: ChildUsage[];
  floorBlocks: FloorBlock[];
  stderr: string;
  durationMs: number;
}

/** How to start Pi again: the same runtime and script as the parent when possible. */
// ROUTE_DELEGATE_PI points at another Pi script (the tests use a fake one).
function piInvocation(args: string[]): { command: string; args: string[] } {
  const script = process.env.ROUTE_DELEGATE_PI ?? process.argv[1];
  if (script && existsSync(script)) return { command: process.execPath, args: [script, ...args] };
  return { command: "pi", args };
}

export function childArgs(route: DelegateRoute, kind: DelegateKind, spec: string): string[] {
  const args = ["--mode", "json", "-p", "--no-session", "--no-extensions", "--no-skills", "--no-prompt-templates",
    "--model", route.model, "--thinking", route.effort];
  if (route.rule !== "delegate-off") args.push("--extension", fileURLToPath(new URL("./child-floor-guard.ts", import.meta.url)));
  const tools = TOOLS_BY_KIND[kind];
  if (tools) args.push("--tools", tools.join(","));
  args.push(`${CHILD_PREAMBLE}\n\nSpec (${kind}):\n${spec}`);
  return args;
}

export function runChild(
  args: string[],
  cwd: string,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  onMessage: (m: ChildUsage) => void,
  guard: { policyPath: string; tier: string },
): Promise<ChildResult> {
  const started = Date.now();
  const result: ChildResult = { status: "completed", output: "", turns: 0, messages: [], floorBlocks: [], stderr: "", durationMs: 0 };
  return new Promise((resolve) => {
    const inv = piInvocation(args);
    let buffer = "";
    let settled = false;
    let killedFor: "timeout" | "aborted" | null = null;
    const proc = spawn(inv.command, inv.args, {
      cwd, shell: false, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ROUTE_CHILD_POLICY: guard.policyPath, ROUTE_CHILD_TIER: guard.tier },
    });
    const kill = (why: "timeout" | "aborted") => {
      if (proc.exitCode !== null) return;
      killedFor = why;
      proc.kill("SIGTERM");
      setTimeout(() => proc.exitCode === null && proc.kill("SIGKILL"), 5000).unref();
    };
    const timer = setTimeout(() => kill("timeout"), timeoutMs);
    const onAbort = () => kill("aborted");
    signal?.addEventListener("abort", onAbort, { once: true });

    const line = (l: string) => {
      if (!l.trim()) return;
      let e: any;
      try { e = JSON.parse(l); } catch { return; }
      if (e?.type === "entry_appended" && e.entry?.type === "custom" && e.entry.customType === CHILD_FLOOR_BLOCK_ENTRY
          && Value.Check(FloorBlockSchema, e.entry.data)) {
        result.floorBlocks.push(e.entry.data);
      }
      if (e?.type !== "message_end" || e.message?.role !== "assistant") return;
      const m = e.message;
      result.turns++;
      for (const part of m.content ?? []) if (part.type === "text" && part.text) result.output = part.text;
      if (m.stopReason === "error") result.status = "failed";
      if (m.usage) {
        const u = { provider: m.provider, model: m.model, usage: m.usage };
        result.messages.push(u);
        onMessage(u);
      }
    };
    proc.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      const parts = (buffer + chunk).split("\n");
      buffer = parts.pop() ?? "";
      parts.forEach(line);
    });
    proc.stderr.on("data", (d) => { if (result.stderr.length < 20_000) result.stderr += d.toString(); });
    const finish = (code: number | null, err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (buffer.trim()) line(buffer);
      result.durationMs = Date.now() - started;
      if (killedFor) result.status = killedFor;
      else if (err || code !== 0) result.status = "failed";
      if (err) result.stderr += `\n${err.message}`;
      resolve(result);
    };
    proc.on("close", (code) => finish(code));
    proc.on("error", (err) => finish(null, err));
  });
}
