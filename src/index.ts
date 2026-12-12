// Pi glue. Registers the virtual model `router/auto`: before every request Pi asks it which
// real model and effort to use. The decision itself is in policy.ts; this file feeds it
// features and cache state, writes traces and receipts, and adds the /route command.
//
// Environment:
//   ROUTE_POLICY / ROUTE_PRICES  policy and price files (default: the ones next to src/)
//   ROUTE_ENGINE                 rules (default) | jev
//   ROUTE_OFF=1                  off switch: every call goes to the policy's pinned model
//   ROUTE_TRACE_DIR              where traces and receipts go (default ./traces)
//   ROUTE_DELEGATE=0             hide the delegate tool (the second routing level)
// A route.json next to package.json ({engine, off, traceDir}) sets the same defaults; the
// Harbor adapter writes one. Environment variables win over it.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { CacheLedger, actualCost, type LedgerEntry } from "./cost.ts";
import { makeJevEngine } from "./engines/jev.ts";
import { rulesEngine } from "./engines/rules.ts";
import { extractFeatures, type PiMessage } from "./features.ts";
import { decide, loadPolicy, loadPrices, rank } from "./policy.ts";
import { floorReason, STICKY_FLOOR_ENTRY, toolFloor } from "./floor-guard.ts";
import { appliedEffort } from "./effort.ts";
import { TraceWriter } from "./trace.ts";
import { Type } from "typebox";
import { DELEGATE_KINDS, childArgs, routeDelegate, runChild } from "./delegate.ts";
import type { Advice, Decision, DelegateKind, Engine, ModelPrices, RouterState } from "./types.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

interface SessionState {
  router: RouterState;
  ledger: Record<string, LedgerEntry>;
}

interface CallRecord {
  model: string;
  tier: string | null;
  usage: { input: number; cacheRead: number; cacheWrite: number; output: number };
  listUsd: number;
  pinnedUsd: number; // the same tokens priced at the pinned model, for the receipt
  delegate?: boolean; // made by a delegate child process, not the main session
  billedUsd: number; // what the provider billed per token (OpenRouter reports it); 0 on a subscription
}

