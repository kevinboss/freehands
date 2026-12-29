# Design

Freehand mode reduces Pi's default toolset to `bash` and `context_edit` (plus `view_image` on vision models), uses a short descriptive system prompt, and appends an inline resource meter so the model decides how to work and when to trim its own context.
It is based on Microsoft's [Freehand](https://github.com/microsoft/FreeHand) ([paper](https://arxiv.org/abs/2612.02442)).

## Minimal toolset with an explicit allowlist

Keeping the default toolset minimal removes overlapping file and search wrappers so the model works through ordinary shell commands.

To make Freehand mode reversible, enabling it saves the active tool list without `context_edit`, `view_image`, or `set_effort`, and disabling it restores that saved list.

Freehand mode provides a single-purpose `view_image` tool for vision models instead of enabling `read`, which would re-introduce single-file text reads.
Registering `view_image` with `defaultActive: false` keeps Pi's default toolset unchanged when Freehand mode is off.
`applyTools` syncs the active tool list on `model_select`, session lifecycle events, and `/freehands` toggles so `view_image` stays active only while the selected model supports image input.

Extra tools are opt-in through a persisted allowlist and filtered against currently registered tools before each agent run.
This lets users keep specific extension tools such as web search, background jobs, or review tools when their workflow needs them.

## Opt-in model effort control

`set_effort` is opt-in (`effortControl: false`) and registered with `defaultActive: false` so existing Freehand sessions and Pi's default toolset stay unchanged unless the user turns it on.

When enabled in `/freehands settings`, `applyTools` activates `set_effort` only while the selected model declares reasoning support with at least two available thinking levels (following Pi's `thinkingLevelMap` rules), because models without multiple tiers cannot switch effort.

Calling `set_effort` updates the session thinking level through `pi.setThinkingLevel` so the change takes effect on the next turn without overwriting Pi's persisted default.

The system prompt lists only the active model's static set of available levels, while the resource meter carries the current level so changing effort does not invalidate the prompt cache.

## Descriptive system prompt

The Freehand system prompt leaves task strategy, context hygiene, and response style to the model.
Alongside the agent's role, it lists only the tools and runtime behavior in effect so inactive features do not distract the model.
The prompt includes enabled tools, available effort levels when `set_effort` is active, disabled threshold compaction, meter fields, and the turn warning threshold when configured.

## Disabling automatic threshold compaction

While Freehand mode is active, the extension cancels `session_before_compact` only when `event.reason === "threshold"`.
Manual `/compact` calls and overflow recovery still run as usual.

Automatic threshold compaction summarizes the branch without the model's involvement and discards details the model may still need.
Freehand mode hands routine context hygiene to the model through `context_edit` and to the user through `/freehands context`, while keeping overflow recovery as a safety net when the context window is actually full.

## Validating and queuing context edits until turn end

Context edits queue in extension state and flush in the `turn_end` hook.
Committing all edits together after tool results are recorded avoids mutating the session branch while other tool calls are still running.
`list` overlays those pending edits on top of committed branch entries so repeated `list` calls within the same turn reflect queued drops and replacements.

`context_edit` exposes only the entries Pi's `appendContextEdit` accepts: `user`, `assistant`, and `toolResult` messages, plus `custom_message` entries.
Before queuing a single or batch `drop` or `replace`, it validates that every target ID exists on the active branch and is editable.
Pi's `appendContextEdit` throws on missing or non-editable targets, so upfront checks return an immediate tool error instead of failing during the `turn_end` commit.

## Resource meter on every tool result

Appending a single-line resource meter to each tool result gives the model turn count, current reasoning effort (when `set_effort` is active), context usage, token usage, cost, and elapsed time without requiring a separate tool call to check status.
See [README.md](../README.md#usage) for the exact format string and conditional fields.

The meter includes the cached input count alongside total input tokens whenever prompt cache reads are nonzero.
Showing cached input lets the model weigh prompt-cache reuse before editing earlier context.

The meter appends a runaway warning telling the model to pause and check in once a configured positive `turnWarnThreshold` is reached.
That threshold defaults to `0` so short or intentionally long runs are not interrupted unless the user opts in.

## Persisting settings outside the repository

Configuration is stored as JSON in `$PI_CODING_AGENT_DIR/freehands.json` (defaulting to `~/.pi/agent/freehands.json`).
Invalid or missing files fall back to defaults (`enabled: false`, `allowedTools: []`, `turnWarnThreshold: 0`, `effortControl: false`), and saved values are normalized on read.

Storing settings in Pi's agent directory keeps personal tool allowlists and warning thresholds consistent across sessions and repositories without writing files into project working trees.
