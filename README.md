<p align="center">
  <img src="docs/icon.svg" width="120" alt="freehands logo">
</p>

<h1 align="center">freehands</h1>

<p align="center">
  A toggleable <a href="https://github.com/microsoft/FreeHand">Freehand</a>-style minimal mode for the <a href="https://pi.dev/">Pi</a> coding agent (<a href="https://arxiv.org/abs/2612.02442">paper</a>).
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <a href="https://github.com/kevinboss/freehands/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/kevinboss/freehands/ci.yml?label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/kevinboss/freehands" alt="License"></a>
  <a href="https://github.com/kevinboss/heartbeat"><img src="https://raw.githubusercontent.com/kevinboss/heartbeat/main/badges/kevinboss_freehands.svg" alt="Heartbeat"></a>
</p>

> I build this project with AI coding tools. I own the design, read selected parts of the implementation, and test every change thoroughly before it ships.

<p align="center">
  <img src="docs/preview.gif" alt="freehands preview in Pi">
</p>

## Install

```bash
pi install npm:freehands
```

Or install directly from GitHub:

```bash
pi install git:github.com/kevinboss/freehands
```

## Usage

Toggle Freehand mode in Pi or pass a subcommand:

```text
/freehands          # toggle on or off
/freehands on       # enable Freehand mode
/freehands off      # restore Pi's previous active tools
/freehands status   # show current state
/freehands context  # pick entries to drop from the working context
/freehands settings # configure Freehand mode, model effort control, runaway turn warning, and extra allowed tools
```

While active, Freehand mode replaces Pi's active tools, swaps the system prompt for a short runtime summary, disables automatic threshold compaction, and appends a resource meter to each tool result.

Manual `/compact` and overflow recovery remain available.
When manual compaction runs in interactive UI, Freehand mode shows a warning that the model manages context.

Active tools in Freehand mode:

- `bash` handles file reading, editing, searching, git, builds, and tests.
- `context_edit` lists, reads, drops, or replaces earlier messages in the conversation branch, with batch support for `drop` and `replace`.
- `view_image` activates automatically when the active model supports image input, so the model can inspect local images without enabling `read`.
- `set_effort` activates when "Model effort control" is enabled in `/freehands settings` and the active model supports at least two reasoning effort levels.
- Any extra tools allowed in `/freehands settings` are also active.

Each tool result ends with `[meter: turn N | context X% (used/window) | used <in> in (<cached> cached) / <out> out | cost $Y.YYYY | elapsed Zs]` (with `context n/a` when context usage is unavailable).
When `set_effort` is active, the meter inserts `effort <level>` right after `turn N`.
The token count segment appears when input or output tokens are nonzero, the cached input count appears when nonzero, and dollar cost appears when nonzero.

Inside that line, the meter appends a runaway turn warning after `elapsed Zs` once a run reaches the configured turn threshold.
The warning is off by default and configurable in `/freehands settings`.

## Configuration

Freehand mode stores settings as JSON in `$PI_CODING_AGENT_DIR/freehands.json` (defaulting to `~/.pi/agent/freehands.json`).
Missing or invalid files fall back to `enabled: false`, `allowedTools: []`, `turnWarnThreshold: 0`, and `effortControl: false`.
Invalid fields fall back to those defaults, and duplicate or Freehand-managed tool names (`bash`, `context_edit`, `view_image`, `set_effort`) are dropped from `allowedTools`.

## Documentation

- [docs/design.md](docs/design.md): design decisions behind Freehand mode
- [docs/benchmarks.md](docs/benchmarks.md): benchmarks for Freehand mode and `set_effort`

## License

GPL-3.0. See [LICENSE](LICENSE).

## How to contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, checks, and repository layout.
