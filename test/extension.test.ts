import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
  type CreateAgentSessionOptions,
} from "@earendil-works/pi-coding-agent";
import { readConfig, writeConfig } from "../src/config.js";

const EXTENSION_ENTRY = resolve(import.meta.dirname, "..", "src", "index.ts");

const ONE_BY_ONE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

type TestModel = NonNullable<CreateAgentSessionOptions["model"]>;

function makeModel(
  id: string,
  input: ("text" | "image")[],
  options?: {
    reasoning?: boolean;
    thinkingLevelMap?: TestModel["thinkingLevelMap"];
  },
): TestModel {
  return {
    id,
    name: id,
    api: "openai-responses",
    provider: "openai",
    baseUrl: "https://api.openai.com/v1",
    reasoning: options?.reasoning ?? false,
    ...(options?.thinkingLevelMap
      ? { thinkingLevelMap: options.thinkingLevelMap }
      : {}),
    input,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128_000,
    maxTokens: 4_096,
  };
}

const TEXT_ONLY_MODEL = makeModel("text-only-test", ["text"]);
const VISION_MODEL = makeModel("vision-test", ["text", "image"]);
const REASONING_MODEL = makeModel("reasoning-test", ["text"], {
  reasoning: true,
  thinkingLevelMap: {
    off: null,
    minimal: null,
    low: "reasoning-test-low",
    medium: "reasoning-test-medium",
    high: "reasoning-test-high",
    xhigh: null,
    max: null,
  },
});
const SINGLE_TIER_MODEL = makeModel("single-tier-test", ["text"], {
  reasoning: true,
  thinkingLevelMap: {
    off: null,
    minimal: null,
    low: null,
    medium: "single-tier-test-medium",
    high: null,
    xhigh: null,
    max: null,
  },
});

