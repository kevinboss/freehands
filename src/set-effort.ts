import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type {
  EffortLevel,
  ExtensionState,
  ModelCapabilities,
} from "./types.js";

const ALL_EFFORT_LEVELS: readonly EffortLevel[] = [
  "off",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
];

type ReasoningModel = Pick<ModelCapabilities, "reasoning" | "thinkingLevelMap">;

export function getAvailableEffortLevels(
  model: ReasoningModel | undefined,
): EffortLevel[] {
  if (!model?.reasoning) return [];
  return ALL_EFFORT_LEVELS.filter((level) => {
    const mapped = model.thinkingLevelMap?.[level];
    if (mapped === null) return false;
    if (level === "xhigh" || level === "max") return mapped !== undefined;
    return true;
  });
}

export function modelSupportsEffortControl(
  model: ReasoningModel | undefined,
): boolean {
  return getAvailableEffortLevels(model).length >= 2;
}

function errorResult(text: string) {
  return Promise.resolve({
    content: [{ type: "text" as const, text }],
    isError: true,
    details: {},
  });
}

export function registerSetEffortTool(
  pi: ExtensionAPI,
  state: ExtensionState,
): void {
  pi.registerTool({
    name: "set_effort",
    label: "Set Effort",
    description:
      "Set your reasoning effort level for subsequent turns. Switching effort can cause a one-turn cache miss proportional to current context size. Switching effort in the same turn as context_edit causes only one miss.",
    defaultActive: false,
    parameters: Type.Object({
      level: Type.String({
        description:
          "Target reasoning effort level supported by the active model (for example low, medium, or high).",
      }),
    }),
    execute(_toolCallId, params, signal, _onUpdate, ctx) {
      if (signal?.aborted) {
        return errorResult("Operation aborted.");
      }

      if (!state.effortControl) {
        return errorResult(
          "Model effort control is disabled. Enable it in /freehands settings.",
        );
      }

      const available = getAvailableEffortLevels(ctx.model);
      if (available.length < 2) {
        const modelId = ctx.model?.id ?? "unknown";
        return errorResult(
          `Active model (${modelId}) does not support adjustable reasoning effort.`,
        );
      }

      const requested = params.level.trim().toLowerCase();
      const matched = available.find((level) => level === requested);
      if (!matched) {
        const modelId = ctx.model?.id ?? "active model";
        return errorResult(
          `Unsupported effort level "${params.level}". Available levels for ${modelId}: ${available.join(", ")}.`,
        );
      }

      const previous = pi.getThinkingLevel();
      pi.setThinkingLevel(matched);
      const current = pi.getThinkingLevel();
      const text =
        current === previous
          ? `Reasoning effort unchanged (${current}).`
          : `Reasoning effort set to ${current} (was ${previous}). Takes effect on the next turn.`;

      return Promise.resolve({
        content: [{ type: "text", text }],
        details: {
          previous,
          current,
          requested: matched,
        },
      });
    },
  });
}
