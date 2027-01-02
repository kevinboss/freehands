import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatMeter, type MeterContext } from "../src/meter.js";

function makeFakeContext(options: {
  contextUsage?: { tokens: number | null; contextWindow: number };
  branch?: readonly unknown[];
}): MeterContext {
  return {
    getContextUsage: () =>
      options.contextUsage
        ? {
            tokens: options.contextUsage.tokens,
            contextWindow: options.contextUsage.contextWindow,
            percent:
              options.contextUsage.tokens != null
                ? (options.contextUsage.tokens /
                    options.contextUsage.contextWindow) *
                  100
                : null,
          }
        : undefined,
    sessionManager: {
      getBranch: () => options.branch ?? [],
    },
  };
}

describe("formatMeter", () => {
  it("shows cumulative tokens with cached reads alongside dollar cost when cost is positive", () => {
    const ctx = makeFakeContext({
      contextUsage: { tokens: 50_000, contextWindow: 200_000 },
      branch: [
        {
          type: "message",
          message: {
            usage: {
              input: 10_000,
              cacheRead: 20_000,
              cacheWrite: 0,
              output: 1_500,
              cost: { total: 0.12345 },
            },
          },
        },
      ],
    });
    const meter = formatMeter(ctx, Date.now(), 3, 0);
    assert.match(
      meter,
      /^\[meter: turn 3 \| context 25% \(50000\/200000\) \| used 30k in \(20k cached\) \/ 1\.5k out \| cost \$0\.1235 \| elapsed \d+s\]$/,
    );
  });

  it("omits cached label when cacheRead is zero while still showing tokens and cost", () => {
    const ctx = makeFakeContext({
      contextUsage: { tokens: 50_000, contextWindow: 200_000 },
      branch: [
        {
          type: "message",
          message: {
            usage: {
              input: 10_000,
              cacheRead: 0,
              cacheWrite: 0,
              output: 1_500,
              cost: { total: 0.05 },
            },
          },
        },
      ],
    });
    const meter = formatMeter(ctx, Date.now(), 2, 0);
    assert.match(
      meter,
      /^\[meter: turn 2 \| context 25% \(50000\/200000\) \| used 10k in \/ 1\.5k out \| cost \$0\.0500 \| elapsed \d+s\]$/,
    );
  });

  it("shows cumulative in/out tokens with cached count when cost is zero", () => {
    const ctx = makeFakeContext({
      contextUsage: { tokens: 100_000, contextWindow: 1_000_000 },
      branch: [
        {
          type: "message",
          message: {
            usage: {
              input: 500_000,
              cacheRead: 700_000,
              cacheWrite: 50_000,
              output: 1_450,
              cost: { total: 0 },
            },
          },
        },
        {
          type: "message",
          message: {
            usage: {
              input: 50_000,
              cacheRead: 0,
              cacheWrite: 0,
              output: 2_000,
              cost: { total: 0 },
            },
          },
        },
      ],
    });
    const meter = formatMeter(ctx, Date.now(), 4, 0);
    assert.match(
      meter,
      /^\[meter: turn 4 \| context 10% \(100000\/1000000\) \| used 1\.3M in \(700k cached\) \/ 3\.5k out \| elapsed \d+s\]$/,
    );
  });

  it("omits spend segments when both cost and tokens are zero and handles missing context usage", () => {
    const ctx = makeFakeContext({ branch: [] });
    const meter = formatMeter(ctx, Date.now(), 1, 0);
    assert.match(meter, /^\[meter: turn 1 \| context n\/a \| elapsed \d+s\]$/);
  });

  it("includes effort level immediately after turn number when provided", () => {
    const ctx = makeFakeContext({ branch: [] });
    const meter = formatMeter(ctx, Date.now(), 2, 0, "medium");
    assert.match(
      meter,
      /^\[meter: turn 2 \| effort medium \| context n\/a \| elapsed \d+s\]$/,
    );
  });

  it("appends runaway warning only when threshold is positive and reached", () => {
    const ctx = makeFakeContext({ branch: [] });
    assert.ok(!formatMeter(ctx, Date.now(), 19, 20).includes("WARNING:"));
    assert.ok(!formatMeter(ctx, Date.now(), 25, 0).includes("WARNING:"));
    assert.ok(
      formatMeter(ctx, Date.now(), 20, 20).includes(
        "WARNING: turn 20 reached. Pause and check in if stuck.",
      ),
    );
  });
});
