import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import {
  isRecord,
  type BranchMessageSummary,
  type ExtensionState,
  type PendingContextEdit,
} from "./types.js";

const EDITABLE_MESSAGE_ROLES = new Set(["user", "assistant", "toolResult"]);

interface EditableBranchEntry {
  id: string;
  role: string;
  content: unknown;
}

function toEditableEntry(entry: unknown): EditableBranchEntry | undefined {
  if (!isRecord(entry) || typeof entry.id !== "string") return undefined;
  if (entry.type === "custom_message") {
    return {
      id: entry.id,
      role: "custom",
      content: entry.content,
    };
  }
  if (
    entry.type === "message" &&
    isRecord(entry.message) &&
    typeof entry.message.role === "string" &&
    EDITABLE_MESSAGE_ROLES.has(entry.message.role)
  ) {
    return {
      id: entry.id,
      role: entry.message.role,
      content: entry.message.content,
    };
  }
  return undefined;
}

function validateEditableTargets(
  branch: readonly unknown[],
  ids: readonly string[],
): string | undefined {
  const branchIds = new Set<string>();
  const editableIds = new Set<string>();
  for (const entry of branch) {
    if (!isRecord(entry) || typeof entry.id !== "string") continue;
    branchIds.add(entry.id);
    if (toEditableEntry(entry)) {
      editableIds.add(entry.id);
    }
  }
  const missing = ids.filter((id) => !branchIds.has(id));
  const nonEditable = ids.filter(
    (id) => branchIds.has(id) && !editableIds.has(id),
  );
  const errors: string[] = [];
  if (missing.length > 0) {
    errors.push(
      `${missing.length === 1 ? "Entry" : "Entries"} ${missing.join(", ")} not found in branch.`,
    );
  }
  if (nonEditable.length > 0) {
    errors.push(
      `${nonEditable.length === 1 ? "Entry" : "Entries"} ${nonEditable.join(", ")} ${nonEditable.length === 1 ? "is not an editable context entry" : "are not editable context entries"}.`,
    );
  }
  return errors.length > 0 ? errors.join(" ") : undefined;
}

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
    const editable = toEditableEntry(entry);
    if (!editable) continue;
    const { chars, preview } = extractPreview(editable.content);
    result.push({
      id: editable.id,
      role: editable.role,
      chars,
      preview,
      status: editStates.get(editable.id),
    });
  }
  return result;
}

function errorResult(text: string) {
  return Promise.resolve({
    content: [{ type: "text" as const, text }],
    isError: true,
    details: {},
  });
}

export function registerContextEditTool(
  pi: ExtensionAPI,
  state: ExtensionState,
): void {
  pi.registerTool({
    name: "context_edit",
    label: "Context Edit",
    description:
      "List, read, drop, or replace earlier conversation messages in your working context. Dropping or replacing stale, bulky output reduces overhead and keeps context focused.",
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
      replacements: Type.Optional(
        Type.Array(
          Type.Object({
            targetId: Type.String({
              description: "Entry ID from `list` to replace.",
            }),
            replacement: Type.String({
              description: "Replacement text for this entry.",
            }),
          }),
          {
            description:
              "Multiple entries to replace in one call when action is `replace`.",
          },
        ),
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
          return errorResult("targetId is required for read.");
        }
        const rawEntry = branch.find(
          (item): item is Record<string, unknown> =>
            isRecord(item) && item.id === params.targetId,
        );
        if (!rawEntry) {
          return errorResult(`Entry ${params.targetId} not found in branch.`);
        }
        const editable = toEditableEntry(rawEntry);
        if (!editable) {
          return errorResult(
            `Entry ${params.targetId} is not an editable context entry.`,
          );
        }
        const text = extractText(editable.content);
        return Promise.resolve({
          content: [
            {
              type: "text",
              text: `${editable.id} [${editable.role}, ${text.length} chars]\n\n${text}`,
            },
          ],
          details: { targetId: editable.id, chars: text.length },
        });
      }

      if (params.action === "drop") {
        const rawIds = [
          ...(params.targetId ? [params.targetId] : []),
          ...(params.targetIds ?? []),
        ];
        const ids = [...new Set(rawIds)];
        if (ids.length === 0) {
          return errorResult("targetId or targetIds is required for drop.");
        }
        const validationError = validateEditableTargets(branch, ids);
        if (validationError) {
          return errorResult(validationError);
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

      if (
        params.targetId !== undefined &&
        typeof params.replacement !== "string"
      ) {
        return errorResult(
          "replacement string is required when action is replace.",
        );
      }

      if (
        params.targetId === undefined &&
        typeof params.replacement === "string" &&
        !params.replacements
      ) {
        return errorResult("targetId is required for replace.");
      }

      const editsById = new Map<string, string>();
      if (params.targetId && typeof params.replacement === "string") {
        editsById.set(params.targetId, params.replacement);
      }
      if (params.replacements) {
        for (const item of params.replacements) {
          editsById.set(item.targetId, item.replacement);
        }
      }

      if (editsById.size === 0) {
        return errorResult(
          "targetId and replacement, or replacements, are required for replace.",
        );
      }

      const ids = [...editsById.keys()];
      const validationError = validateEditableTargets(branch, ids);
      if (validationError) {
        return errorResult(validationError);
      }

      for (const [targetId, content] of editsById) {
        state.pendingEdits.push({
          type: "context_edit",
          targetId,
          replacement: { content },
        });
      }

      const firstEntry = editsById.entries().next().value;
      if (editsById.size === 1 && firstEntry) {
        const [targetId, content] = firstEntry;
        return Promise.resolve({
          content: [
            {
              type: "text",
              text: `Queued replace for ${targetId} (${content.length} chars).`,
            },
          ],
          details: { targetId, action: "replace" },
        });
      }

      return Promise.resolve({
        content: [
          {
            type: "text",
            text: `Queued replace for ${ids.length} entries: ${ids.join(", ")}.`,
          },
        ],
        details: { targetIds: ids, action: "replace" },
      });
    },
  });
}
