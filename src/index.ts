import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { registerFreehandsCommand } from "./commands.js";
import {
  buildSystemPrompt,
  DEFAULT_TURN_WARN_THRESHOLD,
  FREEHAND_INTERNAL_TOOLS,
  readConfig,
  writeConfig,
} from "./config.js";
import { registerContextEditTool } from "./context-edit.js";
import { formatMeter } from "./meter.js";
import {
  getAvailableEffortLevels,
  modelSupportsEffortControl,
  registerSetEffortTool,
} from "./set-effort.js";
import type { ExtensionState, ModelCapabilities } from "./types.js";
import { modelSupportsImage, registerViewImageTool } from "./view-image.js";

export default function (pi: ExtensionAPI): void {
  const state: ExtensionState = {
    enabled: false,
    allowedTools: [],
    turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
    effortControl: false,
    savedTools: undefined,
    runStartMs: Date.now(),
    turnNumber: 0,
    pendingEdits: [],
  };

  function syncStatus(ctx: ExtensionContext): void {
    if (!ctx.hasUI) return;
    ctx.ui.setStatus("freehand", state.enabled ? "freehand" : undefined);
  }

  function getAllowedRegisteredTools(): string[] {
    const registered = new Set(pi.getAllTools().map((tool) => tool.name));
    return state.allowedTools.filter((name) => registered.has(name));
  }

  function isEffortControlActive(
    model: ModelCapabilities | undefined,
  ): boolean {
    return state.effortControl && modelSupportsEffortControl(model);
  }

  function getActiveFreehandTools(
    model: ModelCapabilities | undefined,
  ): string[] {
    return [
      "bash",
      "context_edit",
      ...(modelSupportsImage(model) ? ["view_image"] : []),
      ...(isEffortControlActive(model) ? ["set_effort"] : []),
      ...getAllowedRegisteredTools(),
    ];
  }

  function applyTools(model: ModelCapabilities | undefined): void {
    if (state.enabled) {
      state.savedTools ??= pi
        .getActiveTools()
        .filter((name) => !FREEHAND_INTERNAL_TOOLS.has(name));
      pi.setActiveTools(getActiveFreehandTools(model));
    } else if (state.savedTools) {
      pi.setActiveTools(state.savedTools);
      state.savedTools = undefined;
    }
  }

  function persistConfig(): void {
    writeConfig({
      enabled: state.enabled,
      allowedTools: state.allowedTools,
      turnWarnThreshold: state.turnWarnThreshold,
      effortControl: state.effortControl,
    });
  }

  function restoreState(ctx: ExtensionContext): void {
    const config = readConfig();
    state.enabled = config.enabled;
    state.allowedTools = config.allowedTools;
    state.turnWarnThreshold = config.turnWarnThreshold;
    state.effortControl = config.effortControl;
    state.pendingEdits = [];
    if (state.enabled) {
      applyTools(ctx.model);
    }
    syncStatus(ctx);
  }

  function setEnabled(next: boolean, ctx: ExtensionContext): void {
    if (next === state.enabled) {
      syncStatus(ctx);
      return;
    }
    state.enabled = next;
    applyTools(ctx.model);
    persistConfig();
    syncStatus(ctx);
  }

  pi.on("session_start", (_event, ctx) => {
    restoreState(ctx);
  });
  pi.on("session_tree", (_event, ctx) => {
    restoreState(ctx);
  });
  pi.on("model_select", (event) => {
    if (state.enabled) {
      applyTools(event.model);
    }
  });

  pi.on("before_agent_start", (_event, ctx) => {
    state.runStartMs = Date.now();
    state.turnNumber = 0;
    if (!state.enabled) return;
    applyTools(ctx.model);
    return {
      systemPrompt: buildSystemPrompt({
        extraTools: getAllowedRegisteredTools(),
        includeViewImage: modelSupportsImage(ctx.model),
        effortLevels: state.effortControl
          ? getAvailableEffortLevels(ctx.model)
          : [],
        turnWarnThreshold: state.turnWarnThreshold,
      }),
    };
  });

  pi.on("turn_start", (event) => {
    state.turnNumber = event.turnIndex + 1;
  });

  pi.on("session_before_compact", (event, ctx) => {
    if (!state.enabled) return;
    if (event.reason === "threshold") {
      return { cancel: true };
    }
    if (event.reason === "manual" && ctx.hasUI) {
      ctx.ui.notify(
        "If you did not run /compact yourself, disable or remove the extension that triggered compaction. Freehand mode leaves context management to the model through context_edit.",
        "warning",
      );
    }
    return;
  });

  pi.on("tool_result", (event, ctx) => {
    if (!state.enabled) return;
    const effortLevel = isEffortControlActive(ctx.model)
      ? pi.getThinkingLevel()
      : undefined;
    const meter = formatMeter(
      ctx,
      state.runStartMs,
      state.turnNumber,
      state.turnWarnThreshold,
      effortLevel,
    );
    const content = Array.isArray(event.content) ? [...event.content] : [];
    content.push({ type: "text", text: `\n${meter}` });
    return { content };
  });

  pi.on("turn_end", (event) => {
    if (state.pendingEdits.length === 0) return;
    const edits = state.pendingEdits;
    state.pendingEdits = [];
    return {
      entries: [...event.entries, ...edits],
    };
  });

  registerContextEditTool(pi, state);
  registerViewImageTool(pi);
  registerSetEffortTool(pi, state);
  registerFreehandsCommand(pi, state, {
    getAllowedRegisteredTools,
    getActiveFreehandTools: (ctx) => getActiveFreehandTools(ctx.model),
    applyTools: (ctx) => {
      applyTools(ctx.model);
    },
    setEnabled,
    persistConfig,
  });
}
