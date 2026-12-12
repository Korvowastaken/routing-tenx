import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ToolCallEvent } from "@earendil-works/pi-coding-agent";
import { Type, type Static } from "typebox";
import { toolPaths } from "./features.ts";
import { floorFor, rank } from "./policy.ts";
import type { Policy } from "./types.ts";

export const STICKY_FLOOR_ENTRY = "router.sticky_floor";
export const CHILD_FLOOR_BLOCK_ENTRY = "router.child_floor_block";
export const FloorBlockSchema = Type.Object({
  tool: Type.String(),
  path: Type.String(),
  tierAtCall: Type.String(),
  floorTier: Type.String(),
});
export type FloorBlock = Static<typeof FloorBlockSchema>;

export function toolFloor(policy: Policy, { toolName, input }: ToolCallEvent, cwd: string) {
  const paths = toolPaths(toolName, input, true);
  if (paths.length === 0 && (toolName === "ls" || toolName === "find" || toolName === "grep")) paths.push(".");
  let hit: { path: string; floorTier: string } | undefined;
  for (const path of paths) {
    let target = path.replace(/^@/, "");
    if (target === "~" || target.startsWith("~/")) target = resolve(homedir(), target.slice(2));
    if (target.startsWith("file://")) {
      try { target = fileURLToPath(target); } catch { continue; }
    }
    // The trailing slash also matches an explicitly named floor directory.
    const absolute = resolve(cwd, target).replace(/\\/g, "/");
    const floorTier = floorFor(policy, [absolute + "/"], process.platform === "win32");
    if (floorTier && (!hit || rank(policy, floorTier) > rank(policy, hit.floorTier))) hit = { path, floorTier };
  }
  return hit;
}

export function floorReason({ path, floorTier }: Pick<FloorBlock, "path" | "floorTier">): string {
  return `Protected path ${path} needs the ${floorTier} tier.`;
}
