# Design

Freehand mode reduces Pi's default toolset to `bash` and `context_edit` and appends an inline resource meter so the model decides how to work and when to trim its own context.
It is based on Microsoft's [Freehand](https://github.com/microsoft/FreeHand) ([paper](https://arxiv.org/abs/2612.02442)).

## Minimal toolset with an explicit allowlist

When Freehand mode turns on, the extension saves the active tool list (excluding `context_edit`) and replaces it with `bash`, `context_edit`, and any extra tools configured in `/freehands settings`.
Turning Freehand mode off restores the saved list.

Keeping the default toolset to two tools removes overlapping file and search wrappers so the model works through ordinary shell commands.
Because some workflows still need specific extension tools (such as web search, background jobs, or review tools), extra tools are opt-in through a persisted allowlist and filtered against currently registered tools before each agent run.

## Disabling automatic threshold compaction

While Freehand mode is active, the extension cancels `session_before_compact` only when `event.reason === "threshold"`.
Manual `/compact` calls and overflow recovery still run as usual.

Automatic threshold compaction summarizes the branch without the model's involvement and discards details the model may still need.
Freehand mode hands routine context hygiene to the model through `context_edit` and to the user through `/freehands context`, while keeping overflow recovery as a safety net when the context window is actually full.

## Queuing context edits until turn end

Calling `context_edit` with `drop` or `replace` queues `context_edit` entries in extension state and flushes them in the `turn_end` hook.
`list` overlays those pending edits on top of committed branch entries so repeated `list` calls within the same turn reflect queued drops and replacements.

Flushing at `turn_end` commits all edits from a turn together after tool results are recorded, rather than mutating the session branch mid-turn while other tool calls are still executing.

## Resource meter on every tool result

The `tool_result` hook appends a single-line meter showing the turn number, context window usage, session spend, and elapsed time since `before_agent_start`.

- When session cost is positive, the spend segment reports dollars (`cost $Y.YYYY`).
- When cost is zero (for subscription or local models that do not report dollar pricing), it falls back to cumulative session tokens (`used <in> in / <out> out`) so the model still sees how much work it has done.
- When both cost and tokens are zero, the spend segment is omitted.
- When a positive `turnWarnThreshold` is configured and reached, the meter appends a runaway warning telling the model to pause and check in.
  The warning is off by default (`0`) so short or intentionally long runs are not interrupted unless the user opts in.

## Persisting settings outside the repository

Configuration is stored as JSON in `$PI_CODING_AGENT_DIR/freehands.json` (defaulting to `~/.pi/agent/freehands.json`).
Invalid or missing files fall back to defaults (`enabled: false`, `allowedTools: []`, `turnWarnThreshold: 0`), and saved values are normalized on read.

Storing settings in Pi's agent directory keeps personal tool allowlists and warning thresholds consistent across sessions and repositories without writing files into project working trees.
