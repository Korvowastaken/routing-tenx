import { describe, expect, it } from "vitest";
import { appliedEffort, supportedEfforts } from "../src/effort.ts";

// DeepSeek V4.1 Flash's map in Pi 1.8.0's OpenRouter catalog.
const deepseek = { reasoning: true, thinkingLevelMap: { off: "none", minimal: null, low: "low", medium: null, high: "high", xhigh: null, max: "max" } };
const codex = { reasoning: true };

describe("appliedEffort", () => {
  it("raises an unsupported medium to high, as Pi does", () => {
    expect(supportedEfforts(deepseek)).toEqual(["off", "low", "high", "max"]);
    expect(appliedEffort(deepseek, "medium")).toBe("high");
    expect(appliedEffort(deepseek, "minimal")).toBe("low");
  });
  it("keeps a supported level", () => {
    expect(appliedEffort(deepseek, "low")).toBe("low");
    expect(appliedEffort(codex, "medium")).toBe("medium");
  });
  it("returns off for a model without reasoning", () => {
    expect(appliedEffort({ reasoning: false }, "high")).toBe("off");
  });
});
