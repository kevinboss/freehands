import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  buildSystemPrompt,
  DEFAULT_TURN_WARN_THRESHOLD,
  normalizeTurnWarnThreshold,
  readConfig,
  writeConfig,
} from "../src/config.js";

function withTempAgentDir(fn: (agentDir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "freehands-config-"));
  const previous = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = dir;
  try {
    fn(dir);
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(process.env, "PI_CODING_AGENT_DIR");
    } else {
      process.env.PI_CODING_AGENT_DIR = previous;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("config", () => {
  it("returns defaults when freehands.json is missing or invalid", () => {
    withTempAgentDir((dir) => {
      assert.deepEqual(readConfig(), {
        enabled: false,
        allowedTools: [],
        turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
      });

      writeFileSync(join(dir, "freehands.json"), "{not-valid-json", "utf8");
      assert.deepEqual(readConfig(), {
        enabled: false,
        allowedTools: [],
        turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
      });
    });
  });

  it("persists config and normalizes allowedTools and turnWarnThreshold", () => {
    withTempAgentDir((dir) => {
      writeConfig({
        enabled: true,
        allowedTools: ["web_search", "bg_run"],
        turnWarnThreshold: 25,
      });
      assert.deepEqual(readConfig(), {
        enabled: true,
        allowedTools: ["web_search", "bg_run"],
        turnWarnThreshold: 25,
      });

      writeFileSync(
        join(dir, "freehands.json"),
        JSON.stringify({
          enabled: true,
          allowedTools: [
            "bash",
            "context_edit",
            "",
            "web_search",
            "web_search",
            42,
          ],
          turnWarnThreshold: 12.9,
        }),
        "utf8",
      );
      assert.deepEqual(readConfig(), {
        enabled: true,
        allowedTools: ["web_search"],
        turnWarnThreshold: 12,
      });
    });
  });

  it("normalizes invalid turnWarnThreshold values to default", () => {
    assert.equal(normalizeTurnWarnThreshold(0), 0);
    assert.equal(normalizeTurnWarnThreshold(15), 15);
    assert.equal(normalizeTurnWarnThreshold(15.8), 15);
    assert.equal(normalizeTurnWarnThreshold(-5), DEFAULT_TURN_WARN_THRESHOLD);
    assert.equal(
      normalizeTurnWarnThreshold(Number.NaN),
      DEFAULT_TURN_WARN_THRESHOLD,
    );
    assert.equal(normalizeTurnWarnThreshold("20"), DEFAULT_TURN_WARN_THRESHOLD);
  });

  it("appends additional allowed tools to the system prompt only when non-empty", () => {
    const base = buildSystemPrompt([]);
    assert.ok(!base.includes("Additional allowed tools:"));

    const extended = buildSystemPrompt(["bg_run", "web_search"]);
    assert.ok(
      extended.endsWith("\nAdditional allowed tools: bg_run, web_search."),
    );
  });
});
