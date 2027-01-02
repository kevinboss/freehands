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
        effortControl: false,
      });

      writeFileSync(join(dir, "freehands.json"), "{not-valid-json", "utf8");
      assert.deepEqual(readConfig(), {
        enabled: false,
        allowedTools: [],
        turnWarnThreshold: DEFAULT_TURN_WARN_THRESHOLD,
        effortControl: false,
      });
    });
  });

  it("persists config and normalizes allowedTools, turnWarnThreshold, and effortControl", () => {
    withTempAgentDir((dir) => {
      writeConfig({
        enabled: true,
        allowedTools: ["web_search", "bg_run"],
        turnWarnThreshold: 25,
        effortControl: true,
      });
      assert.deepEqual(readConfig(), {
        enabled: true,
        allowedTools: ["web_search", "bg_run"],
        turnWarnThreshold: 25,
        effortControl: true,
      });

      writeFileSync(
        join(dir, "freehands.json"),
        JSON.stringify({
          enabled: true,
          allowedTools: [
            "bash",
            "context_edit",
            "view_image",
            "set_effort",
            "",
            "web_search",
            "web_search",
            42,
          ],
          turnWarnThreshold: 12.9,
          effortControl: "yes",
        }),
        "utf8",
      );
      assert.deepEqual(readConfig(), {
        enabled: true,
        allowedTools: ["web_search"],
        turnWarnThreshold: 12,
        effortControl: false,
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

  it("builds a descriptive-only system prompt with conditional view_image, set_effort, extra tools, and turn warning", () => {
    const base = buildSystemPrompt({
      extraTools: [],
      includeViewImage: false,
      effortLevels: [],
      turnWarnThreshold: 0,
    });
    assert.ok(!base.includes("view_image"));
    assert.ok(!base.includes("set_effort"));
    assert.ok(!base.includes("current reasoning effort"));
    assert.ok(!base.includes("Additional allowed tools:"));
    assert.ok(!base.includes("warning"));
    assert.ok(!base.includes("Use it to pace your work"));
    assert.ok(!base.includes("Keep responses concise"));
    assert.ok(
      base.includes(
        "Your goal is to complete the task as efficiently and accurately as possible.",
      ),
    );
    assert.ok(
      base.includes(
        "You decide how to approach the task and manage your context.",
      ),
    );
    assert.ok(
      base.includes(
        "Use it to drop or replace stale or bulky output so you stay focused and reduce overhead.",
      ),
    );

    const singleTier = buildSystemPrompt({
      extraTools: [],
      includeViewImage: false,
      effortLevels: ["medium"],
      turnWarnThreshold: 0,
    });
    assert.ok(!singleTier.includes("set_effort"));

    const full = buildSystemPrompt({
      extraTools: ["bg_run", "web_search"],
      includeViewImage: true,
      effortLevels: ["low", "medium", "high"],
      turnWarnThreshold: 15,
    });
    assert.ok(
      full.includes(
        "You decide how to approach the task, manage your context, and set your reasoning effort.",
      ),
    );
    assert.ok(full.includes("- `view_image`: inspect a local image file."));
    assert.ok(
      full.includes(
        "- `set_effort`: set your reasoning effort level for subsequent turns (available: low, medium, high; current level is shown in the resource meter). Use `set_effort` to drop effort on routine work and raise it for hard reasoning. Switching effort can cause a one-turn cache miss proportional to current context size. Switching effort in the same turn as `context_edit` causes only one miss.",
      ),
    );
    assert.ok(full.includes("current reasoning effort"));
    assert.ok(full.includes("Additional allowed tools: bg_run, web_search."));
    assert.ok(
      full.endsWith("A warning appears in the meter starting at turn 15."),
    );
  });
});