export default function (pi: ExtensionAPI) {
  const policyPath = resolve(process.env.ROUTE_POLICY ?? join(ROOT, "policy.yaml"));
  const policy = loadPolicy(policyPath);
  const prices = loadPrices(process.env.ROUTE_PRICES ?? join(ROOT, "prices.yaml"));
  const fileCfg: { engine?: string; off?: boolean; traceDir?: string; jevProvider?: string; jevModel?: string; subscriptionProviders?: string[]; delegate?: boolean } =
    existsSync(join(ROOT, "route.json")) ? JSON.parse(readFileSync(join(ROOT, "route.json"), "utf8")) : {};
  const traceDir = process.env.ROUTE_TRACE_DIR ?? fileCfg.traceDir ?? join(process.cwd(), "traces");

  let hostCtx: ExtensionContext | undefined;
  const engines: Record<string, Engine> = {
    rules: rulesEngine,
    jev: makeJevEngine(
      () => hostCtx,
      (provider, model, usage) => {
        const usd = usage?.cost?.total ?? 0;
        routerUsd += usd;
        spentUsd += usd;
        trace?.write("engine_usage", { engine: "jev", provider, model, usage });
        // Count the router's own calls in Pi's session cost (Harbor's cost_usd leaves them out,
        // so summarize.py adds them back from the trace).
        try {
          pi.appendUsage({ kind: "router", provider, model, usage, note: "jev routing decision" } as any);
        } catch {}
      },
      { provider: fileCfg.jevProvider, model: fileCfg.jevModel },
    ),
  };
  let engineName = process.env.ROUTE_ENGINE ?? fileCfg.engine ?? "rules";
  let off = process.env.ROUTE_OFF !== undefined ? process.env.ROUTE_OFF === "1" : fileCfg.off === true;
  let ledger = new CacheLedger();
  let canRestoreState = true;
  let coldAfterCompaction = false;
  let priorCompactionMs: number | undefined;
  let routerUsd = 0; // what the engine's own calls cost (Jev bills per token through OpenRouter)
  // Providers reached through a flat subscription: their tokens are priced for the estimate but not paid per token.
  const subscription = new Set<string>(fileCfg.subscriptionProviders ?? ["openai-codex"]);
  let spentUsd = 0;
  let trace: TraceWriter | undefined;
  let lastDecision: Decision | undefined;
  let guardFloorTier: string | null = null;
  let tierAtCall: string | null | undefined;
  const recentDecisions: Decision[] = [];
  let switches = 0;
  let delegations = 0;
  const calls: CallRecord[] = [];

  const pricesFor = (model: string): ModelPrices | undefined => {
    const tier = policy.tiers.find((t) => t.model === model);
    if (tier) return prices.models[tier.prices];
    const id = model.split("/").pop()!;
    return prices.models[id];
  };
  const pinnedPrices = () => pricesFor(policy.pinnedModel);
  // Per-token spend: $0 on a subscription, else the provider's billed figure when it reports one.
  const billed = (provider: string, u: any, estimate: number) =>
    subscription.has(provider) ? 0 : u?.cost?.totalFromProvider ? u.cost.total : (u?.cost?.total ?? estimate);

  const find = (ctx: ExtensionContext, full: string) => {
    const i = full.indexOf("/");
    const m = ctx.modelRegistry.find(full.slice(0, i), full.slice(i + 1));
    if (!m) throw new Error(`router: model ${full} is not in Pi's catalog (check policy.yaml against pi --list-models)`);
    return m;
  };

  pi.on("session_start", async (_e, ctx) => {
    hostCtx = ctx;
    const branch = ctx.sessionManager.getBranch();
    const compacted = branch.filter((entry) => entry.type === "compaction").at(-1);
    priorCompactionMs = compacted ? Date.parse(compacted.timestamp) : undefined;
    guardFloorTier = null;
    tierAtCall = undefined;
    for (const entry of branch) {
      if (entry.type === "custom" && entry.customType === STICKY_FLOOR_ENTRY && typeof entry.data === "string"
          && rank(policy, entry.data) > rank(policy, guardFloorTier)) guardFloorTier = entry.data;
    }
    trace = new TraceWriter(traceDir, ctx.sessionManager.getSessionId());
    trace.write("plugin_loaded", { policyVersion: policy.version, policyPath, engine: engineName, off, pricesChecked: prices.checked });
  });

  function raiseFloor(tier: string) {
    if (rank(policy, tier) <= rank(policy, guardFloorTier)) return;
    guardFloorTier = tier;
    pi.appendEntry(STICKY_FLOOR_ENTRY, tier);
  }

  pi.on("tool_call", (e, ctx) => {
    if (off || tierAtCall === undefined) return;
    if (ctx.model && (ctx.model.provider !== "router" || ctx.model.id !== "auto")) return;
    const hit = toolFloor(policy, e, ctx.cwd);
    if (!hit) return;
    raiseFloor(hit.floorTier);
    if (rank(policy, tierAtCall) >= rank(policy, hit.floorTier)) return;
    trace?.write("floor_guard", { tool: e.toolName, ...hit, tierAtCall });
    return { block: true, reason: `${floorReason(hit)} The next call will be routed there.` };
  });

  pi.registerVirtualModel<SessionState>({
    provider: "router",
    id: "auto",
    name: "Routed (policy.yaml)",
    thinkingLevels: ["minimal", "low", "medium", "high", "xhigh"],
    contextWindow: 272_000,
    maxTokens: 64_000,
    async route(request, ctx) {
      hostCtx = ctx;
      if (canRestoreState && (request.state || request.reason !== "direct")) {
        canRestoreState = false;
        if (request.state) {
          if (!coldAfterCompaction && Object.keys(ledger.toJSON()).length === 0) {
            const saved = Object.entries(request.state.ledger ?? {});
            const compactedAt = priorCompactionMs;
            const usable = compactedAt === undefined ? saved
              : saved.filter(([, entry]) => entry.lastRequestStartMs > compactedAt);
            ledger = CacheLedger.fromJSON(Object.fromEntries(usable));
            coldAfterCompaction = compactedAt !== undefined && usable.length === 0;
          }
          spentUsd = Math.max(spentUsd, request.state.router.spentUsd);
        }
      }

      // Off switch, and requests outside the agent loop (compaction summaries): pinned model.
      if (off || request.reason === "direct") {
        trace?.write("route", { reason: request.reason, off, to: policy.pinnedModel });
        return { model: find(ctx, policy.pinnedModel), thinkingLevel: request.thinkingLevel, state: request.state };
      }

      const features = extractFeatures(request.messages as unknown as PiMessage[], policy, { coldPrefix: coldAfterCompaction });
      const engine = spentUsd >= policy.costCeilingPerTask ? rulesEngine : engines[engineName] ?? rulesEngine;
      let advice: Advice;
      try {
        advice = await engine.suggest(features, policy);
      } catch (err) {
        trace?.write("engine fallback", { engine: engine.name, fallback: rulesEngine.name, error: String(err) });
        advice = await rulesEngine.suggest(features, policy);
        advice = { ...advice, rationale: `${engine.name} failed (${String(err)}); rules used instead. ${advice.rationale}` };
      }
      const { decision, state } = decide({
        features, advice, policy, prices, ledger, nowMs: Date.now(), spentUsd,
        state: request.state?.router, guardFloorTier,
      });
      lastDecision = decision;
      recentDecisions.push(decision);
      if (recentDecisions.length > 50) recentDecisions.shift();
      if (decision.switched) switches++;
      const model = find(ctx, decision.to.model);
      // Record the effort Pi will really send: it clamps levels the model doesn't support.
      const applied = model.reasoning ? appliedEffort(model as any, decision.to.effort) : null;
      trace?.write("decision", { reason: request.reason, ...decision, appliedEffort: applied });

      tierAtCall = decision.to.tier;
      const thinkingLevel = (model.reasoning ? decision.to.effort : request.thinkingLevel) as typeof request.thinkingLevel;
      return { model, thinkingLevel, state: { router: state, ledger: ledger.toJSON() } };
    },
  });

  pi.on("message_end", async (e) => {
    const m = e.message;
    if (m.role !== "assistant") return;
    const full = `${m.provider}/${m.model}`;
    const tier = policy.tiers.find((t) => t.model === full)?.name ?? null;
    tierAtCall = tier;
    if (!m.usage) return;
    const usage = { input: m.usage.input ?? 0, cacheRead: m.usage.cacheRead ?? 0, cacheWrite: m.usage.cacheWrite ?? 0, output: m.usage.output ?? 0 };
    ledger.record(full, m.timestamp ?? Date.now(), usage);
    coldAfterCompaction = false;
    const p = pricesFor(full);
    const pp = pinnedPrices();
    const listUsd = p ? actualCost(p, usage) : (m.usage.cost?.total ?? 0);
    const pinnedUsd = pp ? actualCost(pp, usage) : listUsd;
    spentUsd += listUsd;
    calls.push({ model: full, tier, usage, listUsd, pinnedUsd, billedUsd: billed(m.provider, m.usage, listUsd) });
    trace?.write("usage", { model: full, tier, thinkingLevel: m.thinkingLevel, usage, listUsd, piCostUsd: m.usage.cost?.total, durationMs: m.durationMs });
  });

  pi.on("session_compact", async (e) => {
    ledger.clearAll(); // the history was rewritten: no cache matches it now
    coldAfterCompaction = true;
    trace?.write("compaction", { reason: e.reason, note: "cache ledger cleared" });
  });

  pi.on("agent_end", async (_e, ctx) => {
    const r = receipt();
    trace?.write("receipt", r);
    if (trace) writeFileSync(trace.file.replace(/\.jsonl$/, ".receipt.md"), receiptText(r));
    if (ctx.hasUI) ctx.ui.notify(receiptText(r), "info");
  });

  function receipt() {
    const byModel: Record<string, { calls: number; listUsd: number; cacheRead: number; cacheWrite: number; input: number; output: number }> = {};
    for (const c of calls) {
      const b = (byModel[c.model] ??= { calls: 0, listUsd: 0, cacheRead: 0, cacheWrite: 0, input: 0, output: 0 });
      b.calls++;
      b.listUsd += c.listUsd;
      b.cacheRead += c.usage.cacheRead;
      b.cacheWrite += c.usage.cacheWrite;
      b.input += c.usage.input;
      b.output += c.usage.output;
    }
    const listUsd = calls.reduce((a, c) => a + c.listUsd, 0);
    const pinnedUsd = calls.reduce((a, c) => a + c.pinnedUsd, 0);
    const perTokenUsd = calls.reduce((a, c) => a + c.billedUsd, 0);
    const prompt = calls.reduce((a, c) => a + c.usage.input + c.usage.cacheRead + c.usage.cacheWrite, 0);
    const cacheHitRate = prompt ? calls.reduce((a, c) => a + c.usage.cacheRead, 0) / prompt : 0;
    return {
      policyVersion: policy.version,
      engine: engineName,
      off,
      calls: calls.length,
      switches,
      delegations,
      delegateCalls: calls.filter((c) => c.delegate).length,
      byModel,
      listUsd,
      pinnedSameTokensUsd: pinnedUsd,
      cacheHitRate,
      routerUsd,
      paidUsd: perTokenUsd + routerUsd,
      note: `listUsd is an estimate: every call's tokens at the list prices in prices.yaml. paidUsd is what was billed per token: calls on ${[...subscription].join(", ")} ran on a subscription and count $0; the rest use the amount the provider reported billing, plus the router's own Jev calls. pinnedSameTokensUsd prices the same tokens at the pinned model and ignores the cache misses that model would not have had.`,
    };
  }

  function receiptText(r: ReturnType<typeof receipt>): string {
    const lines = [
      `Route receipt (policy ${r.policyVersion}, engine ${r.engine}${r.off ? ", router OFF" : ""})`,
      `${r.calls} calls (${r.delegateCalls} in ${r.delegations} sub-tasks), ${r.switches} model switches, list-price estimate $${r.listUsd.toFixed(4)}, paid per token $${r.paidUsd.toFixed(4)} (router's own calls $${r.routerUsd.toFixed(4)}; ${[...subscription].join(", ")} on subscription)`,
      ...Object.entries(r.byModel).map(([m, b]) =>
        `  ${m}: ${b.calls} calls, $${b.listUsd.toFixed(4)}, cache read ${b.cacheRead}, cache write ${b.cacheWrite}, output ${b.output}`),
      `Cache hit rate ${(100 * r.cacheHitRate).toFixed(1)}% (cache reads ÷ prompt tokens)`,
      `Estimate, same tokens on the pinned model ${policy.pinnedModel} (configuration A): $${r.pinnedSameTokensUsd.toFixed(4)}`,
    ];
    return lines.join("\n") + "\n";
  }

  // Second routing level: hand a written sub-task to a separate Pi on the model the policy picks.
  const delegateOn = policy.delegate?.enabled && (process.env.ROUTE_DELEGATE ?? (fileCfg.delegate === false ? "0" : "1")) !== "0";
  if (delegateOn) pi.registerTool({
    name: "delegate",
    label: "Delegate",
    description:
      "Hand a self-contained sub-task to a separate agent that sees only your spec, not this conversation. " +
      "kind: search (read-only: find code, explain how something works), edit (a small change the spec fully describes), " +
      "review (read-only: check a change or plan for mistakes). The router picks the model. Returns the sub-agent's report.",
    promptSnippet: "Hand a self-contained sub-task (search, edit or review) to a separate agent that sees only a written spec",
    promptGuidelines: [
      "When you need to find where something is defined or used across several files, or how a part of the code works, prefer delegate with kind search: it runs on a cheaper model in a fresh context and returns only the answer, which keeps this conversation short and cheap.",
      "A delegate spec must name the files or directories, the goal and what to report, because the sub-agent sees nothing else.",
      "Do not use delegate for the main fix itself or for anything you could do in one or two tool calls.",
    ],
    parameters: Type.Object({
      kind: Type.Union(DELEGATE_KINDS.map((k) => Type.Literal(k))),
      spec: Type.String({ description: "Everything the sub-agent needs: goal, files, constraints, and what to report back" }),
      files: Type.Optional(Type.Array(Type.String(), { description: "Files the sub-task is about" })),
    }),
    async execute(_id: string, params: { kind: DelegateKind; spec: string; files?: string[] }, signal: AbortSignal | undefined, _onUpdate: unknown, ctx: ExtensionContext) {
      const route = routeDelegate(policy, params.kind, params.spec, params.files ?? [], { off, done: delegations, spentUsd });
      trace?.write("delegate_route", { subtask: params.kind, specChars: params.spec.length, files: params.files ?? [], ...route });
      if (!route.ok) return { content: [{ type: "text", text: `Not delegated: ${route.why}` }], details: { route } };
      delegations++;
      if (ctx.hasUI) ctx.ui.notify(`router: sub-task (${params.kind}) → ${route.tier} ${route.model}/${route.effort}`, "info");
      const tier = route.tier;
      let listUsd = 0;
      const res = await runChild(childArgs(route, params.kind, params.spec), ctx.cwd, policy.delegate.timeoutSeconds * 1000, signal, (m) => {
        const full = `${m.provider}/${m.model}`;
        const usage = { input: m.usage.input ?? 0, cacheRead: m.usage.cacheRead ?? 0, cacheWrite: m.usage.cacheWrite ?? 0, output: m.usage.output ?? 0 };
        const p = pricesFor(full);
        const pp = pinnedPrices();
        const usd = p ? actualCost(p, usage) : (m.usage.cost?.total ?? 0);
        listUsd += usd;
        spentUsd += usd;
        calls.push({ model: full, tier, usage, listUsd: usd, pinnedUsd: pp ? actualCost(pp, usage) : usd, delegate: true, billedUsd: billed(m.provider, m.usage, usd) });
        trace?.write("usage", { model: full, tier, delegate: true, usage, listUsd: usd, piCostUsd: m.usage.cost?.total });
        try {
          pi.appendUsage({ kind: "subagent", provider: m.provider, model: m.model, usage: m.usage, note: `delegate ${params.kind}` } as any);
        } catch {}
      }, { policyPath, tier });
      for (const block of res.floorBlocks) {
        raiseFloor(block.floorTier);
        trace?.write("floor_guard", { child: true, ...block });
      }
      trace?.write("delegate_end", { subtask: params.kind, model: route.model, status: res.status, turns: res.turns, listUsd, durationMs: res.durationMs,
        stderrTail: res.status === "completed" ? undefined : res.stderr.slice(-1500) });
      const out = res.output.length > 12_000 ? res.output.slice(0, 12_000) + "\n[report cut at 12,000 characters]" : res.output;
      const footer = `[delegate ${params.kind}: ${route.model} at ${route.effort}, ${res.turns} calls, ${(res.durationMs / 1000).toFixed(0)}s, list-price $${listUsd.toFixed(4)}, ${res.status}]`;
      const body = res.status === "completed" ? out || "(the sub-agent returned no report)"
        : `The sub-task ${res.status}. ${out ? "Last report:\n" + out : ""}${res.stderr ? "\nError output (tail):\n" + res.stderr.slice(-1500) : ""}`;
      const blocks = res.floorBlocks.map((block) => `[delegate blocked ${block.tool}: ${floorReason(block)}]`);
      return { content: [{ type: "text", text: [body, ...blocks, footer].join("\n\n") }],
        details: { route, status: res.status, turns: res.turns, listUsd } };
    },
  } as any);

  function explain(d: Decision): string {
    const move = d.switched ? `switched ${d.from?.tier} → ${d.to.tier}` : d.effortChanged ? `effort ${d.from?.effort} → ${d.to.effort}` : `stayed on ${d.to.tier}`;
    const cost = d.estimates.stay
      ? ` Estimated next call: stay $${d.estimates.stay.usd.toFixed(4)}${d.estimates.candidates.map((c) => `, ${c.tier} $${c.usd.toFixed(4)}${c.cacheWarm ? "" : " (cold cache)"}`).join("")}.`
      : "";
    return `Call ${d.callIndex}: ${move} (${d.to.model}, ${d.to.effort}). ${d.why}${cost}`;
  }

  pi.registerCommand("route", {
    description: "Router: /route [status|off|on|engine <rules|jev>|why [n]|receipt]",
    handler: async (args, ctx) => {
      const [cmd, arg] = args.trim().split(/\s+/);
      const say = (s: string) => {
        trace?.write("command", { args, reply: s });
        if (ctx.hasUI) ctx.ui.notify(s, "info");
        else console.log(s);
      };
      switch (cmd || "status") {
        case "off":
          off = true;
          say(`Router off: every call now goes to ${policy.pinnedModel}.`);
          break;
        case "on":
          off = false;
          say("Router on.");
          break;
        case "engine":
          if (!arg || !engines[arg]) return say(`Engines: ${Object.keys(engines).join(", ")}`);
          engineName = arg;
          say(`Engine: ${arg}. The policy is unchanged.`);
          break;
        case "why": {
          // /route why [n]: the latest n decisions in plain words (default 5).
          const n = Math.max(1, Math.min(50, Number(arg) || 5));
          const ds = recentDecisions.slice(-n);
          say(ds.length ? ds.map(explain).join("\n") : "No decision yet.");
          break;
        }
        case "receipt":
          say(receiptText(receipt()));
          break;
        default:
          say([
            `Router ${off ? "OFF" : "on"}, engine ${engineName}, policy ${policy.version} (${policyPath})`,
            `Tiers: ${policy.tiers.map((t) => `${t.name}=${t.model}`).join(", ")}`,
            lastDecision ? `Last: ${lastDecision.to.tier}/${lastDecision.to.effort} — ${lastDecision.why}` : "No decision yet.",
            `Spend toward the cost ceiling: $${spentUsd.toFixed(4)}`,
          ].join("\n"));
      }
    },
  });
}
