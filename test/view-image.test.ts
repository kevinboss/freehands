import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { modelSupportsImage, resolveImagePath } from "../src/view-image.js";

describe("view-image helpers", () => {
  it("detects whether a model declares image input support", () => {
    assert.equal(modelSupportsImage(undefined), false);
    assert.equal(modelSupportsImage({ input: ["text"] }), false);
    assert.equal(modelSupportsImage({ input: ["text", "image"] }), true);
  });

  it("resolves relative, absolute, @-prefixed, and home-relative paths", () => {
    const cwd = resolve("/tmp/workspace");
    assert.equal(resolveImagePath("img.png", cwd), join(cwd, "img.png"));
    assert.equal(
      resolveImagePath("@sub/a.png", cwd),
      join(cwd, "sub", "a.png"),
    );
    assert.equal(resolveImagePath("~", cwd), homedir());
    assert.equal(
      resolveImagePath("~/shot.png", cwd),
      join(homedir(), "shot.png"),
    );
    const abs = resolve("/var/tmp/pic.png");
    assert.equal(resolveImagePath(abs, cwd), abs);
  });
});
