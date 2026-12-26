import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { isRecord, type FreehandConfig } from "./types.js";

export const DEFAULT_TURN_WARN_THRESHOLD = 0;
export const TURN_WARN_VALUES: readonly string[] = [
  "off",
  "10",
  "15",
  "20",
  "30",
  "50",
];

const FREEHAND_SYSTEM_PROMPT = [
  "You are a coding agent working directly in the user's workspace.",
  "Nothing else is decided for you: how you approach the task and manage your context is yours to decide.",
  "You have two tools:",
  "- `bash`: run shell commands for all file reading, editing, searching, git, builds, and tests (each call starts a fresh shell).",
  "- `context_edit`: `list`, `read`, `drop` (single `targetId` or batch `targetIds`), or `replace` earlier messages in your working context to reduce overhead and stay focused.",
  "",
  "Automatic threshold compaction is disabled while Freehand mode is active. Manage your own working context using `context_edit` when earlier output is no longer needed.",
  "Each tool result includes a resource meter showing turn number, context usage, session spend (cost or cumulative tokens), and elapsed time. Use it to pace your work. If a runaway warning appears or turns climb without clear progress, pause and check in with the user.",
  "Keep responses concise and grounded in what you observe.",
].join("\n");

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
      item !== "bash" &&
      item !== "context_edit"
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

export function buildSystemPrompt(extraTools: readonly string[]): string {
  if (extraTools.length === 0) return FREEHAND_SYSTEM_PROMPT;
  return `${FREEHAND_SYSTEM_PROMPT}\nAdditional allowed tools: ${extraTools.join(", ")}.`;
}
