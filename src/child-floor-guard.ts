import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { CHILD_FLOOR_BLOCK_ENTRY, floorReason, toolFloor } from "./floor-guard.ts";
import { loadPolicy, rank } from "./policy.ts";

export default function (pi: ExtensionAPI) {
  const policyPath = process.env.ROUTE_CHILD_POLICY;
  const tierAtCall = process.env.ROUTE_CHILD_TIER;
  if (!policyPath || !tierAtCall) throw new Error("Child floor guard needs a policy and tier.");
  const policy = loadPolicy(policyPath);
  const tierRank = rank(policy, tierAtCall);
  pi.on("tool_call", (event, ctx) => {
    const hit = toolFloor(policy, event, ctx.cwd);
    if (!hit || tierRank >= rank(policy, hit.floorTier)) return;
    pi.appendEntry(CHILD_FLOOR_BLOCK_ENTRY, { tool: event.toolName, ...hit, tierAtCall });
    return { block: true, reason: `${floorReason(hit)} Ask the parent to handle this path.` };
  });
}