async function withSession(
  fn: (ctx: {
    session: Awaited<ReturnType<typeof createAgentSession>>["session"];
    runner: NonNullable<
      Awaited<
        ReturnType<typeof createAgentSession>
      >["session"]["extensionRunner"]
    >;
    dir: string;
    agentDir: string;
  }) => Promise<void>,
  options?: { model?: TestModel },
): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), "freehands-session-"));
  const agentDir = join(dir, "agent");
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  try {
    const settingsManager = SettingsManager.inMemory();
    const loader = new DefaultResourceLoader({
      cwd: dir,
      agentDir,
      settingsManager,
      additionalExtensionPaths: [EXTENSION_ENTRY],
      noExtensions: true,
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
    });
    await loader.reload();
    const { session } = await createAgentSession({
      cwd: dir,
      agentDir,
      model: options?.model ?? TEXT_ONLY_MODEL,
      resourceLoader: loader,
      sessionManager: SessionManager.inMemory(),
      settingsManager,
    });
    try {
      const runner = session.extensionRunner;
      assert.ok(runner, "expected extensionRunner to be initialized");
      await fn({ session, runner, dir, agentDir });
    } finally {
      session.dispose();
    }
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(process.env, "PI_CODING_AGENT_DIR");
    } else {
      process.env.PI_CODING_AGENT_DIR = previous;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("freehands extension (Pi runner integration)", () => {
  it("registers /freehands, context_edit, and inactive view_image, toggles tools, and rejects unknown subcommands", async () => {
    await withSession(async ({ session, runner }) => {
      const command = runner.getCommand("freehands");
      assert.ok(command, "expected /freehands command");
      assert.ok(
        runner.getToolDefinition("context_edit"),
        "expected context_edit tool",
      );
      assert.ok(
        runner.getToolDefinition("view_image"),
        "expected view_image tool",
      );
      assert.ok(
        runner.getToolDefinition("set_effort"),
        "expected set_effort tool",
      );

      const initialTools = session.getActiveToolNames();
      assert.ok(
        initialTools.includes("read"),
        "expected default Pi tools initially",
      );
      assert.ok(
        !initialTools.includes("view_image"),
        "expected view_image to stay inactive when Freehand mode is off",
      );
      assert.ok(
        !initialTools.includes("set_effort"),
        "expected set_effort to stay inactive when Freehand mode is off",
      );

      const cmdCtx = runner.createCommandContext();

      await command.handler("bogus", cmdCtx);
      assert.equal(readConfig().enabled, false);
      assert.deepEqual(session.getActiveToolNames(), initialTools);

      await command.handler("on", cmdCtx);
      assert.equal(readConfig().enabled, true);
      assert.deepEqual(session.getActiveToolNames().sort(), [
        "bash",
        "context_edit",
      ]);

      await command.handler("off", cmdCtx);
      assert.equal(readConfig().enabled, false);
      assert.deepEqual(
        session.getActiveToolNames().sort(),
        initialTools
          .filter((name) => name !== "context_edit" && name !== "view_image")
          .sort(),
      );
    });
  });

  it("auto-activates view_image on vision models and updates on model_select", async () => {
    await withSession(
      async ({ session, runner, dir }) => {
        const command = runner.getCommand("freehands");
        assert.ok(command);
        const cmdCtx = runner.createCommandContext();

        await command.handler("on", cmdCtx);
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
          "view_image",
        ]);

        const visionStart = await runner.emitBeforeAgentStart(
          { messageType: "user", prompt: "inspect screenshot" },
          { cwd: dir, customPrompt: "default" },
        );
        assert.ok(
          visionStart.systemPromptOptions.forceSystemPrompt?.includes(
            "- `view_image`: inspect a local image file.",
          ),
        );

        await runner.emit({
          type: "model_select",
          model: TEXT_ONLY_MODEL,
          previousModel: VISION_MODEL,
          source: "set",
        });
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
        ]);

        await runner.emit({
          type: "model_select",
          model: VISION_MODEL,
          previousModel: TEXT_ONLY_MODEL,
          source: "set",
        });
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
          "view_image",
        ]);

        const pngPath = join(dir, "pixel.png");
        const txtPath = join(dir, "note.txt");
        writeFileSync(pngPath, Buffer.from(ONE_BY_ONE_PNG_BASE64, "base64"));
        writeFileSync(txtPath, "plain text", "utf8");

        const tool = runner.getToolDefinition("view_image");
        assert.ok(tool);
        const { signal } = new AbortController();
        const toolCtx = runner.createToolContext("img1", signal);

        const okRes = await tool.execute(
          "img1",
          { path: "pixel.png" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(okRes.isError, undefined);
        assert.ok(okRes.content.some((block) => block.type === "image"));

        const txtRes = await tool.execute(
          "img2",
          { path: "note.txt" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(txtRes.isError, true);

        const missingRes = await tool.execute(
          "img3",
          { path: "missing.png" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(missingRes.isError, true);
      },
      { model: VISION_MODEL },
    );
  });

  it("rejects view_image calls when the active model does not support image input", async () => {
    await withSession(
      async ({ runner, dir }) => {
        writeFileSync(
          join(dir, "pixel.png"),
          Buffer.from(ONE_BY_ONE_PNG_BASE64, "base64"),
        );
        const tool = runner.getToolDefinition("view_image");
        assert.ok(tool);
        const { signal } = new AbortController();
        const toolCtx = runner.createToolContext("img-deny", signal);
        const res = await tool.execute(
          "img-deny",
          { path: "pixel.png" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(res.isError, true);
      },
      { model: TEXT_ONLY_MODEL },
    );
  });

  it("restores persisted allowedTools, cancels threshold compaction, and appends meter to tool results", async () => {
    await withSession(async ({ session, runner }) => {
      writeConfig({
        enabled: true,
        allowedTools: ["read", "nonexistent_tool"],
        turnWarnThreshold: 2,
        effortControl: false,
      });

      await runner.emit({ type: "session_start", reason: "startup" });
      assert.deepEqual(session.getActiveToolNames().sort(), [
        "bash",
        "context_edit",
        "read",
      ]);

      const startResult = await runner.emitBeforeAgentStart(
        { messageType: "user", prompt: "hello" },
        { cwd: session.sessionManager.getCwd(), customPrompt: "default" },
      );
      const forcedPrompt =
        startResult.systemPromptOptions.forceSystemPrompt ?? "";
      assert.ok(forcedPrompt.includes("Additional allowed tools: read."));
      assert.ok(
        forcedPrompt.includes(
          "A warning appears in the meter starting at turn 2.",
        ),
      );

      const thresholdCompact = await runner.emit({
        type: "session_before_compact",
        reason: "threshold",
        willRetry: false,
        preparation: {
          messagesToSummarize: [],
          turnPrefixMessages: [],
          isSplitTurn: false,
          tokensBefore: 0,
          firstKeptEntryId: "",
          fileOps: { read: new Set(), written: new Set(), edited: new Set() },
          settings: { enabled: true, reserveTokens: 0, keepRecentTokens: 0 },
        },
        branchEntries: [],
        signal: new AbortController().signal,
      });
      assert.deepEqual(thresholdCompact, { cancel: true });

      const notifications: {
        message: string;
        type: "info" | "warning" | "error" | undefined;
      }[] = [];
      const baseUi = runner.getUIContext();
      runner.setUIContext({
        ...baseUi,
        notify: (message, type) => {
          notifications.push({ message, type });
        },
      });

      const compactPreparation = {
        messagesToSummarize: [],
        turnPrefixMessages: [],
        isSplitTurn: false,
        tokensBefore: 0,
        firstKeptEntryId: "",
        fileOps: {
          read: new Set<string>(),
          written: new Set<string>(),
          edited: new Set<string>(),
        },
        settings: { enabled: true, reserveTokens: 0, keepRecentTokens: 0 },
      };

      const manualCompact = await runner.emit({
        type: "session_before_compact",
        reason: "manual",
        willRetry: false,
        preparation: compactPreparation,
        branchEntries: [],
        signal: new AbortController().signal,
      });
      assert.equal(manualCompact, undefined);
      assert.equal(notifications.length, 1);
      const [first] = notifications;
      assert.ok(first);
      assert.equal(first.type, "warning");
      assert.ok(first.message.includes("context_edit"));
      assert.ok(first.message.includes("/compact"));

      const overflowCompact = await runner.emit({
        type: "session_before_compact",
        reason: "overflow",
        willRetry: true,
        preparation: compactPreparation,
        branchEntries: [],
        signal: new AbortController().signal,
      });
      assert.equal(overflowCompact, undefined);
      assert.equal(notifications.length, 1);

      runner.setUIContext(undefined);
      const headlessManualCompact = await runner.emit({
        type: "session_before_compact",
        reason: "manual",
        willRetry: false,
        preparation: compactPreparation,
        branchEntries: [],
        signal: new AbortController().signal,
      });
      assert.equal(headlessManualCompact, undefined);
      assert.equal(notifications.length, 1);

      runner.setUIContext({
        ...baseUi,
        notify: (message, type) => {
          notifications.push({ message, type });
        },
      });
      const command = runner.getCommand("freehands");
      assert.ok(command);
      await command.handler("off", runner.createCommandContext());
      const disabledManualCompact = await runner.emit({
        type: "session_before_compact",
        reason: "manual",
        willRetry: false,
        preparation: compactPreparation,
        branchEntries: [],
        signal: new AbortController().signal,
      });
      assert.equal(disabledManualCompact, undefined);
      assert.equal(notifications.length, 1);
      await command.handler("on", runner.createCommandContext());

      await runner.emit({
        type: "turn_start",
        turnIndex: 1,
        timestamp: Date.now(),
      });
      const toolResult = await runner.emitToolResult({
        type: "tool_result",
        toolCallId: "tc1",
        toolName: "bash",
        input: { command: "echo hi" },
        content: [{ type: "text", text: "hi" }],
        isError: false,
        details: {},
      });
      const appended =
        toolResult?.content
          ?.map((c) => (c.type === "text" ? c.text : ""))
          .join("\n") ?? "";
      assert.ok(appended.includes("[meter: turn 2 |"));
      assert.ok(
        appended.includes(
          "WARNING: turn 2 reached. Pause and check in if stuck.",
        ),
      );
    });
  });

  it("validates targets, supports batch replace, and flushes context_edit entries on turn_end", async () => {
    await withSession(async ({ session, runner }) => {
      const id1 = session.sessionManager.appendMessage({
        role: "user",
        content: "hello world",
        timestamp: Date.now(),
      });
      const id2 = session.sessionManager.appendMessage({
        role: "user",
        content: "second message",
        timestamp: Date.now(),
      });
      const customId = session.sessionManager.appendCustomMessageEntry(
        "note",
        "custom body",
        true,
      );
      const nonEditableId = session.sessionManager.appendCustomEntry("meta", {
        k: "v",
      });

      const tool = runner.getToolDefinition("context_edit");
      assert.ok(tool, "expected context_edit tool");
      const { signal } = new AbortController();
      const toolCtx = runner.createToolContext("c1", signal);
      const emptyPreview = () => ({
        contextEntries: [],
        contextMessages: [],
        llmMessages: [],
        pendingMessages: [],
        canContinue: false,
      });

      const listRes = await tool.execute(
        "c1",
        { action: "list" },
        signal,
        undefined,
        toolCtx,
      );
      const listText = listRes.content
        .map((c) => (c.type === "text" ? c.text : ""))
        .join("\n");
      assert.ok(listText.includes(id1));
      assert.ok(listText.includes(id2));
      assert.ok(listText.includes(customId));
      assert.ok(!listText.includes(nonEditableId));

      const readRes = await tool.execute(
        "c2",
        { action: "read", targetId: customId },
        signal,
        undefined,
        toolCtx,
      );
      const readText = readRes.content
        .map((c) => (c.type === "text" ? c.text : ""))
        .join("\n");
      assert.ok(readText.includes("custom body"));

      const badRead = await tool.execute(
        "c2b",
        { action: "read", targetId: nonEditableId },
        signal,
        undefined,
        toolCtx,
      );
      assert.equal(badRead.isError, true);

      const badDrop = await tool.execute(
        "c2c",
        { action: "drop", targetIds: [id1, "does-not-exist", nonEditableId] },
        signal,
        undefined,
        toolCtx,
      );
      assert.equal(badDrop.isError, true);

      const badReplace = await tool.execute(
        "c2d",
        {
          action: "replace",
          replacements: [
            { targetId: id2, replacement: "short" },
            { targetId: nonEditableId, replacement: "bad" },
          ],
        },
        signal,
        undefined,
        toolCtx,
      );
      assert.equal(badReplace.isError, true);

      await tool.execute(
        "c3",
        { action: "drop", targetIds: [id1] },
        signal,
        undefined,
        toolCtx,
      );
      const batchReplaceRes = await tool.execute(
        "c4",
        {
          action: "replace",
          replacements: [
            { targetId: id2, replacement: "short summary" },
            { targetId: customId, replacement: "trimmed custom" },
          ],
        },
        signal,
        undefined,
        toolCtx,
      );
      assert.equal(batchReplaceRes.isError, undefined);

      const turnEnd = await runner.emitBoundary(
        {
          type: "turn_end",
          turnIndex: 0,
          message: {
            role: "assistant",
            content: [{ type: "text", text: "done" }],
            api: "openai-responses",
            provider: "openai",
            model: "gpt-test",
            usage: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens: 0,
              cost: {
                input: 0,
                output: 0,
                cacheRead: 0,
                cacheWrite: 0,
                total: 0,
              },
            },
            stopReason: "stop",
            timestamp: Date.now(),
          },
          toolResults: [],
          outcome: "completed",
          messageEntryId: id2,
          toolResultEntryIds: [],
        },
        emptyPreview,
      );

      assert.deepEqual(turnEnd.entries, [
        { type: "context_edit", targetId: id1, replacement: null },
        {
          type: "context_edit",
          targetId: id2,
          replacement: { content: "short summary" },
        },
        {
          type: "context_edit",
          targetId: customId,
          replacement: { content: "trimmed custom" },
        },
      ]);

      const secondTurnEnd = await runner.emitBoundary(
        {
          type: "turn_end",
          turnIndex: 1,
          message: {
            role: "assistant",
            content: [{ type: "text", text: "done" }],
            api: "openai-responses",
            provider: "openai",
            model: "gpt-test",
            usage: {
              input: 0,
              output: 0,
              cacheRead: 0,
              cacheWrite: 0,
              totalTokens: 0,
              cost: {
                input: 0,
                output: 0,
                cacheRead: 0,
                cacheWrite: 0,
                total: 0,
              },
            },
            stopReason: "stop",
            timestamp: Date.now(),
          },
          toolResults: [],
          outcome: "completed",
          messageEntryId: id2,
          toolResultEntryIds: [],
        },
        emptyPreview,
      );
      assert.deepEqual(secondTurnEnd.entries, []);
    });
  });

  it("keeps set_effort inactive by default on reasoning models and rejects calls while disabled", async () => {
    await withSession(
      async ({ session, runner, dir }) => {
        const command = runner.getCommand("freehands");
        assert.ok(command);
        await command.handler("on", runner.createCommandContext());
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
        ]);

        const start = await runner.emitBeforeAgentStart(
          { messageType: "user", prompt: "hello" },
          { cwd: dir, customPrompt: "default" },
        );
        const forced = start.systemPromptOptions.forceSystemPrompt ?? "";
        assert.ok(!forced.includes("set_effort"));

        const toolResult = await runner.emitToolResult({
          type: "tool_result",
          toolCallId: "tc-no-effort",
          toolName: "bash",
          input: { command: "echo hi" },
          content: [{ type: "text", text: "hi" }],
          isError: false,
          details: {},
        });
        const appended =
          toolResult?.content
            ?.map((c) => (c.type === "text" ? c.text : ""))
            .join("\n") ?? "";
        assert.ok(!appended.includes("effort "));

        const tool = runner.getToolDefinition("set_effort");
        assert.ok(tool);
        const { signal } = new AbortController();
        const toolCtx = runner.createToolContext("eff-disabled", signal);
        const res = await tool.execute(
          "eff-disabled",
          { level: "low" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(res.isError, true);
      },
      { model: REASONING_MODEL },
    );
  });

  it("activates set_effort when opted in on multi-tier reasoning models, updates level, prompt, and meter, and tracks model_select", async () => {
    await withSession(
      async ({ session, runner, dir }) => {
        writeConfig({
          enabled: true,
          allowedTools: [],
          turnWarnThreshold: 0,
          effortControl: true,
        });
        session.setThinkingLevel("high");
        await runner.emit({ type: "session_start", reason: "startup" });

        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
          "set_effort",
        ]);

        const start = await runner.emitBeforeAgentStart(
          { messageType: "user", prompt: "hello" },
          { cwd: dir, customPrompt: "default" },
        );
        const forced = start.systemPromptOptions.forceSystemPrompt ?? "";
        assert.ok(
          forced.includes(
            "- `set_effort`: set your reasoning effort level for subsequent turns (available: low, medium, high; current level is shown in the resource meter). Use `set_effort` to drop effort on routine work and raise it for hard reasoning. Switching effort can cause a one-turn cache miss proportional to current context size. Switching effort in the same turn as `context_edit` causes only one miss.",
          ),
        );
        assert.ok(forced.includes("current reasoning effort"));

        const tool = runner.getToolDefinition("set_effort");
        assert.ok(tool);
        const { signal } = new AbortController();
        const toolCtx = runner.createToolContext("eff-1", signal);

        const switchRes = await tool.execute(
          "eff-1",
          { level: "low" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(switchRes.isError, undefined);
        assert.equal(session.thinkingLevel, "low");
        const switchText = switchRes.content
          .map((c) => (c.type === "text" ? c.text : ""))
          .join("\n");
        assert.ok(switchText.includes("set to low (was high)"));

        const sameRes = await tool.execute(
          "eff-2",
          { level: "  LOW " },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(sameRes.isError, undefined);
        const sameText = sameRes.content
          .map((c) => (c.type === "text" ? c.text : ""))
          .join("\n");
        assert.ok(sameText.includes("unchanged (low)"));

        const badLevelRes = await tool.execute(
          "eff-3",
          { level: "xhigh" },
          signal,
          undefined,
          toolCtx,
        );
        assert.equal(badLevelRes.isError, true);
        const badText = badLevelRes.content
          .map((c) => (c.type === "text" ? c.text : ""))
          .join("\n");
        assert.ok(badText.includes("low, medium, high"));

        const toolResult = await runner.emitToolResult({
          type: "tool_result",
          toolCallId: "tc-effort",
          toolName: "bash",
          input: { command: "echo hi" },
          content: [{ type: "text", text: "hi" }],
          isError: false,
          details: {},
        });
        const appended =
          toolResult?.content
            ?.map((c) => (c.type === "text" ? c.text : ""))
            .join("\n") ?? "";
        assert.ok(appended.includes("| effort low |"));

        await runner.emit({
          type: "model_select",
          model: TEXT_ONLY_MODEL,
          previousModel: REASONING_MODEL,
          source: "set",
        });
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
        ]);

        await runner.emit({
          type: "model_select",
          model: SINGLE_TIER_MODEL,
          previousModel: TEXT_ONLY_MODEL,
          source: "set",
        });
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
        ]);

        await runner.emit({
          type: "model_select",
          model: REASONING_MODEL,
          previousModel: SINGLE_TIER_MODEL,
          source: "set",
        });
        assert.deepEqual(session.getActiveToolNames().sort(), [
          "bash",
          "context_edit",
          "set_effort",
        ]);
      },
      { model: REASONING_MODEL },
    );
  });
});
