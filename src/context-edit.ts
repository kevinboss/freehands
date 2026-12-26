import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  isRecord,
  type BranchMessageSummary,
  type ExtensionState,
  type PendingContextEdit,
} from "./types.js";

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (isRecord(block) && typeof block.text === "string") {
        parts.push(block.text);
      }
    }
    return parts.join("\n");
  }
  return "";
}

function extractPreview(content: unknown): { chars: number; preview: string } {
  const text = extractText(content);
  const flat = text.replace(/\s+/g, " ").trim();
  return { chars: text.length, preview: flat.slice(0, 100) };
}

function getEditedEntryStates(
  branch: readonly unknown[],
  pendingEdits: readonly PendingContextEdit[],
): Map<string, "dropped" | "replaced"> {
  const states = new Map<string, "dropped" | "replaced">();
  for (const entry of branch) {
    if (
      isRecord(entry) &&
      entry.type === "context_edit" &&
      typeof entry.targetId === "string"
    ) {
      states.set(
        entry.targetId,
        entry.replacement === null ? "dropped" : "replaced",
      );
    }
  }
  for (const edit of pendingEdits) {
    states.set(
      edit.targetId,
      edit.replacement === null ? "dropped" : "replaced",
    );
  }
  return states;
}

export function listBranchMessages(
  branch: readonly unknown[],
  pendingEdits: readonly PendingContextEdit[],
): BranchMessageSummary[] {
  const editStates = getEditedEntryStates(branch, pendingEdits);
  const result: BranchMessageSummary[] = [];
  for (const entry of branch) {
    if (
      !isRecord(entry) ||
      entry.type !== "message" ||
      typeof entry.id !== "string"
    )
      continue;
    const role =
      isRecord(entry.message) && typeof entry.message.role === "string"
        ? entry.message.role
        : "unknown";
    const content = isRecord(entry.message) ? entry.message.content : undefined;
    const { chars, preview } = extractPreview(content);
    result.push({
      id: entry.id,
      role,
      chars,
      preview,
      status: editStates.get(entry.id),
    });
  }
  return result;
}

export function registerContextEditTool(
  pi: ExtensionAPI,
  state: ExtensionState,
): void {
  pi.registerTool({
    name: "context_edit",
    label: "Context Edit",
    description:
      "List, read, drop, or replace earlier conversation messages in your own working context.",
    parameters: Type.Object({
      action: Type.Union([
        Type.Literal("list"),
        Type.Literal("read"),
        Type.Literal("drop"),
        Type.Literal("replace"),
      ]),
      targetId: Type.Optional(
        Type.String({
          description: "Entry ID from `list` to read, drop, or replace.",
        }),
      ),
      targetIds: Type.Optional(
        Type.Array(Type.String(), {
          description: "Multiple entry IDs from `list` to drop in one call.",
        }),
      ),
      replacement: Type.Optional(
        Type.String({
          description: "Replacement text when action is `replace`.",
        }),
      ),
      limit: Type.Optional(
        Type.Number({
          description: "Max recent messages to show for `list` (default 20).",
        }),
      ),
    }),
    execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const branch: readonly unknown[] = ctx.sessionManager.getBranch();

      if (params.action === "list") {
        const limit = Math.max(1, Math.min(100, params.limit ?? 20));
        const messages = listBranchMessages(branch, state.pendingEdits);
        const recent = messages.slice(-limit);
        const lines = recent.map((m) => {
          const tag = m.status ? ` [${m.status}]` : "";
          return `${m.id}  [${m.role}, ${m.chars} chars]${tag}  ${m.preview}`;
        });
        return Promise.resolve({
          content: [
            {
              type: "text",
              text:
                lines.length > 0 ? lines.join("\n") : "No messages in branch.",
            },
          ],
          details: { count: lines.length },
        });
      }

      if (params.action === "read") {
        if (!params.targetId) {
          return Promise.resolve({
            content: [{ type: "text", text: "targetId is required for read." }],
            isError: true,
            details: {},
          });
        }
        const entry = branch.find(
          (item): item is Record<string, unknown> =>
            isRecord(item) &&
            item.type === "message" &&
            item.id === params.targetId,
        );
        if (!entry) {
          return Promise.resolve({
            content: [
              {
                type: "text",
                text: `Entry ${params.targetId} not found in branch.`,
              },
            ],
            isError: true,
            details: {},
          });
        }
        const role =
          isRecord(entry.message) && typeof entry.message.role === "string"
            ? entry.message.role
            : "unknown";
        const text = extractText(
          isRecord(entry.message) ? entry.message.content : undefined,
        );
        return Promise.resolve({
          content: [
            {
              type: "text",
              text: `${params.targetId} [${role}, ${text.length} chars]\n\n${text}`,
            },
          ],
          details: { targetId: params.targetId, chars: text.length },
        });
      }

      if (params.action === "drop") {
        const rawIds = [
          ...(params.targetId ? [params.targetId] : []),
          ...(Array.isArray(params.targetIds) ? params.targetIds : []),
        ];
        const ids = [...new Set(rawIds)];
        if (ids.length === 0) {
          return Promise.resolve({
            content: [
              {
                type: "text",
                text: "targetId or targetIds is required for drop.",
              },
            ],
            isError: true,
            details: {},
          });
        }
        for (const id of ids) {
          state.pendingEdits.push({
            type: "context_edit",
            targetId: id,
            replacement: null,
          });
        }
        return Promise.resolve({
          content: [
            {
              type: "text",
              text: `Queued drop for ${ids.length} ${ids.length === 1 ? "entry" : "entries"}: ${ids.join(", ")}.`,
            },
          ],
          details: { targetIds: ids, action: "drop" },
        });
      }

      if (!params.targetId) {
        return Promise.resolve({
          content: [
            { type: "text", text: "targetId is required for replace." },
          ],
          isError: true,
          details: {},
        });
      }

      if (typeof params.replacement !== "string") {
        return Promise.resolve({
          content: [
            {
              type: "text",
              text: "replacement string is required when action is replace.",
            },
          ],
          isError: true,
          details: {},
        });
      }

      state.pendingEdits.push({
        type: "context_edit",
        targetId: params.targetId,
        replacement: { content: params.replacement },
      });
      return Promise.resolve({
        content: [
          {
            type: "text",
            text: `Queued replace for ${params.targetId} (${params.replacement.length} chars).`,
          },
        ],
        details: { targetId: params.targetId, action: "replace" },
      });
    },
  });
}
