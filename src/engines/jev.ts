// Engine 2: hosted decision model (Jev by TypeSafe AI), called through Pi's
// ctx.modelRegistry.classify(). The answer is advice only; the policy applies floors after.
//
// Which classifier: JEV_PROVIDER / JEV_MODEL env vars, default typesafe/jev-latest.
// Through OpenRouter use JEV_PROVIDER=openrouter JEV_MODEL=typesafe/jev-1.14.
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

export function makeJevEngine(getHost: () => ClassifierHost | undefined, onUsage?: (u: any) => void): Engine {
  return {
    name: "jev",
    async suggest(f: Features, policy: Policy): Promise<Advice> {
      const fallback: Advice = { engine: "jev", tier: policy.startTier, effort: "medium", confidence: 0,
        rationale: "Jev unavailable; no advice." };
      const host = getHost();
      if (!host) return fallback;
      const provider = process.env.JEV_PROVIDER ?? "typesafe";
      const id = process.env.JEV_MODEL ?? "jev-latest";
      const jev = host.modelRegistry.findOfType("classifier", provider, id);
      if (!jev) return fallback;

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
      if (result?.usage) onUsage?.(result.usage);
      const answer = result?.stopReason === "stop" ? result.answers?.tier : undefined;
      if (answer?.type !== "choice") return fallback;
      const probs: Record<string, number> = answer.probabilities ?? {};
      const [tier, p] = Object.entries(probs).sort((a, b) => b[1] - a[1])[0] ?? [policy.startTier, 0];
      return { engine: "jev", tier, effort: "medium", confidence: p,
        rationale: `Jev chose ${tier} with probability ${p.toFixed(2)}.` };
    },
  };
}
