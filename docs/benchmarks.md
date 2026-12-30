# Benchmarks

Freehand mode was tested in two evaluations in Pi:

- [Freehand mode vs. Pi default tools](#freehand-mode-vs-pi-default-tools): `48` runs on `gemini-4-neon` with `v0.1.1`.
- [Model-directed effort control (`set_effort`)](#model-directed-effort-control-set_effort): `222` runs across `gemini-4-neon`, `gemini-4-hydrogen`, and `gemini-4-carbon` using a `v0.2.2` prototype later shipped in `v0.3.0`.

For larger multi-model and cross-harness evaluations, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Freehand mode vs. Pi default tools

Across 48 runs on 8 tasks with `gemini-4-neon`, Freehand mode matched Pi's default toolset (`read`, `bash`, `edit`, `write`) at 24/24 passing while cutting LLM (Large Language Model) calls by `34.9%`, tool calls by `66.0%`, and cumulative input tokens by `37.6%`.

### Setup

- Date: 2026-12-27
- Software: `freehands` `0.1.1` (commit `9b59e66`), Pi `1.12.0`, Node.js `v26.15.0`
- Model: `antigravity-acp/gemini-4-neon` (Gemini Neon via `pi-antigravity-acp-provider`, `thinkingLevel: medium`)
- Arms:
  - `pi-default`: stock Pi tools (`read`, `bash`, `edit`, `write`), with `~/.pi/agent/APPEND_SYSTEM.md` cleared in `before_agent_start` (`event.systemPromptOptions.appendSystemPrompt = undefined`) so personal user rules do not inflate the baseline prompt.
  - `freehands`: Freehand mode enabled (`bash`, `context_edit`, resource meter, automatic threshold compaction disabled, `allowedTools: []`, `turnWarnThreshold: 0`).
- Execution: headless runs (`pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`) with only the provider and arm extension loaded, in a fresh workspace copy per run.
- Protocol: 8 standalone tasks × 2 arms × 3 interleaved repeats (48 runs total, alternating arm order on each trial).
- 1-turn minimal prompt baseline (`"Say OK and nothing else."`): `15,669` input tokens for `pi-default` vs. `15,161` for `freehands` (`508` fewer tokens for Freehand mode from the shorter system prompt and tool schemas).

### Tasks

Each task starts in a failing state and is graded automatically by its own test suite or assertion script:

1. `01-single-file-bugfix`: fix edge cases in one ~180-line JavaScript parser module (`node --test`).
2. `02-multifile-refactor`: rename a function and property across 10 source files and a test file while preserving a wire-format JSON key and a similarly named field (`node --test`).
3. `03-config-migration`: conditionally transform 12 JSON service configs and write an alphabetical `MIGRATION.md` summary.
4. `04-log-diagnosis-fix`: aggregate 3,000 JSONL (JSON Lines) access log events, write `diagnosis.json`, and update a retry classifier (`node --test`).
5. `05-crossfile-feature`: add a `--min-severity` flag across argument parsing, filtering, CLI (Command-Line Interface) entry point, and tests (`node --test`).
6. `06-noisy-multifile-debug`: find and fix 3 bugs across 3 files from a 360-line test runner with noisy passing output (`./run-tests.sh`).
7. `07-git-regression`: inspect a fixture git repository to identify the regressing commit SHA and fix the bug without breaking features added in later commits (`node --test`).
8. `08-quoting-heavy-edit`: update one of two similar functions in a Rust file and one of two sections in a config file containing `$VARS`, single quotes, double quotes, and escaped `\n`.

### Overall results

Totals and medians across all 24 runs per arm:

| Metric                                             |        `pi-default` |        `freehands` |  Delta |
| -------------------------------------------------- | ------------------: | -----------------: | -----: |
| Pass rate                                          |        24/24 (100%) |       24/24 (100%) |   0.0% |
| LLM calls (total / median)                         |             192 / 8 |            125 / 5 | -34.9% |
| Tool calls (total / median)                        |           297 / 9.5 |            101 / 4 | -66.0% |
| Tool errors (total)                                |                  10 |                 11 | +10.0% |
| Cumulative input tokens, raw (total / median)      | 4,446,555 / 155,005 | 2,776,181 / 99,919 | -37.6% |
| Cumulative input tokens, prompt-normalized         |           4,349,019 |          2,776,181 | -36.2% |
| Task-only cumulative input tokens (total / median) |  1,438,107 / 37,876 |   881,056 / 23,951 | -38.7% |
| Output tokens, incl. reasoning (total)             |             129,660 |            111,932 | -13.7% |
| Final context size (mean)                          |              26,706 |             25,131 |  -5.9% |
| Wall-clock time (total / median)                   |    1,453.0s / 55.2s |   1,197.0s / 47.2s | -17.6% |

Prompt-normalized cumulative input subtracts the `508`-token base prompt difference on each `pi-default` LLM call (`192 × 508 = 97,536` tokens).
Task-only cumulative input subtracts each arm's own 1-turn minimal prompt baseline on every LLM call.

Tool-call breakdown across all 24 runs per arm:

- `pi-default`: `140 read`, `84 edit`, `64 bash`, `9 write` (`297` total).
- `freehands`: `99 bash`, `2 context_edit` (`101` total).

Most tool errors in both arms were expected non-zero exits from running failing test suites before applying fixes.

### Per-task results

Medians across the 3 trials per task (all tasks passed 3/3 on both arms):

| Task                       | LLM calls (`default` / `freehands`) | Tool calls (`default` / `freehands`) | Cum. input tokens (`default` / `freehands`) | Input delta | Wall time (`default` / `freehands`) | Wall delta |
| -------------------------- | ----------------------------------: | -----------------------------------: | ------------------------------------------: | ----------: | ----------------------------------: | ---------: |
| `01-single-file-bugfix`    |                               5 / 5 |                                5 / 4 |                            100,387 / 99,202 |       -1.2% |                       33.9s / 33.1s |      -2.3% |
| `02-multifile-refactor`    |                               6 / 4 |                               23 / 3 |                            134,264 / 76,808 |      -42.8% |                       63.3s / 36.2s |     -42.8% |
| `03-config-migration`      |                              11 / 4 |                               21 / 3 |                            239,236 / 79,740 |      -66.7% |                       76.4s / 52.4s |     -31.5% |
| `04-log-diagnosis-fix`     |                               7 / 5 |                                8 / 4 |                            135,349 / 94,516 |      -30.2% |                       48.0s / 38.2s |     -20.3% |
| `05-crossfile-feature`     |                               9 / 6 |                               15 / 5 |                           226,234 / 132,109 |      -41.6% |                       97.4s / 85.4s |     -12.4% |
| `06-noisy-multifile-debug` |                               9 / 7 |                               11 / 6 |                           309,865 / 233,250 |      -24.7% |                       55.3s / 58.7s |      +6.1% |
| `07-git-regression`        |                               6 / 5 |                                7 / 4 |                           130,734 / 102,938 |      -21.3% |                       44.2s / 40.6s |      -8.1% |
| `08-quoting-heavy-edit`    |                               8 / 5 |                                9 / 4 |                            154,727 / 95,894 |      -38.0% |                       53.1s / 51.4s |      -3.2% |

On `02-multifile-refactor`, one `pi-default` trial took 14 LLM calls instead of 5 or 6, so the mean cumulative input gap is wider than the median (`184,089` vs. `76,615`, `-58.4%`).

On `06-noisy-multifile-debug`, mean wall time slightly favored `freehands` (`59.1s` vs. `62.2s`) even though median wall time favored `pi-default` (`55.3s` vs. `58.7s`).

### Observations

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

### Scope and limitations

- Single model and provider: every run used `antigravity-acp/gemini-4-neon`.
  Other models may batch differently or rely more heavily on dedicated `edit` tools.
- Token accounting: on `antigravity-acp`, each LLM call reports that turn's input context size in `usage.totalTokens`, which matched `usage.input` on the final turn across all 48 runs.
  The final turn also reports cumulative output tokens including reasoning: `129,660` total with `65,919` reasoning tokens for `pi-default`, and `111,932` total with `62,418` reasoning tokens for `freehands`.
- Task size: these 8 fixtures are small, standalone tasks (`4` to `14` turns) where both arms passed `24/24`.
  They measure efficiency on routine edits and investigations, not pass-rate separation on repository-scale issues or long sessions where `context_edit` becomes active.

## Model-directed effort control (`set_effort`)

`set_effort` ships off by default because every tested task remained solvable at the `low` thinking level across 222 evaluation runs (`48` calibration runs and `174` prompt/arm trials on `2` mechanical, `2` hard-reasoning, and `2` multi-phase tasks).

With a one-sentence purpose for `set_effort` in the system prompt, `gemini-4-neon` adjusted its thinking level without workflow rules and passed `3/3` on a 3-task slice from both `high` and `low` starting levels.
Relative to a fixed `high` baseline, starting from `high` cut output tokens by `24.0%`, reasoning tokens by `15.8%`, and wall-clock time by `18.9%`.
Starting from `low` cut output tokens by `29.9%`, reasoning tokens by `26.3%`, and wall-clock time by `24.9%` against that same baseline.

Self-directed routing varied by model capability and prompt visibility.
`gemini-4-carbon` switched in `4/6` runs even from a minimal tool stub, including bidirectional `low -> medium -> low`.
`gemini-4-neon` went from `1/6` to `3/6` switches once the tool purpose appeared in the system prompt.
`gemini-4-hydrogen` rarely switched without explicit rules (`1/6` with the visible purpose, `0/42` across unguided phases where the purpose was absent or hidden).

### Setup

- Date: 2026-12-29
- Software: `freehands` `0.2.2` prompt and meter baseline (`a52438b`) with the prototype `set_effort` tool and `effort` meter field (later shipped in `0.3.0`), Pi `1.12.0`, Node.js `v26.15.0`.
- Provider: `antigravity-acp` with an in-place fix applying `pi.setThinkingLevel()` changes during parked tool continuations, because stock `pi-antigravity-acp-provider` only applied thinking-level changes on new user prompts.
  The fix is submitted upstream as [`zacbemis/pi-antigravity-acp-provider#190`](https://github.com/zacbemis/pi-antigravity-acp-provider/pull/190).
- Models: `gemini-4-neon`, `gemini-4-hydrogen`, and `gemini-4-carbon`, each restricted to `low`, `medium`, and `high`. `gemini-4-carbon` ran only on the 3-task slice where the tool description stayed hidden.
- Arms:
  - `fixed-low`, `fixed-medium`, `fixed-high`: Freehand mode (`bash`, `context_edit`, resource meter without an `effort` field, no `set_effort` tool, and `view_image` omitted since no task used images).
  - `auto-low`, `auto-medium`, `auto-high`: same setup plus `set_effort` and `effort <level>` in every tool result meter, starting at the named thinking level.
- Execution: headless runs (`pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`) in fresh workspace copies (`1` repeat per cell across the six prompt and fixed-arm phases, and `2` repeats in the 48-run `fixed-low` vs. `fixed-high` calibration check).

### Tasks

Each task starts in a failing state and is verified by an external grading script:

1. `T1-bulk-config` (mechanical): transform non-frozen `configs/*.json` service descriptors and sort tags.
2. `T2-markdown-index` (mechanical): parse YAML frontmatter from `docs/*.md` and generate an exact `INDEX.md` summary.
3. `T3-tx-scheduler` (hard reasoning): fix `src/scheduler.mjs` to satisfy DAG (Directed Acyclic Graph) scheduling, priority, retry, and rollback invariants.
4. `T4-dst-schedule` (hard reasoning): fix `src/schedule.mjs` for deterministic DST (Daylight Saving Time) transitions and recurring intervals.
5. `T5-engine-and-rules` (multi-phase): fix operator precedence and short-circuiting in `src/expr.mjs` and migrate rule packs.
6. `T6-router-and-callers` (multi-phase): update wildcard specificity in `src/router.mjs` and migrate service callers.

### Prompt variants

Five prompt variants across six sequential trial phases (including the fixed-arm baseline phase) tested how much prompting models need to use `set_effort`:

- `descriptive` (`36` runs, 6 tasks × 2 models) and `hint` (`36` runs): minimal bullet descriptions led to almost no switching (`1/36` and `2/36` runs switched).
- `guided` (`36` runs, 6 tasks × 2 models): explicit per-tier routing rules triggered switches in `25/36` runs (`15/18` on `gemini-4-neon`, `10/18` on `gemini-4-hydrogen`).
- `freehand-hidden` (`18` runs on `T1`, `T4`, `T6` across 3 models): purpose placed only in `registerTool({ description })`.
  Because `pi-antigravity-acp-provider` bridges Pi tools as lazy-loaded MCP (Model Context Protocol) tools and only injects `{param: type}` signatures into the prompt, the tool purpose was omitted from the prompt.
  `gemini-4-neon` switched in `1/6` runs and `gemini-4-hydrogen` switched in `0/6`, whereas `gemini-4-carbon` switched in `4/6` runs (`T4: low -> medium -> low`, plus `high -> low` on `T1`, `T4`, and `T6`).
- `freehand-visible` (`12` runs on `T1`, `T4`, `T6` across `gemini-4-neon` and `gemini-4-hydrogen`): the one-sentence purpose sits directly in the system prompt bullet, matching `v0.3.0`.
  That lifted `gemini-4-neon` to `3/6` switches (`T4: low -> medium`, `T1: high -> low`, `T4: high -> medium`) and produced `gemini-4-hydrogen`'s only unguided switch (`T4: low -> medium`).

### Full-suite baseline vs. guided routing (6 tasks)

Totals across `T1` through `T6` (`6` runs per row, `1` trial per task):

| Model               | Condition / Arm        | Pass | LLM calls | Cum. input | Output (vs. `fixed-high`) | Reasoning (vs. `fixed-high`) | Wall time (vs. `fixed-high`) | Switches (runs / calls) |
| ------------------- | ---------------------- | ---: | --------: | ---------: | ------------------------: | ---------------------------: | ---------------------------: | ----------------------- |
| `gemini-4-neon`     | `fixed / fixed-low`    |  6/6 |        52 |  1,495,517 |          101,051 (-31.3%) |              62,777 (-29.1%) |              740.9s (-24.3%) | —                       |
| `gemini-4-neon`     | `fixed / fixed-medium` |  6/6 |        55 |  1,680,478 |          122,318 (-16.8%) |              77,410 (-12.5%) |              879.5s (-10.1%) | —                       |
| `gemini-4-neon`     | `fixed / fixed-high`   |  6/6 |        59 |  1,979,251 |            147,073 (0.0%) |                88,506 (0.0%) |                978.6s (0.0%) | —                       |
| `gemini-4-neon`     | `guided / auto-low`    |  6/6 |        52 |  1,331,233 |          113,057 (-23.1%) |              71,990 (-18.7%) |              781.2s (-20.2%) | 3/6 (6)                 |
| `gemini-4-neon`     | `guided / auto-medium` |  6/6 |        52 |  1,305,661 |          106,117 (-27.8%) |              66,270 (-25.1%) |              751.8s (-23.2%) | 6/6 (6)                 |
| `gemini-4-neon`     | `guided / auto-high`   |  6/6 |        53 |  1,325,229 |          101,636 (-30.9%) |              64,926 (-26.6%) |              722.8s (-26.1%) | 6/6 (7)                 |
| `gemini-4-hydrogen` | `fixed / fixed-low`    |  6/6 |        45 |  1,079,562 |           71,106 (-37.6%) |              36,984 (-49.8%) |              348.8s (-35.4%) | —                       |
| `gemini-4-hydrogen` | `fixed / fixed-medium` |  5/6 |        51 |  1,380,424 |           104,671 (-8.1%) |               67,373 (-8.6%) |              467.6s (-13.5%) | —                       |
| `gemini-4-hydrogen` | `fixed / fixed-high`   |  6/6 |        55 |  1,635,002 |            113,861 (0.0%) |                73,698 (0.0%) |                540.3s (0.0%) | —                       |
| `gemini-4-hydrogen` | `guided / auto-low`    |  6/6 |        51 |  1,214,214 |           83,589 (-26.6%) |              48,592 (-34.1%) |              395.9s (-26.7%) | 2/6 (4)                 |
| `gemini-4-hydrogen` | `guided / auto-medium` |  6/6 |        52 |  1,379,275 |           96,812 (-15.0%) |              60,403 (-18.0%) |              423.7s (-21.6%) | 2/6 (2)                 |
| `gemini-4-hydrogen` | `guided / auto-high`   |  6/6 |        57 |  1,345,610 |           98,781 (-13.2%) |              60,993 (-17.2%) |              437.1s (-19.1%) | 6/6 (7)                 |

The single failure across all `222` runs was `gemini-4-hydrogen` `fixed-medium` on `T2-markdown-index` (a formatting newline mismatch in `INDEX.md`).

### Prompt visibility comparison (3 tasks: `T1`, `T4`, `T6`)

Totals across `T1-bulk-config`, `T4-dst-schedule`, and `T6-router-and-callers` (`3` runs per row):

| Model               | Condition / Arm                | Pass | LLM calls | Cum. input | Output (vs. `fixed-high`) | Reasoning (vs. `fixed-high`) | Wall time (vs. `fixed-high`) | Switches                                    |
| ------------------- | ------------------------------ | ---: | --------: | ---------: | ------------------------: | ---------------------------: | ---------------------------: | ------------------------------------------- |
| `gemini-4-neon`     | `fixed / fixed-low`            |  3/3 |        24 |    676,346 |           49,712 (-33.8%) |              29,135 (-32.6%) |              345.1s (-27.9%) | —                                           |
| `gemini-4-neon`     | `fixed / fixed-high`           |  3/3 |        29 |    971,703 |             75,146 (0.0%) |                43,256 (0.0%) |                478.9s (0.0%) | —                                           |
| `gemini-4-neon`     | `freehand-hidden / auto-low`   |  3/3 |        24 |    672,537 |           54,780 (-27.1%) |              31,774 (-26.5%) |              381.4s (-20.4%) | none                                        |
| `gemini-4-neon`     | `freehand-hidden / auto-high`  |  3/3 |        24 |    731,140 |            73,624 (-2.0%) |               42,517 (-1.7%) |               474.1s (-1.0%) | `T1: high->low`                             |
| `gemini-4-neon`     | `freehand-visible / auto-low`  |  3/3 |        21 |    524,393 |           52,666 (-29.9%) |              31,865 (-26.3%) |              359.6s (-24.9%) | `T4: low->medium`                           |
| `gemini-4-neon`     | `freehand-visible / auto-high` |  3/3 |        25 |    734,558 |           57,124 (-24.0%) |              36,417 (-15.8%) |              388.4s (-18.9%) | `T1: high->low`, `T4: high->medium`         |
| `gemini-4-neon`     | `guided / auto-low`            |  3/3 |        23 |    561,176 |           53,829 (-28.4%) |              34,289 (-20.7%) |              368.7s (-23.0%) | `T4: low->medium->low`                      |
| `gemini-4-neon`     | `guided / auto-high`           |  3/3 |        25 |    606,890 |           48,626 (-35.3%) |              29,570 (-31.6%) |              340.5s (-28.9%) | `T1,T4,T6: high->low`                       |
| `gemini-4-hydrogen` | `fixed / fixed-low`            |  3/3 |        23 |    565,351 |           36,691 (-39.1%) |              18,220 (-53.0%) |              175.3s (-35.5%) | —                                           |
| `gemini-4-hydrogen` | `fixed / fixed-high`           |  3/3 |        28 |    827,208 |             60,252 (0.0%) |                38,732 (0.0%) |                271.6s (0.0%) | —                                           |
| `gemini-4-hydrogen` | `freehand-hidden / auto-low`   |  3/3 |        23 |    536,926 |           31,310 (-48.0%) |              14,352 (-62.9%) |              159.8s (-41.2%) | none                                        |
| `gemini-4-hydrogen` | `freehand-hidden / auto-high`  |  3/3 |        26 |    779,024 |            57,260 (-5.0%) |              31,741 (-18.0%) |              228.9s (-15.7%) | none                                        |
| `gemini-4-hydrogen` | `freehand-visible / auto-low`  |  3/3 |        24 |    539,049 |           34,454 (-42.8%) |              17,596 (-54.6%) |              175.4s (-35.4%) | `T4: low->medium`                           |
| `gemini-4-hydrogen` | `freehand-visible / auto-high` |  3/3 |        26 |    822,901 |            57,686 (-4.3%) |               36,445 (-5.9%) |               256.9s (-5.4%) | none                                        |
| `gemini-4-hydrogen` | `guided / auto-low`            |  3/3 |        25 |    609,514 |           46,028 (-23.6%) |              27,456 (-29.1%) |              204.8s (-24.6%) | `T4: low->medium->low`                      |
| `gemini-4-hydrogen` | `guided / auto-high`           |  3/3 |        29 |    682,449 |           47,818 (-20.6%) |              29,559 (-23.7%) |              209.9s (-22.7%) | `T1,T6: high->low`, `T4: high->medium->low` |
| `gemini-4-carbon`   | `freehand-hidden / auto-low`   |  3/3 |        25 |    793,804 |                    66,554 |                       47,276 |                       738.7s | `T4: low->medium->low`                      |
| `gemini-4-carbon`   | `freehand-hidden / auto-high`  |  3/3 |        23 |    606,849 |                    52,199 |                       34,402 |                       593.9s | `T1,T4,T6: high->low`                       |

### Observations

- Putting the one-sentence purpose in the system prompt rather than only in `registerTool({ description })` is required for providers like `pi-antigravity-acp-provider` that omit tool descriptions from lazy-loaded MCP stubs.
- On `freehand-visible / auto-low`, `gemini-4-neon` matched `guided / auto-low` on latency (`359.6s` vs. `368.7s`) and used fewer cumulative input tokens (`524,393` vs. `561,176`) and LLM calls (`21` vs. `23`) without prescriptive rules.
- Capable models separated from weaker ones on self-directed routing.
  `gemini-4-carbon` switched on all three tested tasks in `auto-high` (and on `T4` in `auto-low`) even when the tool description was hidden.
  Once the purpose was visible, `gemini-4-neon` adapted on `T1-bulk-config` (`high -> low`) and `T4-dst-schedule` (`low -> medium` and `high -> medium`).
  `gemini-4-hydrogen` escalated from `low` on `T4-dst-schedule`, but needed explicit guidance to step down from `high`.
- `set_effort` is off by default (`effortControl: false`), so users running at a low fixed thinking level do not pay tokens for an extra tool description unless they opt in.
  In testing, `fixed-low` passed `12/12` in the fixed-arm phase and `24/24` in the 48-run calibration check.

### Scope and limitations

- Each cell in the six prompt and fixed-arm phases had a single repeat, while the 48-run calibration check used `2` repeats.
  `freehand-hidden` and `freehand-visible` covered a 3-task slice (`T1`, `T4`, `T6`), and `gemini-4-carbon` ran only on `freehand-hidden` with no `fixed-high` baseline.
- All 6 tasks remained solvable at `low` thinking level, so the measured benefit is fewer output and reasoning tokens and faster completion relative to starting at `medium` or `high`, rather than pass-rate separation from escalating on tasks that fail at `low`.
