import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { isRecord, type SessionUsage } from "./types.js";

function nonNegativeFinite(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(1)}M`;
  if (tokens >= 10_000) return `${Math.round(tokens / 1_000)}k`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

export interface MeterContext {
  getContextUsage: ExtensionContext["getContextUsage"];
  sessionManager: { getBranch(): readonly unknown[] };
}

function computeSessionUsage(ctx: MeterContext): SessionUsage {
  const branch: readonly unknown[] = ctx.sessionManager.getBranch();
  return branch.reduce<SessionUsage>(
    (acc, raw) => {
      if (
        !isRecord(raw) ||
        !isRecord(raw.message) ||
        !isRecord(raw.message.usage)
      )
        return acc;
      const { usage } = raw.message;
      const cost = isRecord(usage.cost)
        ? nonNegativeFinite(usage.cost.total)
        : 0;
      const inputTokens =
        nonNegativeFinite(usage.input) +
        nonNegativeFinite(usage.cacheRead) +
        nonNegativeFinite(usage.cacheWrite);
      const outputTokens = nonNegativeFinite(usage.output);
      return {
        cost: acc.cost + cost,
        inputTokens: acc.inputTokens + inputTokens,
        outputTokens: acc.outputTokens + outputTokens,
      };
    },
    { cost: 0, inputTokens: 0, outputTokens: 0 },
  );
}

export function formatMeter(
  ctx: MeterContext,
  runStartMs: number,
  turnNumber: number,
  turnWarnThreshold: number,
): string {
  const usage = ctx.getContextUsage();
  const ctxPart =
    usage?.tokens != null && usage.contextWindow
      ? `context ${Math.round((usage.tokens / usage.contextWindow) * 100)}% (${usage.tokens}/${usage.contextWindow})`
      : "context n/a";
  const session = computeSessionUsage(ctx);
  const spendPart =
    session.cost > 0
      ? `cost $${session.cost.toFixed(4)}`
      : session.inputTokens > 0 || session.outputTokens > 0
        ? `used ${formatTokenCount(session.inputTokens)} in / ${formatTokenCount(session.outputTokens)} out`
        : undefined;
  const elapsedSec = Math.max(0, Math.round((Date.now() - runStartMs) / 1000));
  const warnPart =
    turnWarnThreshold > 0 && turnNumber >= turnWarnThreshold
      ? `WARNING: turn ${turnNumber} reached. Pause and check in if stuck.`
      : undefined;
  const parts = [
    `turn ${turnNumber}`,
    ctxPart,
    ...(spendPart ? [spendPart] : []),
    `elapsed ${elapsedSec}s`,
    ...(warnPart ? [warnPart] : []),
  ];
  return `[meter: ${parts.join(" | ")}]`;
}
