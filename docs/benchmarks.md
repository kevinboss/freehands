# Benchmarks

In a headless Pi evaluation across `48` runs on `8` coding tasks with `gemini-4-neon`, Freehand mode (`freehands`) matched Pi's default tools (`pi-default`) at `24/24` passing while cutting cumulative input tokens by `37.6%`.

For larger multi-model and cross-harness evaluations, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Findings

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

## Methodology

- Environment: `freehands` `0.1.1` (`9b59e66`), Pi `1.12.0`, Node.js `v26.15.0`, `antigravity-acp/gemini-4-neon` (`thinkingLevel: medium`), run on `2026-12-27`.
- Arms: `pi-default` (`read`, `bash`, `edit`, `write`, with personal `APPEND_SYSTEM.md` rules cleared) vs. `freehands` (`bash`, `context_edit`, resource meter, automatic threshold compaction disabled).
- Protocol: `8` standalone coding tasks of `4` to `14` turns ran across `2` arms with `3` interleaved repeats in fresh workspace copies and were graded by task test suites.
  The tasks covered a single-file bugfix, multi-file refactor, config migration, log diagnosis, CLI (Command-Line Interface) flag addition, noisy multi-file debug, git regression fix, and quoting-heavy edit.
  Each run used headless `pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`.
  The benchmark harness, task fixtures, and raw run logs live outside this repository.
