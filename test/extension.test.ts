import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { readConfig, writeConfig } from "../src/config.js";

const EXTENSION_ENTRY = resolve(import.meta.dirname, "..", "src", "index.ts");

async function withSession(
  fn: (ctx: {
    session: Awaited<ReturnType<typeof createAgentSession>>["session"];
    runner: NonNullable<
      Awaited<
        ReturnType<typeof createAgentSession>
      >["session"]["extensionRunner"]
    >;
    agentDir: string;
  }) => Promise<void>,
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
      resourceLoader: loader,
      sessionManager: SessionManager.inMemory(),
      settingsManager,
    });
    try {
      const runner = session.extensionRunner;
      assert.ok(runner, "expected extensionRunner to be initialized");
      await fn({ session, runner, agentDir });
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
  it("registers /freehands and context_edit, toggles tools, and rejects unknown subcommands", async () => {
    await withSession(async ({ session, runner }) => {
      const command = runner.getCommand("freehands");
      assert.ok(command, "expected /freehands command");
      assert.ok(
        runner.getToolDefinition("context_edit"),
        "expected context_edit tool",
      );

      const initialTools = session.getActiveToolNames();
      assert.ok(
        initialTools.includes("read"),
        "expected default Pi tools initially",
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
        initialTools.filter((name) => name !== "context_edit").sort(),
      );
    });
  });

  it("restores persisted allowedTools, cancels threshold compaction, and appends meter to tool results", async () => {
    await withSession(async ({ session, runner }) => {
      writeConfig({
        enabled: true,
        allowedTools: ["read", "nonexistent_tool"],
        turnWarnThreshold: 2,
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
      assert.ok(
        startResult.systemPromptOptions.forceSystemPrompt?.includes(
          "Additional allowed tools: read.",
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
  it("queues context_edit drop/replace edits and flushes them on turn_end", async () => {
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

      const readRes = await tool.execute(
        "c2",
        { action: "read", targetId: id1 },
        signal,
        undefined,
        toolCtx,
      );
      const readText = readRes.content
        .map((c) => (c.type === "text" ? c.text : ""))
        .join("\n");
      assert.ok(readText.includes("hello world"));

      await tool.execute(
        "c3",
        { action: "drop", targetIds: [id1] },
        signal,
        undefined,
        toolCtx,
      );
      await tool.execute(
        "c4",
        { action: "replace", targetId: id2, replacement: "short summary" },
        signal,
        undefined,
        toolCtx,
      );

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
});
