// Engine 2: hosted decision model (Jev by TypeSafe AI), called through Pi's
// ctx.modelRegistry.classify(). The answer is advice only; the policy applies floors after.
//
// Which classifier: JEV_PROVIDER / JEV_MODEL env vars or route.json, default
// openrouter / typesafe/jev-1.14 (one OpenRouter key covers it). With a TypeSafe key
// use JEV_PROVIDER=typesafe JEV_MODEL=jev-latest.
//
// Injection hardening: Jev sees the features and only the first 2,000 characters of
// the task text, and policy.minEngineConfidence (0.8) drops low-confidence answers,
// which in willkelly/jev-evaluation caught about three quarters of injected tickets.

import type { Advice, Engine, Features, Policy } from "../types.ts";

// The slice of Pi's ExtensionContext this engine needs.
export interface ClassifierHost {
  modelRegistry: {
    findOfType(type: "classifier", provider: string, id: string): unknown;
    classify(model: unknown, input: unknown, opts?: { signal?: AbortSignal }): Promise<any>;
  };
}

export interface JevConfig { provider?: string; model?: string }

export function makeJevEngine(
  getHost: () => ClassifierHost | undefined,
  onUsage?: (provider: string, model: string, u: any) => void,
  cfg: JevConfig = {},
): Engine {
  return {
    name: "jev",
    async suggest(f: Features, policy: Policy): Promise<Advice> {
      const fallback: Advice = { engine: "jev", tier: policy.startTier, effort: "medium", confidence: 0,
        rationale: "Jev unavailable; no advice." };
      const host = getHost();
      if (!host) return fallback;
      const provider = process.env.JEV_PROVIDER ?? cfg.provider ?? "openrouter";
      const id = process.env.JEV_MODEL ?? cfg.model ?? "typesafe/jev-1.14";
      const jev = host.modelRegistry.findOfType("classifier", provider, id);
      if (!jev) return { ...fallback, rationale: `Jev model ${provider}/${id} not found; no advice.` };

      const criteria: Record<string, string> = {};
      for (const t of policy.tiers) criteria[t.name] = `Use the ${t.name} model (${t.model}).`;
      const result = await host.modelRegistry.classify(jev, {
        state: {
          task: f.taskText.slice(0, 2000),
          call_number: f.callIndex,
          prefix_tokens: f.prefixTokens,
          run_signals: f.signals,
          signals_over_threshold: f.firing,
        },
        questions: {
          tier: {
            type: "choice",
            instructions: "Which model tier should handle the coding agent's next step? Choose the cheapest tier that will still do the step correctly.",
            criteria,
          },
        },
      });
      if (result?.usage) onUsage?.(provider, id, result.usage);
      const answer = result?.stopReason === "stop" ? result.answers?.tier : undefined;
      if (answer?.type !== "choice") return fallback;
      const probs: Record<string, number> = answer.probabilities ?? {};
      const [tier, p] = Object.entries(probs).sort((a, b) => b[1] - a[1])[0] ?? [policy.startTier, 0];
      return { engine: "jev", tier, effort: "medium", confidence: p,
        rationale: `Jev chose ${tier} with probability ${p.toFixed(2)}.` };
    },
  };
}
