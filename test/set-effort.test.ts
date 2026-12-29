import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  getAvailableEffortLevels,
  modelSupportsEffortControl,
} from "../src/set-effort.js";

describe("set-effort helpers", () => {
  it("returns no levels when model is missing or does not support reasoning", () => {
    assert.deepEqual(getAvailableEffortLevels(undefined), []);
    assert.deepEqual(getAvailableEffortLevels({ reasoning: false }), []);
    assert.equal(modelSupportsEffortControl(undefined), false);
    assert.equal(modelSupportsEffortControl({ reasoning: false }), false);
  });

  it("returns standard Pi levels for a reasoning model without thinkingLevelMap", () => {
    const levels = getAvailableEffortLevels({ reasoning: true });
    assert.deepEqual(levels, ["off", "minimal", "low", "medium", "high"]);
    assert.equal(modelSupportsEffortControl({ reasoning: true }), true);
  });

  it("respects null exclusions and xhigh/max entries in thinkingLevelMap", () => {
    const threeTier = {
      reasoning: true,
      thinkingLevelMap: {
        off: null,
        minimal: null,
        low: "model-low",
        medium: "model-medium",
        high: "model-high",
        xhigh: null,
        max: null,
      },
    };
    assert.deepEqual(getAvailableEffortLevels(threeTier), [
      "low",
      "medium",
      "high",
    ]);
    assert.equal(modelSupportsEffortControl(threeTier), true);

    const fourTier = {
      reasoning: true,
      thinkingLevelMap: {
        off: null,
        minimal: null,
        low: "model-low",
        medium: "model-medium",
        high: "model-high",
        xhigh: "model-xhigh",
        max: null,
      },
    };
    assert.deepEqual(getAvailableEffortLevels(fourTier), [
      "low",
      "medium",
      "high",
      "xhigh",
    ]);
    assert.equal(modelSupportsEffortControl(fourTier), true);

    const singleTier = {
      reasoning: true,
      thinkingLevelMap: {
        off: null,
        minimal: null,
        low: null,
        medium: "model-medium",
        high: null,
        xhigh: null,
        max: null,
      },
    };
    assert.deepEqual(getAvailableEffortLevels(singleTier), ["medium"]);
    assert.equal(modelSupportsEffortControl(singleTier), false);
  });
});
