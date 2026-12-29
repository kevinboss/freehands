import {
  getSettingsListTheme,
  type ExtensionAPI,
  type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
  Container,
  type SettingItem,
  SettingsList,
  Text,
} from "@earendil-works/pi-tui";
import {
  FREEHAND_MANAGED_TOOLS,
  normalizeTurnWarnThreshold,
  TURN_WARN_VALUES,
} from "./config.js";
import { listBranchMessages } from "./context-edit.js";
import type { ExtensionState } from "./types.js";

export interface CommandActions {
  getAllowedRegisteredTools(): string[];
  getActiveFreehandTools(ctx: ExtensionContext): string[];
  applyTools(ctx: ExtensionContext): void;
  setEnabled(next: boolean, ctx: ExtensionContext): void;
  persistConfig(): void;
}

async function handleContextCommand(
  pi: ExtensionAPI,
  state: ExtensionState,
  ctx: ExtensionContext,
): Promise<void> {
  if (!ctx.hasUI) {
    pi.sendMessage(
      {
        customType: "freehand",
        content: "Context inspector requires interactive UI.",
        display: true,
      },
      { triggerTurn: false },
    );
    return;
  }
  const dropped: string[] = [];
  for (;;) {
    const branch: readonly unknown[] = ctx.sessionManager.getBranch();
    const active = listBranchMessages(branch, state.pendingEdits).filter(
      (m) => m.status !== "dropped",
    );
    if (active.length === 0) {
      ctx.ui.notify("No active context entries to drop.", "info");
      break;
    }
    const options = [...active]
      .reverse()
      .map((m) => `${m.id}  [${m.role}, ${m.chars} chars]  ${m.preview}`);
    const selected = await ctx.ui.select(
      "Select context entry to drop (Esc when done)",
      options,
    );
    if (!selected) break;
    const targetId = selected.split(/\s+/, 1)[0];
    if (targetId) {
      state.pendingEdits.push({
        type: "context_edit",
        targetId,
        replacement: null,
      });
      dropped.push(targetId);
    }
  }
  if (dropped.length > 0) {
    ctx.ui.notify(
      `Queued ${dropped.length} context ${dropped.length === 1 ? "entry" : "entries"} for removal on next turn: ${dropped.join(", ")}.`,
      "info",
    );
  }
}

async function handleSettingsCommand(
  pi: ExtensionAPI,
  state: ExtensionState,
  actions: CommandActions,
  ctx: ExtensionContext,
): Promise<void> {
  if (!ctx.hasUI) {
    pi.sendMessage(
      {
        customType: "freehand",
        content: "Settings UI requires interactive UI.",
        display: true,
      },
      { triggerTurn: false },
    );
    return;
  }
  const extraTools = pi
    .getAllTools()
    .map((tool) => tool.name)
    .filter((name) => !FREEHAND_MANAGED_TOOLS.has(name))
    .sort();
  await ctx.ui.custom((tui, theme, _kb, done) => {
    const currentWarnValue =
      state.turnWarnThreshold > 0 ? String(state.turnWarnThreshold) : "off";
    const warnValues = TURN_WARN_VALUES.includes(currentWarnValue)
      ? [...TURN_WARN_VALUES]
      : [currentWarnValue, ...TURN_WARN_VALUES];
    const items: SettingItem[] = [
      {
        id: "__freehands_enabled__",
        label: "Freehand mode",
        currentValue: state.enabled ? "on" : "off",
        values: ["on", "off"],
      },
      {
        id: "__freehands_effort_control__",
        label: "Model effort control",
        currentValue: state.effortControl ? "on" : "off",
        values: ["on", "off"],
      },
      {
        id: "__freehands_turn_warn__",
        label: "Runaway turn warning",
        currentValue: currentWarnValue,
        values: warnValues,
      },
      ...extraTools.map((name) => ({
        id: name,
        label: `Allow ${name}`,
        currentValue: state.allowedTools.includes(name) ? "allowed" : "hidden",
        values: ["allowed", "hidden"],
      })),
    ];
    const container = new Container();
    container.addChild(
      new Text(theme.fg("accent", theme.bold("Freehand Settings")), 0, 0),
    );
    container.addChild(new Text("", 0, 0));
    const settingsList = new SettingsList(
      items,
      Math.min(items.length + 2, 15),
      getSettingsListTheme(),
      (id, newValue) => {
        if (id === "__freehands_enabled__") {
          actions.setEnabled(newValue === "on", ctx);
          return;
        }
        if (id === "__freehands_effort_control__") {
          state.effortControl = newValue === "on";
          actions.applyTools(ctx);
          actions.persistConfig();
          return;
        }
        if (id === "__freehands_turn_warn__") {
          state.turnWarnThreshold =
            newValue === "off"
              ? 0
              : normalizeTurnWarnThreshold(Number(newValue));
          actions.persistConfig();
          return;
        }
        const nextAllowed = new Set(state.allowedTools);
        if (newValue === "allowed") {
          nextAllowed.add(id);
        } else {
          nextAllowed.delete(id);
        }
        state.allowedTools = [...nextAllowed];
        actions.applyTools(ctx);
        actions.persistConfig();
      },
      () => {
        done(undefined);
      },
    );
    container.addChild(settingsList);
    return {
      capturesViewportInput: settingsList.capturesViewportInput,
      render(width: number) {
        return container.render(width);
      },
      invalidate() {
        container.invalidate();
      },
      handleInput(data: string) {
        settingsList.handleInput(data);
        tui.requestRender();
      },
    };
  });
}

export function registerFreehandsCommand(
  pi: ExtensionAPI,
  state: ExtensionState,
  actions: CommandActions,
): void {
  pi.registerCommand("freehands", {
    description:
      "Toggle Freehand mode or open settings (on|off|status|context|settings)",
    handler: async (args, ctx) => {
      const arg = args.trim().toLowerCase();
      if (arg === "context") {
        await handleContextCommand(pi, state, ctx);
        return;
      }
      if (arg === "settings" || arg === "tools") {
        await handleSettingsCommand(pi, state, actions, ctx);
        return;
      }
      if (arg === "status") {
        const extra = actions.getAllowedRegisteredTools();
        const details = [
          ...(state.effortControl ? ["effort control: on"] : []),
          ...(extra.length > 0 ? [`extra tools: ${extra.join(", ")}`] : []),
        ];
        const suffix = details.length > 0 ? ` (${details.join("; ")})` : "";
        const msg = `Freehand mode is ${state.enabled ? "on" : "off"}${suffix}.`;
        pi.sendMessage(
          { customType: "freehand", content: msg, display: true },
          { triggerTurn: false },
        );
        return;
      }
      if (arg !== "" && arg !== "on" && arg !== "off") {
        pi.sendMessage(
          {
            customType: "freehand",
            content: `Unknown subcommand "${arg}". Usage: /freehands [on|off|status|context|settings]`,
            display: true,
          },
          { triggerTurn: false },
        );
        return;
      }
      const next = arg === "on" ? true : arg === "off" ? false : !state.enabled;
      actions.setEnabled(next, ctx);
      const activeList = actions.getActiveFreehandTools(ctx).join(" + ");
      const msg = state.enabled
        ? `Freehand mode is on (${activeList}, minimal prompt, threshold compaction off).`
        : "Freehand mode is off (restored default tools and prompt).";
      pi.sendMessage(
        { customType: "freehand", content: msg, display: true },
        { triggerTurn: false },
      );
    },
  });
}
