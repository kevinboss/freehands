# Benchmarks

Two headless Pi evaluations cover Freehand mode and its opt-in `set_effort` tool:

- [Freehand mode vs. Pi default tools](#freehand-mode-vs-pi-default-tools): `48` runs on `gemini-4-neon`.
- [Model-directed effort control (`set_effort`)](#model-directed-effort-control-set_effort): `68` runs across `gemini-4-hydrogen` and `gemini-helium`.

For larger multi-model and cross-harness evaluations of Freehand mode, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Freehand mode vs. Pi default tools

Across `48` runs on `8` coding tasks with `gemini-4-neon`, Freehand mode (`freehands`) matched Pi's default tools (`pi-default`) at `24/24` passing while cutting cumulative input tokens by `37.6%`.

### Findings

Compared with `pi-default`, `freehands` cut LLM (Large Language Model) calls by `34.9%`, tool calls by `66.0%`, output tokens by `13.7%`, and wall-clock time by `17.6%`:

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

The `68`-run evaluation on `google-ai-ultra` tested `set_effort` across `gemini-4-hydrogen` and `gemini-helium`.
In single-prompt `gemini-4-hydrogen` tasks, starting at `low` with `set_effort` enabled matched `high`-effort pass rates while cutting reasoning tokens by `34.1%` and wall-clock time by `19.2%`.
Starting at `high` never lowered effort on routine work, and `gemini-helium` never called `set_effort`.

### Findings

Single-prompt `gemini-4-hydrogen` runs covered `2` hard tasks and `3` routine tasks (`2` trials each, `10` runs per arm).
The table compares fixed effort without `set_effort` (`fixed-low`, `fixed-high`) against opt-in `set_effort` starting from the same levels (`auto-low`, `auto-high`):

| Arm          | Pass (hard / routine) | Switched (hard / routine) | Uncached input | Output, incl. reasoning | Reasoning tokens | Wall-clock time |
| ------------ | --------------------: | ------------------------: | -------------: | ----------------------: | ---------------: | --------------: |
| `fixed-low`  |      9/10 (3/4 / 6/6) |          0/10 (0/4 / 0/6) |        178,149 |                  65,961 |           20,305 |          337.2s |
| `auto-low`   |     10/10 (4/4 / 6/6) |          4/10 (4/4 / 0/6) |        369,097 |                 191,570 |          129,955 |          844.1s |
| `fixed-high` |      9/10 (3/4 / 6/6) |          0/10 (0/4 / 0/6) |        413,679 |                 273,980 |          197,064 |        1,045.2s |
| `auto-high`  |     10/10 (4/4 / 6/6) |          0/10 (0/4 / 0/6) |        413,325 |                 273,576 |          196,088 |        1,098.9s |

Compared with `fixed-high`, `auto-low` cut uncached input by `10.8%`, total output by `30.1%`, reasoning tokens by `34.1%`, and total wall-clock time by `19.2%`.

- Graded early escalation: on `auto-low`, `gemini-4-hydrogen` chose effort levels to match the task right after reading the specification (turns `3` to `4`, at `2.1k` to `2.9k` context).
  It chose `medium` on both DRed (Delete and Rederive) Datalog trials (`130.2s` and `139.3s`, vs. `231.8s` and `211.9s` on `fixed-high`) and `high` on both Edmonds' Blossom matching trials (`273.7s` and `191.2s`).
- Starting high on routine tasks: `auto-high` never downgraded on single-prompt routine tasks (`0/6`) or in a `6`-prompt routine session (`0/1`, `42.8s` and `552` reasoning tokens).
  On those `6` sequential routine prompts, `fixed-high` already kept thinking short (`40.1s` and `885` reasoning tokens, vs. `40.3s` and `377` at `fixed-low`), leaving little waste to recover.
- Stepping back down in a mixed session: in a `5`-prompt persistent session, `auto-low` ran the full cycle `low -> high -> medium -> low` and batched `set_effort(low)` with `bash` in the same turn.
  It solved Edmonds' Blossom first and then completed the `4` routine follow-up prompts (`README.md`, CLI wrapper, sample inputs and table, `package.json`) at `low` in `35.0s` total (`294.6s` across the full session).
- Model dependence: `gemini-helium` never called `set_effort` across `24` single-prompt runs (`0/24`), and all `24/24` passed.
  Those runs covered `3` hard and `3` routine tasks, with `12` starting at `minimal` with `set_effort` enabled (`auto-minimal`) and `12` starting at `high` (`auto-high`).
- Prompt cache tradeoff: changing `thinking_level` on Google's Interactions API caused a single-turn prefix cache miss before re-caching on the next turn.
  Early switches at `2k` to `3k` context cost almost nothing, whereas switching mid-session at `~70k` context cost one full uncached re-prefill per switch.

### Methodology

- Environment: Freehand mode (`set_effort` enabled on `auto-*` arms, disabled on `fixed-*` arms), Pi `1.12.0`, Node.js `v26.15.0`, `google-ai-ultra` (`gemini-4-hydrogen` with `low`/`medium`/`high`/`xhigh`, `gemini-helium` with `minimal`/`low`/`medium`/`high`/`xhigh`), run on `2027-01-01` to `2027-01-02`.
- Arms: on `gemini-4-hydrogen`, fixed effort without `set_effort` (`fixed-low`, `fixed-high`) vs. opt-in `set_effort` starting from the same levels (`auto-low`, `auto-high`).
  On `gemini-helium`, the arms were `auto-minimal` and `auto-high`.
- Tasks and grading: hard tasks were chosen from upfront calibration runs where low or minimal effort failed while `high` passed on external oracle and fuzz graders (`DRed` incremental recursive Datalog with stratified negation and `Edmonds' Blossom` maximum-weight matching on `gemini-4-hydrogen`, plus `Link-Cut Tree` on `gemini-helium`).
  Routine tasks covered a multi-file JSON service migration, an API catalog Markdown generator, and a CSV (Comma-Separated Values) metrics rollup.
- Multi-prompt sessions: `4` persistent Pi sessions on `gemini-4-hydrogen` (`--session-dir` and `--session-id`, without passing `--thinking` on follow-up prompts) tested two sequences.
  Three runs (`auto-high`, `fixed-high`, and `fixed-low`) ran `6` sequential routine prompts, and `1` run (`auto-low`) ran `1` hard prompt followed by `4` routine prompts.

The benchmark harness, task templates, graders, and raw run logs live outside this repository.
