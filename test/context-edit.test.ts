import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { listBranchMessages } from "../src/context-edit.js";

describe("listBranchMessages", () => {
  it("extracts editable entries (including custom_message), skips non-editable entries, and overlays statuses", () => {
    const branch = [
      {
        type: "message",
        id: "sys1",
        message: {
          role: "system",
          content: "system prompt",
        },
      },
      {
        type: "message",
        id: "m1",
        message: {
          role: "user",
          content: "  first   message\nwith   whitespace  ",
        },
      },
      {
        type: "message",
        id: "m2",
        message: {
          role: "assistant",
          content: [
            { type: "text", text: "part one" },
            { type: "text", text: "part two" },
          ],
        },
      },
      {
        type: "message",
        id: "m3",
        message: { role: "toolResult", content: "long output" },
      },
      {
        type: "message",
        id: "bash1",
        message: { role: "bashExecution", command: "ls" },
      },
      {
        type: "custom_message",
        id: "c1",
        customType: "freehand",
        content: "custom note",
        display: true,
      },
      {
        type: "compaction",
        id: "cmp1",
        summary: "earlier summary",
      },
      {
        type: "context_edit",
        targetId: "m1",
        replacement: null,
      },
    ];

    const messages = listBranchMessages(branch, [
      {
        type: "context_edit",
        targetId: "m2",
        replacement: { content: "summary" },
      },
    ]);

    assert.deepEqual(messages, [
      {
        id: "m1",
        role: "user",
        chars: 37,
        preview: "first message with whitespace",
        status: "dropped",
      },
      {
        id: "m2",
        role: "assistant",
        chars: 17,
        preview: "part one part two",
        status: "replaced",
      },
      {
        id: "m3",
        role: "toolResult",
        chars: 11,
        preview: "long output",
        status: undefined,
      },
      {
        id: "c1",
        role: "custom",
        chars: 11,
        preview: "custom note",
        status: undefined,
      },
    ]);
  });
});
