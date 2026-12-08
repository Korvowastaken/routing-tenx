// One Jev classification through Pi's model registry, run inside a container.
// Usage: pi -e /work/scripts/smoke-jev.ts -p --provider openrouter --model deepseek/deepseek-v4.1-flash "/jevtest"
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
export default function (pi: ExtensionAPI) {
  pi.registerCommand("jevtest", {
    description: "Smoke-test Jev through OpenRouter",
    handler: async (_args, ctx) => {
      const jev = ctx.modelRegistry.findOfType("classifier", "openrouter", "typesafe/jev-1.14");
      if (!jev) return console.log("JEV NOT FOUND");
      const r = await ctx.modelRegistry.classify(jev, {
        state: { task: "Fix a typo in README.md", signals_over_threshold: [] },
        questions: { tier: { type: "choice", instructions: "Which model tier should do this step?", criteria: { cheap: "Cheap model", strong: "Strong model" } } },
      });
      console.log("JEV", r.stopReason, JSON.stringify(r.answers?.tier), r.errorMessage ?? "");
    },
  });
}
