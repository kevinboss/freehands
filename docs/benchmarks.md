# Benchmarks

Across 48 runs on 8 tasks with `gemini-4-neon`, Freehand mode matched Pi's default toolset (`read`, `bash`, `edit`, `write`) at 24/24 passing while cutting LLM (Large Language Model) calls by `34.9%`, tool calls by `66.0%`, and cumulative input tokens by `37.6%`.

For larger multi-model and cross-harness evaluations, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Setup

- Date: 2026-12-27
- Software: `freehands` `0.1.1` (commit `9b59e66`), Pi `1.12.0`, Node.js `v26.15.0`
- Model: `antigravity-acp/gemini-4-neon` (Gemini Neon via `pi-antigravity-acp-provider`, `thinkingLevel: medium`)
- Arms:
  - `pi-default`: stock Pi tools (`read`, `bash`, `edit`, `write`), with `~/.pi/agent/APPEND_SYSTEM.md` cleared in `before_agent_start` (`event.systemPromptOptions.appendSystemPrompt = undefined`) so personal user rules do not inflate the baseline prompt.
  - `freehands`: Freehand mode enabled (`bash`, `context_edit`, resource meter, automatic threshold compaction disabled, `allowedTools: []`, `turnWarnThreshold: 0`).
- Execution: headless runs (`pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`) with only the provider and arm extension loaded, in a fresh workspace copy per run.
- Protocol: 8 standalone tasks × 2 arms × 3 interleaved repeats (48 runs total, alternating arm order on each trial).
- 1-turn minimal prompt baseline (`"Say OK and nothing else."`): `15,669` input tokens for `pi-default` vs. `15,161` for `freehands` (`508` fewer tokens for Freehand mode from the shorter system prompt and tool schemas).

## Tasks

Each task starts in a failing state and is graded automatically by its own test suite or assertion script:

1. `01-single-file-bugfix`: fix edge cases in one ~180-line JavaScript parser module (`node --test`).
2. `02-multifile-refactor`: rename a function and property across 10 source files and a test file while preserving a wire-format JSON key and a similarly named field (`node --test`).
3. `03-config-migration`: conditionally transform 12 JSON service configs and write an alphabetical `MIGRATION.md` summary.
4. `04-log-diagnosis-fix`: aggregate 3,000 JSONL (JSON Lines) access log events, write `diagnosis.json`, and update a retry classifier (`node --test`).
5. `05-crossfile-feature`: add a `--min-severity` flag across argument parsing, filtering, CLI (Command-Line Interface) entry point, and tests (`node --test`).
6. `06-noisy-multifile-debug`: find and fix 3 bugs across 3 files from a 360-line test runner with noisy passing output (`./run-tests.sh`).
7. `07-git-regression`: inspect a fixture git repository to identify the regressing commit SHA and fix the bug without breaking features added in later commits (`node --test`).
8. `08-quoting-heavy-edit`: update one of two similar functions in a Rust file and one of two sections in a config file containing `$VARS`, single quotes, double quotes, and escaped `\n`.

## Overall results

Totals and medians across all 24 runs per arm:

| Metric | `pi-default` | `freehands` | Delta |
|---|---:|---:|---:|
| Pass rate | 24/24 (100%) | 24/24 (100%) | 0.0% |
| LLM calls (total / median) | 192 / 8 | 125 / 5 | -34.9% |
| Tool calls (total / median) | 297 / 9.5 | 101 / 4 | -66.0% |
| Tool errors (total) | 10 | 11 | +10.0% |
| Cumulative input tokens, raw (total / median) | 4,446,555 / 155,005 | 2,776,181 / 99,919 | -37.6% |
| Cumulative input tokens, prompt-normalized | 4,349,019 | 2,776,181 | -36.2% |
| Task-only cumulative input tokens (total / median) | 1,438,107 / 37,876 | 881,056 / 23,951 | -38.7% |
| Output tokens, incl. reasoning (total) | 129,660 | 111,932 | -13.7% |
| Final context size (mean) | 26,706 | 25,131 | -5.9% |
| Wall-clock time (total / median) | 1,453.0s / 55.2s | 1,197.0s / 47.2s | -17.6% |

Prompt-normalized cumulative input subtracts the `508`-token base prompt difference on each `pi-default` LLM call (`192 × 508 = 97,536` tokens).
Task-only cumulative input subtracts each arm's own 1-turn minimal prompt baseline on every LLM call.

Tool-call breakdown across all 24 runs per arm:

- `pi-default`: `140 read`, `84 edit`, `64 bash`, `9 write` (`297` total).
- `freehands`: `99 bash`, `2 context_edit` (`101` total).

