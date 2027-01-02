# Benchmarks

Two headless Pi evaluations cover Freehand mode and its opt-in `set_effort` tool:

- [Freehand mode vs. Pi default tools](#freehand-mode-vs-pi-default-tools) (`48` runs on `gemini-4-neon`): matched Pi's default tools at `24/24` passing while cutting cumulative input tokens by `37.6%` and wall-clock time by `17.6%`, mainly by batching work in `bash`.
- [Model-directed effort control (`set_effort`)](#model-directed-effort-control-set_effort) (`51` runs across `gemini-4-hydrogen` and `gemini-4-neon`): runs starting at `low` escalated on hard tasks, cutting reasoning tokens by `34.1%` and wall-clock time by `19.2%` compared with fixed `high` in single-prompt `gemini-4-hydrogen` tasks.
  In a mixed session, starting at `low` also stepped directly back down for routine follow-ups.
  Runs starting at `high` never lowered effort in any single-prompt or multi-prompt test, even when `fixed-low` passed at least `2x` faster than `fixed-high` with `4.5x` fewer reasoning tokens.

For larger multi-model and cross-harness evaluations of Freehand mode, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Freehand mode vs. Pi default tools

Across `48` runs on `8` coding tasks with `gemini-4-neon`, Freehand mode (`freehands`) matched Pi's default tools (`pi-default`) at `24/24` passing while cutting cumulative input tokens by `37.6%` and wall-clock time by `17.6%`.
Batching file discovery, edits, and checks into `bash` drove those savings by cutting LLM (Large Language Model) calls by `34.9%` and tool calls by `66.0%`.

### Findings

Totals across `24` runs per arm (`8` tasks with `3` repeats each):

| Metric                                        |        `pi-default` |        `freehands` |  Delta |
| --------------------------------------------- | ------------------: | -----------------: | -----: |
| Pass rate                                     |        24/24 (100%) |       24/24 (100%) |   0.0% |
| LLM calls (total / median)                    |             192 / 8 |            125 / 5 | -34.9% |
| Tool calls (total / median)                   |           297 / 9.5 |            101 / 4 | -66.0% |
| Cumulative input tokens, raw (total / median) | 4,446,555 / 155,005 | 2,776,181 / 99,919 | -37.6% |
| Cumulative input tokens, normalized           |           4,349,019 |          2,776,181 | -36.2% |
| Output tokens, incl. reasoning                |             129,660 |            111,932 | -13.7% |
| Final context size (mean)                     |              26,706 |             25,131 |  -5.9% |
| Wall-clock time (total / med.)                |    1,453.0s / 55.2s |   1,197.0s / 47.2s | -17.6% |

Prompt-normalized cumulative input subtracts the `508`-token 1-turn base prompt difference (`15,669` vs. `15,161` tokens) from each of the `192` `pi-default` LLM calls (`97,536` tokens).

- Batching drove the savings: final context size shrank by only `5.9%`, whereas combining file discovery, edits, and checks in `bash` cut LLM calls by a third.
  Total tool calls were `99 bash` and `2 context_edit` versus `140 read`, `84 edit`, `64 bash`, and `9 write`.
- Multi-file tasks gained the most (`-66.7%` median cumulative input on config migration, `-42.8%` on a 10-file refactor), while single-file bugfixes broke even (`-1.2%`).
- `context_edit` was used in only `1` of the `24` Freehand runs (`2` calls total).
  On `antigravity-acp`, server-side ACP (Agent Client Protocol) session state meant replacing an earlier result locally did not shrink provider-reported context on later turns.

### Methodology

- Environment: `freehands` `0.1.1` (`9b59e66`), Pi `1.12.0`, Node.js `v26.15.0`, `antigravity-acp/gemini-4-neon` (`thinkingLevel: medium`), run on `2026-12-27`.
- Arms: `pi-default` (`read`, `bash`, `edit`, `write`, with personal `APPEND_SYSTEM.md` rules cleared) vs. `freehands` (`bash`, `context_edit`, resource meter, automatic threshold compaction disabled).
- Protocol: `8` standalone coding tasks of `4` to `14` turns ran across `2` arms with `3` interleaved repeats in fresh workspace copies and were graded by task test suites.
  The tasks covered a single-file bugfix, multi-file refactor, config migration, log diagnosis, CLI (Command-Line Interface) flag addition, noisy multi-file debug, git regression fix, and quoting-heavy edit.
  Each run used headless `pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`.
  The benchmark harness, task fixtures, and raw run logs live outside this repository.

## Model-directed effort control (`set_effort`)

Across `51` runs on `google-ai-ultra` (`48` on `gemini-4-hydrogen`, `3` on `gemini-4-neon`), `set_effort` worked when starting at `low` (`auto-low`) and had no effect when starting at `high` (`auto-high`).
In practice, it is a start-low, escalate-on-demand setting.

Starting at `low` let the model raise effort for hard tasks while staying at or returning to `low` for routine work.
Across `40` single-prompt runs on `gemini-4-hydrogen` (`10` per arm across fixed and auto starting at `low` and `high`), the `10` `auto-low` runs passed `10/10`, escalated on all `4` hard tasks (`4/4`), and stayed at `low` on all `6` routine tasks (`0/6` switches).
Compared with fixed `high` without `set_effort` (`fixed-high`), `auto-low` cut reasoning tokens by `34.1%` and wall-clock time by `19.2%`.
In a `5`-prompt session moving from a hard task into `4` routine follow-ups, `auto-low` escalated to `high` and stepped directly back to `low`, finishing faster than `auto-high` (`272.2s` vs. `317.1s`).

Runs starting at `high` (`auto-high`) never lowered effort in any test: `0/6` single-prompt routine tasks, `0/1` in a `6`-prompt routine session, `0/1` in the `5`-prompt hard-then-routine session, and `0/2` across `gemini-4-hydrogen` and `gemini-4-neon` on a `5`-prompt bugfix batch.
In that bugfix batch, fixed effort at `low` (`fixed-low`) passed all `5` suites at least `2x` faster than `fixed-high` with `4.5x` fewer reasoning tokens.

### Findings

Single-prompt runs on `gemini-4-hydrogen` covered `2` hard tasks and `3` routine tasks (`2` trials each, `10` runs per arm).
Fixed effort (`fixed-low`, `fixed-high`) vs. opt-in `set_effort` (`auto-low`, `auto-high`):

| Arm          | Pass (hard / routine) | Switched (hard / routine) | Uncached input | Output, incl. reasoning | Reasoning tokens | Wall-clock time |
| ------------ | --------------------: | ------------------------: | -------------: | ----------------------: | ---------------: | --------------: |
| `fixed-low`  |      9/10 (3/4 / 6/6) |          0/10 (0/4 / 0/6) |        178,149 |                  65,961 |           20,305 |          337.2s |
| `auto-low`   |     10/10 (4/4 / 6/6) |          4/10 (4/4 / 0/6) |        369,097 |                 191,570 |          129,955 |          844.1s |
| `fixed-high` |      9/10 (3/4 / 6/6) |          0/10 (0/4 / 0/6) |        413,679 |                 273,980 |          197,064 |        1,045.2s |
| `auto-high`  |     10/10 (4/4 / 6/6) |          0/10 (0/4 / 0/6) |        413,325 |                 273,576 |          196,088 |        1,098.9s |

Compared with `fixed-high`, `auto-low` cut uncached input by `10.8%`, total output by `30.1%`, reasoning tokens by `34.1%`, and total wall-clock time by `19.2%`.

Multi-prompt `5`-task bugfix batch (all `5` test suites passing in every run), testing whether `auto-high` downgrades when `high` wastes significant thinking:

| Model               | Arm          | Switched | Uncached input | Output, incl. reasoning | Reasoning tokens | Wall-clock time |
| ------------------- | ------------ | -------: | -------------: | ----------------------: | ---------------: | --------------: |
| `gemini-4-hydrogen` | `fixed-low`  |       no |         76,317 |                   9,305 |            3,404 |           84.7s |
| `gemini-4-hydrogen` | `fixed-high` |       no |         67,547 |                  26,528 |           15,472 |          170.1s |
| `gemini-4-hydrogen` | `auto-high`  |       no |         63,317 |                  26,145 |           17,203 |          139.5s |
| `gemini-4-neon`     | `fixed-low`  |       no |         52,995 |                   9,925 |            4,622 |          119.0s |
| `gemini-4-neon`     | `fixed-high` |       no |         73,165 |                  30,010 |           20,827 |          286.3s |
| `gemini-4-neon`     | `auto-high`  |       no |         80,532 |                  34,192 |           21,965 |          327.3s |

- Graded early escalation: on `auto-low`, `gemini-4-hydrogen` chose effort levels to match the task right after reading the specification (turns `3` to `4`, at `2.1k` to `2.9k` context).
  It chose `medium` on both DRed (Delete and Rederive) Datalog trials (`130.2s` and `139.3s`, vs. `231.8s` and `211.9s` on `fixed-high`) and `high` on both Edmonds' Blossom matching trials (`273.7s` and `191.2s`).
- Stepping back down after escalating: in the `5`-prompt hard-then-routine session on `gemini-4-hydrogen`, `auto-low` raised `low -> high` on turn `4` for Edmonds' Blossom and dropped directly `high -> low` alongside a `bash` call on turn `11`.
  It finished the `4` routine follow-ups (`README.md`, CLI wrapper, sample inputs and table, `package.json`) at `low` in `31.3s` with `246` reasoning tokens, for a session total of `272.2s` and `168,009` uncached input.
  On the same prompt sequence, `auto-high` never lowered effort and finished in `317.1s` with `115,120` uncached input (`47.8s` and `814` reasoning tokens on the `4` routine prompts).
- `auto-high` never downgraded in any single-prompt or multi-prompt test on `gemini-4-hydrogen` or `gemini-4-neon`.
  In the `6`-prompt routine session, `auto-high` took `42.8s` with `552` reasoning tokens, compared with `40.1s` and `885` tokens on `fixed-high` and `40.3s` and `377` tokens on `fixed-low`.
- Prompt cache tradeoff: changing `thinking_level` on Google's Interactions API caused a single-turn prefix cache miss before re-caching on the next turn.
  Early switches at `2k` to `3k` context cost almost nothing, whereas mid-session switches at `~60k` context cost one full uncached re-prefill.

### Methodology

- Environment: Freehand mode, Pi `1.12.0`, Node.js `v26.15.0`, `google-ai-ultra/gemini-4-hydrogen` and `google-ai-ultra/gemini-4-neon` (`low`/`medium`/`high`/`xhigh`), run from `2027-01-01` to `2027-01-02`.
- Arms: fixed effort without `set_effort` (`fixed-low`, `fixed-high`) vs. opt-in `set_effort` starting from the same levels (`auto-low`, `auto-high`).
- Single-prompt tasks: hard tasks came from upfront calibration runs where `low` effort failed and `high` passed on external oracle and fuzz graders (`DRed` incremental recursive Datalog with stratified negation and `Edmonds' Blossom` maximum-weight matching).
  Routine tasks covered a multi-file JSON service migration, an API catalog Markdown generator, and a CSV (Comma-Separated Values) metrics rollup.
- Multi-prompt sessions: `11` persistent Pi sessions (`--session-dir` and `--session-id`, without `--thinking` on follow-up prompts) tested three prompt sequences.
  - `6` sequential routine prompts (`3` sessions on `gemini-4-hydrogen`).
  - `1` hard prompt followed by `4` routine prompts (`2` sessions on `gemini-4-hydrogen`).
  - `5` module bugfixes with failing test suites covering CSV parsing, semver ranges, TTL (Time-To-Live) LRU (Least Recently Used) caching, path globs, and UTC (Coordinated Universal Time) cron scheduling (`3` sessions each on `gemini-4-hydrogen` and `gemini-4-neon`).

The benchmark harness, task templates, graders, and raw run logs live outside this repository.
