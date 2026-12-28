import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  convertToPng,
  detectSupportedImageMimeTypeFromFile,
  formatDimensionNote,
  resizeImage,
  type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

export function modelSupportsImage(
  model: { input: readonly string[] } | undefined,
): boolean {
  return model ? model.input.includes("image") : false;
}

export function resolveImagePath(rawPath: string, cwd: string): string {
  const withoutAt = rawPath.startsWith("@") ? rawPath.slice(1) : rawPath;
  const expanded =
    withoutAt === "~"
      ? homedir()
      : withoutAt.startsWith("~/")
        ? join(homedir(), withoutAt.slice(2))
        : withoutAt;
  return resolve(cwd, expanded);
}

function errorResult(text: string) {
  return {
    content: [{ type: "text" as const, text }],
    isError: true,
    details: {},
  };
}

function formatReadError(path: string, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return `Failed to read image ${path}: ${message}`;
}

export function registerViewImageTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "view_image",
    label: "View Image",
    description:
      "Inspect a local image file (PNG, JPEG, GIF, WebP, or BMP). Rejects non-image files.",
    defaultActive: false,
    parameters: Type.Object({
      path: Type.String({
        description:
          "Path to the image file to inspect (relative to workspace or absolute).",
      }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      if (signal?.aborted) {
        return errorResult("Operation aborted.");
      }

      const rawPath = params.path.trim();
      if (rawPath.length === 0) {
        return errorResult("path is required.");
      }

      if (ctx.model && !modelSupportsImage(ctx.model)) {
        return errorResult(
          `Active model (${ctx.model.id}) does not support image input.`,
        );
      }

      const filePath = resolveImagePath(rawPath, ctx.cwd);

      const detected = await detectSupportedImageMimeTypeFromFile(filePath)
        .then((mimeType) => ({ ok: true as const, mimeType }))
        .catch((err: unknown) => ({ ok: false as const, err }));

      if (!detected.ok) {
        return errorResult(formatReadError(rawPath, detected.err));
      }

      if (!detected.mimeType) {
        return errorResult(
          `File ${rawPath} is not a supported image (expected PNG, JPEG, GIF, WebP, or BMP).`,
        );
      }

      const loaded = await readFile(filePath)
        .then((bytes) => ({ ok: true as const, bytes }))
        .catch((err: unknown) => ({ ok: false as const, err }));

      if (!loaded.ok) {
        return errorResult(formatReadError(rawPath, loaded.err));
      }

      const normalized =
        detected.mimeType === "image/bmp"
          ? await convertToPng(
              loaded.bytes.toString("base64"),
              detected.mimeType,
            ).then((converted) =>
              converted
                ? {
                    bytes: Buffer.from(converted.data, "base64"),
                    mimeType: converted.mimeType,
                  }
                : null,
            )
          : { bytes: loaded.bytes, mimeType: detected.mimeType };

      if (!normalized) {
        return errorResult(
          `Image ${rawPath} could not be converted from BMP to PNG.`,
        );
      }

      const resized = await resizeImage(
        normalized.bytes,
        normalized.mimeType,
        ctx.model?.inputLimits?.images?.resize,
      );

      if (!resized) {
        return errorResult(
          `Image ${rawPath} could not be resized within inline image limits.`,
        );
      }

      const dimensionNote = formatDimensionNote(resized);
      const text = dimensionNote
        ? `Viewed image ${rawPath} [${resized.mimeType}]\n${dimensionNote}`
        : `Viewed image ${rawPath} [${resized.mimeType}]`;

      return {
        content: [
          { type: "text", text },
          { type: "image", data: resized.data, mimeType: resized.mimeType },
        ],
        details: {
          path: rawPath,
          mimeType: resized.mimeType,
          width: resized.width,
          height: resized.height,
          wasResized: resized.wasResized,
        },
      };
    },
  });
}
