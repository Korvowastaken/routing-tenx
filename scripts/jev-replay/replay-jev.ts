// Replays saved states through Jev for each variant in /work/variants.json.
// pi -e /work/replay-jev.ts -p --provider openrouter --model deepseek/deepseek-v4.1-flash --no-session "/jevreplay <round> <split>"
import fs from "node:fs";

export default function (pi: any) {
  pi.registerCommand("jevreplay", {
    description: "Replay saved router states through Jev",
    handler: async (args: string, ctx: any) => {
      const [round, split] = (args ?? "").trim().split(/\s+/);
      const jev = ctx.modelRegistry.findOfType("classifier", "openrouter", "typesafe/jev-1.14");
      if (!jev) return console.log("JEV NOT FOUND");
      const states = JSON.parse(fs.readFileSync("/work/states-all.json", "utf8")).filter((s: any) => !split || s.split === split);
      const variants = JSON.parse(fs.readFileSync(`/work/variants-${round}.json`, "utf8"));
      const out: any[] = [];
      let cost = 0;
      for (const v of variants) {
        await Promise.all(states.map(async (s: any) => {
          const state: any = {};
          for (const k of v.keys) state[k] = s[k];
          let r: any;
          for (let attempt = 0; attempt < 3; attempt++) {
            r = await ctx.modelRegistry.classify(jev, {
              state, questions: { q: { type: "choice", instructions: v.instructions, criteria: v.criteria } } });
            if (r?.stopReason === "stop") break;
          }
          cost += r?.usage?.cost?.total ?? 0;
          const probs: Record<string, number> = r?.answers?.q?.probabilities ?? {};
          const tierProbs: Record<string, number> = {};
          for (const [k, p] of Object.entries(probs)) {
            const t = v.map?.[k] ?? k;
            tierProbs[t] = (tierProbs[t] ?? 0) + p;
          }
          out.push({ variant: v.name, run: s.run, split: s.split, call: s.callIndex, label: s.label, tier: s.tier,
            stop: r?.stopReason, err: r?.errorMessage, probs, tierProbs });
        }));
        console.log("DONE", v.name);
      }
      fs.writeFileSync(`/work/results-${round}${split ? "-" + split : ""}.json`, JSON.stringify(out, null, 1));
      console.log("COST", cost.toFixed(6));
    },
  });
}
