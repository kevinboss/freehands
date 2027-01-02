# Changelog

## [Unreleased]

## [0.5.0] - 2027-01-02

- Re-introduce the opt-in `set_effort` tool, the "Model effort control" setting, and the `effort` meter field.
  The prompt and tool description note that switching effort can cause a one-turn cache miss proportional to context size, and that switching effort in the same turn as `context_edit` causes only one miss.
- Add `set_effort` benchmark findings for `gemini-4-hydrogen` and `gemini-4-neon` to `docs/benchmarks.md`.

## [0.4.0] - 2026-12-31

- Remove the opt-in `set_effort` tool, the "Model effort control" setting, and the `effort` field from the resource meter.

## [0.3.0] - 2026-12-30

- Add the `set_effort` tool so the model can adjust reasoning effort for subsequent turns on models with multiple reasoning levels. Enable it with "Model effort control" in `/freehands settings` (off by default). When `set_effort` is active, the resource meter shows the current effort level.

## [0.2.2] - 2026-12-29

- State the efficiency and accuracy goal in the Freehand system prompt and explain the purpose of `context_edit` in the prompt and tool description.

## [0.2.1] - 2026-12-29

- Warn when manual or extension-triggered compaction runs while Freehand mode is active, stating that the model manages context.

## [0.2.0] - 2026-12-28

- Show cumulative session tokens and cached input token counts alongside dollar cost in the resource meter.
- Add `view_image`, auto-enabled in Freehand mode whenever the active model supports image input.
- Match `context_edit` to Pi's editable entries (including `custom_message` and excluding non-editable message roles), validate target IDs before queuing, and add batch `replacements` support.
- Trim the Freehand system prompt to the agent's role, active tools, disabled threshold compaction, and meter fields, omitting `view_image` and the turn-warning line when inactive.

## [0.1.1] - 2026-12-26

- Replace package gallery and README preview assets with a real Pi session recording showing Freehand mode, `bash`, the resource meter, `context_edit`, and `/freehands settings`.

## [0.1.0] - 2026-12-26

- Toggleable Freehand mode (`/freehands`) with `bash`, `context_edit`, and extra tool allowlisting via `/freehands settings`.
- Per-turn resource meter showing context usage, dollar cost or cumulative session tokens, elapsed time, and an optional runaway turn warning.
- Automated unit and Pi extension runner test suite.
