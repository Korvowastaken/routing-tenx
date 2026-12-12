// The effort Pi will actually send for a model. Pi 1.8.0 clamps a level the model doesn't support
// (thinkingLevelMap[level] === null) to the next supported level up, else the next one down:
// clampThinkingLevel in @earendil-works/pi-ai dist/models.js, which the package doesn't export.
// DeepSeek V4.1 Flash on OpenRouter maps "medium" to null, so a "medium" request runs at "high".

const LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

interface ReasoningModel { reasoning?: boolean; thinkingLevelMap?: Record<string, string | null | undefined> }

export function supportedEfforts(model: ReasoningModel): string[] {
  if (!model.reasoning) return ["off"];
  return LEVELS.filter((level) => {
    const mapped = model.thinkingLevelMap?.[level];
    if (mapped === null) return false;
    if (level === "xhigh" || level === "max") return mapped !== undefined;
    return true;
  });
}

export function appliedEffort(model: ReasoningModel, level: string): string {
  const available = supportedEfforts(model);
  if (available.includes(level)) return level;
  const at = LEVELS.indexOf(level as (typeof LEVELS)[number]);
  if (at === -1) return available[0] ?? "off";
  for (let i = at; i < LEVELS.length; i++) if (available.includes(LEVELS[i])) return LEVELS[i];
  for (let i = at - 1; i >= 0; i--) if (available.includes(LEVELS[i])) return LEVELS[i];
  return "off";
}