Most tool errors in both arms were expected non-zero exits from running failing test suites before applying fixes.

## Per-task results

Medians across the 3 trials per task (all tasks passed 3/3 on both arms):

| Task | LLM calls (`default` / `freehands`) | Tool calls (`default` / `freehands`) | Cum. input tokens (`default` / `freehands`) | Input delta | Wall time (`default` / `freehands`) | Wall delta |
|---|---:|---:|---:|---:|---:|---:|
| `01-single-file-bugfix` | 5 / 5 | 5 / 4 | 100,387 / 99,202 | -1.2% | 33.9s / 33.1s | -2.3% |
| `02-multifile-refactor` | 6 / 4 | 23 / 3 | 134,264 / 76,808 | -42.8% | 63.3s / 36.2s | -42.8% |
| `03-config-migration` | 11 / 4 | 21 / 3 | 239,236 / 79,740 | -66.7% | 76.4s / 52.4s | -31.5% |
| `04-log-diagnosis-fix` | 7 / 5 | 8 / 4 | 135,349 / 94,516 | -30.2% | 48.0s / 38.2s | -20.3% |
| `05-crossfile-feature` | 9 / 6 | 15 / 5 | 226,234 / 132,109 | -41.6% | 97.4s / 85.4s | -12.4% |
| `06-noisy-multifile-debug` | 9 / 7 | 11 / 6 | 309,865 / 233,250 | -24.7% | 55.3s / 58.7s | +6.1% |
| `07-git-regression` | 6 / 5 | 7 / 4 | 130,734 / 102,938 | -21.3% | 44.2s / 40.6s | -8.1% |
| `08-quoting-heavy-edit` | 8 / 5 | 9 / 4 | 154,727 / 95,894 | -38.0% | 53.1s / 51.4s | -3.2% |

On `02-multifile-refactor`, one `pi-default` trial took 14 LLM calls instead of 5 or 6, so the mean cumulative input gap is wider than the median (`184,089` vs. `76,615`, `-58.4%`).

On `06-noisy-multifile-debug`, mean wall time slightly favored `freehands` (`59.1s` vs. `62.2s`) even though median wall time favored `pi-default` (`55.3s` vs. `58.7s`).

## Observations

- Batching accounts for almost all of the savings.
  Final context size was only `5.9%` smaller in Freehand mode, yet cumulative input tokens dropped `37.6%` (`36.2%` after prompt normalization).
  With `read`, `edit`, and `write` present, the model inspected and edited files individually, so each turn re-sent the conversation history.
  Using `bash` for file work, it combined discovery, multi-file edits, and verification into fewer shell calls, cutting LLM calls by `34.9%` and tool calls by `66.0%`.
- Multi-file work benefits most.
  The biggest drops came on `03-config-migration` (`-66.7%` median cumulative input, `-31.5%` wall time) and `02-multifile-refactor` (`-42.8%` median cumulative input, `-42.8%` wall time).
- Single-file edits broke even.
  On `01-single-file-bugfix`, both arms took 5 LLM calls and landed within `1.2%` on cumulative input tokens and `0.8s` on median wall time.
- Quoting-heavy edits did not break shell workflows.
  On `08-quoting-heavy-edit`, Freehand mode used scripts and quoted heredocs with zero tool errors and `38.0%` fewer cumulative input tokens than `pi-default`.
- `context_edit` did not drive the results here.
  Across 24 Freehand runs, the model called `context_edit` in only one run (`06-noisy-multifile-debug`, trial 3: `list` and `replace` on the 360-line test output).
  Because `antigravity-acp` maintains server-side session state over ACP (Agent Client Protocol), replacing an earlier tool result in Pi's local transcript did not shrink the provider-reported context size on later turns.

## Scope and limitations

- Single model and provider: every run used `antigravity-acp/gemini-4-neon`.
  Other models may batch differently or rely more heavily on dedicated `edit` tools.
- Token accounting: on `antigravity-acp`, each LLM call reports that turn's input context size in `usage.totalTokens`, which matched `usage.input` on the final turn across all 48 runs.
  The final turn also reports cumulative output tokens including reasoning: `129,660` total with `65,919` reasoning tokens for `pi-default`, and `111,932` total with `62,418` reasoning tokens for `freehands`.
- Task size: these 8 fixtures are small, standalone tasks (`4` to `14` turns) where both arms passed `24/24`.
  They measure efficiency on routine edits and investigations, not pass-rate separation on repository-scale issues or long sessions where `context_edit` becomes active.
