# Design

Freehand mode replaces the active toolset with `bash`, `context_edit`, `view_image` on vision models, optional `set_effort` on multi-tier reasoning models, and any allowlisted extra tools.
It uses a short descriptive system prompt and appends an inline resource meter, leaving task strategy, context trimming, and optional reasoning-effort changes to the model.
It is based on Microsoft's [Freehand](https://github.com/microsoft/FreeHand) ([paper](https://arxiv.org/abs/2612.02442)).

## Minimal toolset with an explicit allowlist

Keeping the base toolset minimal removes overlapping file and search wrappers so the model works through ordinary shell commands.

To make Freehand mode reversible, enabling it saves the active tool list without `context_edit`, `view_image`, or `set_effort`, and disabling it restores that saved list.

Freehand mode provides a single-purpose `view_image` tool for vision models instead of enabling `read`, which would re-introduce single-file text reads.

`view_image` stays active only while Freehand mode is on and the selected model supports image input.
Registering it with `defaultActive: false` keeps it inactive when Freehand mode is off, and Freehand mode updates the active tool list on `model_select`, session lifecycle events, and `/freehands` toggles.

To let users keep workflow tools such as web search, background jobs, or review tools, extra tools are opt-in through a persisted allowlist and filtered against currently registered tools before each agent run.

## Opt-in model effort control

`set_effort` is opt-in (`effortControl: false`) and registered with `defaultActive: false` so existing Freehand sessions and Pi's default toolset stay unchanged unless the user turns it on.

Freehand mode activates `set_effort` only when "Model effort control" is enabled in `/freehands settings` and the selected model supports reasoning with at least two thinking levels.
Available levels follow Pi's `thinkingLevelMap` rules.

Calling `set_effort` updates the session thinking level through `pi.setThinkingLevel` so the change takes effect on the next turn without overwriting Pi's persisted default.

The prompt text stays static across turns because the system prompt lists only the active model's fixed set of available levels while the resource meter carries the current level.

Both the system prompt and tool description warn that switching effort can invalidate cached prompt context, because providers that include the reasoning level in their cache key trigger a one-turn cache miss after a switch.

## Descriptive system prompt

The Freehand system prompt leaves task strategy and response style to the model while setting an efficiency and accuracy goal and advising the model to drop or replace stale or bulky output with `context_edit`.

It describes only active tools and runtime behavior so inactive features do not distract the model.
The prompt lists enabled tools, available effort levels when `set_effort` is active, disabled threshold compaction, meter fields, and the turn warning threshold when configured.

## Disabling automatic threshold compaction

While Freehand mode is active, the extension cancels `session_before_compact` only when `event.reason === "threshold"`.
Overflow recovery runs as usual, while manual or extension-triggered compaction (reason `"manual"`) shows a warning notification in interactive UI stating that the model manages context.

Automatic threshold compaction summarizes the branch without the model's involvement and discards details the model may still need.
Freehand mode hands routine context management to the model through `context_edit` and to the user through `/freehands context`, while keeping overflow recovery as a safety net when the context window is full.

## Validating and queuing context edits until turn end

Context edits queue in extension state and flush in the `turn_end` hook.
Committing all edits together after tool results are recorded avoids mutating the session branch while other tool calls are still running.
`list` overlays those pending edits on top of committed branch entries so repeated `list` calls within the same turn reflect queued drops and replacements.

`context_edit` exposes only the entries Pi's `appendContextEdit` accepts: `user`, `assistant`, and `toolResult` messages, plus `custom_message` entries.

Before queuing a single or batch `drop` or `replace`, `context_edit` validates that every target ID exists on the active branch and is editable.
Pi's `appendContextEdit` throws on missing or non-editable targets, so upfront checks return an immediate tool error instead of failing during the `turn_end` commit.

## Resource meter on every tool result

Appending a single-line resource meter to each tool result gives the model turn count, current reasoning effort (when `set_effort` is active), context usage, token usage, cost, and elapsed time without requiring a separate tool call to check status.
See [README.md](../README.md#usage) for the exact format string and conditional fields.

The meter includes the cached input count alongside total input tokens whenever prompt cache reads are nonzero.
Showing cached input lets the model weigh prompt-cache reuse before editing earlier context or changing effort.

The meter appends a runaway warning telling the model to pause and check in once a run reaches the configured turn threshold.
That threshold defaults to `0` (off) so short or intentionally long runs are not interrupted unless the user opts in.

## Persisting settings outside the repository

Storing settings in Pi's agent directory keeps personal tool allowlists, effort control, and warning thresholds consistent across sessions and repositories without writing files into project working trees.
See [README.md](../README.md#configuration) for the config file path, JSON keys, and default values.
