// Cache probe: what the Codex login reports when effort or model changes mid-session.
// Run only inside a container (see scripts/probe-cache.sh). Writes one JSON line per
// assistant call to $PROBE_OUT (usage numbers only, never auth).
//
// Plan, by assistant call number (1-based); each change is made at turn_end so it applies
// to the next call:
//   after call 2: effort medium -> high on the same model   (does the cache survive?)
//   after call 4: switch to $PROBE_ALT                      (a warm switch: cold prefix?)
//   after call 5: switch back to the start model at high    (is the old cache still warm?)
import { appendFileSync } from "node:fs";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const out = process.env.PROBE_OUT ?? "/out/probe.jsonl";
  const alt = process.env.PROBE_ALT ?? "openai-codex/gpt-6.1-terra";
  let n = 0;
  let start: string | undefined;
  const log = (o: Record<string, unknown>) => appendFileSync(out, JSON.stringify(o) + "\n");

  const setModel = async (full: string, ctx: any) => {
    const i = full.indexOf("/");
    const m = ctx.modelRegistry.find(full.slice(0, i), full.slice(i + 1));
    if (!m) return log({ event: "error", what: `model ${full} not found` });
    const ok = await pi.setModel(m);
    log({ event: "setModel", to: full, ok, afterCall: n });
  };

  pi.on("message_end", async (e) => {
    const m = e.message as any;
    if (m?.role !== "assistant") return;
    n++;
    start ??= `${m.provider}/${m.model}`;
    const u = m.usage ?? {};
    log({
      event: "call", n, model: `${m.provider}/${m.model}`, responseModel: m.responseModel,
      thinkingLevel: m.thinkingLevel, providerThinkingLevel: m.providerThinkingLevel,
      input: u.input, cacheRead: u.cacheRead, cacheWrite: u.cacheWrite, output: u.output,
      reasoning: u.reasoning, piCostUsd: u.cost?.total, timestamp: m.timestamp, durationMs: m.durationMs,
      stopReason: m.stopReason, error: m.errorMessage,
    });
  });

  pi.on("turn_end", async (_e, ctx) => {
    if (n === 2) {
      pi.setThinkingLevel("high");
      log({ event: "setThinkingLevel", to: "high", afterCall: n });
    } else if (n === 4) {
      await setModel(alt, ctx);
    } else if (n === 5 && start) {
      await setModel(start, ctx);
      pi.setThinkingLevel("high");
      log({ event: "setThinkingLevel", to: "high", afterCall: n });
    }
  });
}
