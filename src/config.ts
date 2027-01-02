import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isRecord, type EffortLevel, type FreehandConfig } from "./types.js";

export const DEFAULT_TURN_WARN_THRESHOLD = 0;
export const TURN_WARN_VALUES: readonly string[] = [
  "off",
  "10",
  "15",
  "20",
  "30",
  "50",
];

export const FREEHAND_INTERNAL_TOOLS: ReadonlySet<string> = new Set([
  "context_edit",
  "view_image",
  "set_effort",
]);

export const FREEHAND_MANAGED_TOOLS: ReadonlySet<string> = new Set([
  "bash",
  ...FREEHAND_INTERNAL_TOOLS,
]);

export interface SystemPromptOptions {
  extraTools: readonly string[];
  includeViewImage: boolean;
  effortLevels: readonly EffortLevel[];
  turnWarnThreshold: number;
}

function getConfigPath(): string {
  const envDir = process.env.PI_CODING_AGENT_DIR;
  const agentDir =
    envDir && envDir.length > 0 ? envDir : join(homedir(), ".pi", "agent");
  return join(agentDir, "freehands.json");
}

function normalizeAllowedTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (
      typeof item === "string" &&
      item.length > 0 &&
      !FREEHAND_MANAGED_TOOLS.has(item)
    ) {
      seen.add(item);
    }
  }
  return [...seen];
}

export function normalizeTurnWarnThreshold(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw))
    return DEFAULT_TURN_WARN_THRESHOLD;
  const rounded = Math.floor(raw);
  return rounded >= 0 ? rounded : DEFAULT_TURN_WARN_THRESHOLD;
}

export function readConfig(): FreehandConfig {
  const defaults: FreehandConfig = {
    enabled: false,
    allowedTools: [],
    turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
    effortControl: false,
  };
  const configPath = getConfigPath();
  if (!existsSync(configPath)) return defaults;
  try {
    const parsed: unknown = JSON.parse(readFileSync(configPath, "utf8"));
    if (!isRecord(parsed)) return defaults;
    return {
      enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : false,
      allowedTools: normalizeAllowedTools(parsed.allowedTools),
      turnWarnThreshold: normalizeTurnWarnThreshold(parsed.turnWarnThreshold),
      effortControl:
        typeof parsed.effortControl === "boolean"
          ? parsed.effortControl
          : false,
    };
  } catch {
    return defaults;
  }
}

export function writeConfig(config: FreehandConfig): void {
  const configPath = getConfigPath();
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

export function buildSystemPrompt(options: SystemPromptOptions): string {
  const hasEffortControl = options.effortLevels.length >= 2;
  const tools = [
    "- `bash`: run shell commands for file reading, editing, searching, git, builds, and tests (each call starts a fresh shell).",
    "- `context_edit`: `list`, `read`, `drop` (one `targetId` or `targetIds`), or `replace` (one `targetId` + `replacement`, or `replacements`) on earlier messages in your working context. Use it to drop or replace stale or bulky output so you stay focused and reduce overhead.",
    ...(options.includeViewImage
      ? ["- `view_image`: inspect a local image file."]
      : []),
    ...(hasEffortControl
      ? [
          `- \`set_effort\`: set your reasoning effort level for subsequent turns (available: ${options.effortLevels.join(", ")}; current level is shown in the resource meter). Use \`set_effort\` to drop effort on routine work and raise it for hard reasoning. Switching effort can cause a one-turn cache miss proportional to current context size. Switching effort in the same turn as \`context_edit\` causes only one miss.`,
        ]
      : []),
  ];
  const autonomyLine = hasEffortControl
    ? "You decide how to approach the task, manage your context, and set your reasoning effort."
    : "You decide how to approach the task and manage your context.";
  const meterLine = hasEffortControl
    ? "Each tool result includes a resource meter showing turn number, current reasoning effort, context usage, cumulative session tokens (with cached input tokens when nonzero), dollar cost (when nonzero), and elapsed time."
    : "Each tool result includes a resource meter showing turn number, context usage, cumulative session tokens (with cached input tokens when nonzero), dollar cost (when nonzero), and elapsed time.";
  const lines = [
    "You are a coding agent working directly in the user's workspace.",
    "Your goal is to complete the task as efficiently and accurately as possible.",
    autonomyLine,
    "",
    "Available tools:",
    ...tools,
    ...(options.extraTools.length > 0
      ? [`Additional allowed tools: ${options.extraTools.join(", ")}.`]
      : []),
    "",
    "Automatic threshold compaction is disabled while Freehand mode is active.",
    meterLine,
    ...(options.turnWarnThreshold > 0
      ? [
          `A warning appears in the meter starting at turn ${options.turnWarnThreshold}.`,
        ]
      : []),
  ];
  return lines.join("\n");
}
