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
/freehands off      # restore Pi's default tools
/freehands status   # show current state
/freehands context  # pick entries to drop from the working context
/freehands settings # toggle Freehand mode, runaway turn warning, and extra allowed tools
```

While active, Freehand mode replaces Pi's default toolset with two tools (plus any extra tools allowed in `/freehands settings`), disables automatic threshold compaction, and appends a resource meter to each tool result:

- `bash` handles file reading, editing, searching, git, builds, and tests.
- `context_edit` lets the model list, read, drop, or replace earlier messages in its own conversation branch.
- Manual `/compact` and overflow recovery remain available.
- Each tool result ends with `[meter: turn N | context X% (used/window) | cost $Y.YYYY | elapsed Zs]`.
  When cost is zero, the meter shows cumulative `used <in> in / <out> out` tokens instead.
  The meter appends a warning once a run hits the runaway turn threshold.
  That threshold is off by default and configurable in `/freehands settings`.

See [docs/design.md](docs/design.md) for the design decisions behind Freehand mode and [docs/benchmarks.md](docs/benchmarks.md) for a benchmark comparing Freehand mode against Pi's default tools.

## License

GPL-3.0. See [LICENSE](LICENSE).

## How to contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for prerequisites, checks, and repository layout, and [docs/design.md](docs/design.md) for design background.
