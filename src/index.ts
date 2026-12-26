import type {
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { registerFreehandsCommand } from "./commands.js";
import {
  buildSystemPrompt,
  DEFAULT_TURN_WARN_THRESHOLD,
  readConfig,
  writeConfig,
} from "./config.js";
import { registerContextEditTool } from "./context-edit.js";
import { formatMeter } from "./meter.js";
import type { ExtensionState } from "./types.js";

export default function (pi: ExtensionAPI): void {
  const state: ExtensionState = {
    enabled: false,
    allowedTools: [],
    turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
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

  function applyTools(): void {
    if (state.enabled) {
      state.savedTools ??= pi
        .getActiveTools()
        .filter((name) => name !== "context_edit");
      pi.setActiveTools([
        "bash",
        "context_edit",
        ...getAllowedRegisteredTools(),
      ]);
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
    });
  }

  function restoreState(ctx: ExtensionContext): void {
    const config = readConfig();
    state.enabled = config.enabled;
    state.allowedTools = config.allowedTools;
    state.turnWarnThreshold = config.turnWarnThreshold;
    state.pendingEdits = [];
    if (state.enabled) {
      applyTools();
    }
    syncStatus(ctx);
  }

  function setEnabled(next: boolean, ctx: ExtensionContext): void {
    if (next === state.enabled) {
      syncStatus(ctx);
      return;
    }
    state.enabled = next;
    applyTools();
    persistConfig();
    syncStatus(ctx);
  }

  pi.on("session_start", (_event, ctx) => {
    restoreState(ctx);
  });
  pi.on("session_tree", (_event, ctx) => {
    restoreState(ctx);
  });

  pi.on("before_agent_start", () => {
    state.runStartMs = Date.now();
    state.turnNumber = 0;
    if (!state.enabled) return;
    applyTools();
    return { systemPrompt: buildSystemPrompt(getAllowedRegisteredTools()) };
  });

  pi.on("turn_start", (event) => {
    state.turnNumber = event.turnIndex + 1;
  });

  pi.on("session_before_compact", (event) => {
    if (state.enabled && event.reason === "threshold") {
      return { cancel: true };
    }
    return;
  });

  pi.on("tool_result", (event, ctx) => {
    if (!state.enabled) return;
    const meter = formatMeter(
      ctx,
      state.runStartMs,
      state.turnNumber,
      state.turnWarnThreshold,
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
  registerFreehandsCommand(pi, state, {
    getAllowedRegisteredTools,
    applyTools,
    setEnabled,
    persistConfig,
  });
}
