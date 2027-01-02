export type EffortLevel =
  "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export interface ModelCapabilities {
  input: readonly string[];
  reasoning: boolean;
  thinkingLevelMap?: Partial<Record<EffortLevel, string | null | undefined>>;
}

export interface PendingContextEdit {
  type: "context_edit";
  targetId: string;
  replacement: { content: string } | null;
}

export interface FreehandConfig {
  enabled: boolean;
  allowedTools: string[];
  turnWarnThreshold: number;
  effortControl: boolean;
}

export interface ExtensionState {
  enabled: boolean;
  allowedTools: string[];
  turnWarnThreshold: number;
  effortControl: boolean;
  savedTools: string[] | undefined;
  runStartMs: number;
  turnNumber: number;
  pendingEdits: PendingContextEdit[];
}

export interface BranchMessageSummary {
  id: string;
  role: string;
  chars: number;
  preview: string;
  status: "dropped" | "replaced" | undefined;
}

export interface SessionUsage {
  cost: number;
  inputTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
