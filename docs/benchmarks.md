# Benchmarks

In the first headless Pi evaluation across `48` runs, Freehand mode cut cumulative input tokens by `37.6%` compared with Pi's default tools.
In the second evaluation across `222` runs of model-directed `set_effort` routing, every tested task passed at the `low` thinking level, so `set_effort` stays opt-in.

For larger multi-model and cross-harness evaluations, see [microsoft/FreeHand](https://github.com/microsoft/FreeHand) and the [Freehand paper](https://arxiv.org/abs/2612.02442).

## Freehand mode vs. Pi default tools

### Findings

Freehand mode matched Pi's default toolset at `24/24` passing across `48` runs on `8` coding tasks with `gemini-4-neon`.
It cut LLM (Large Language Model) calls by `34.9%`, tool calls by `66.0%`, and cumulative input tokens by `37.6%`.
Pi's default toolset is `read`, `bash`, `edit`, and `write`.

| Metric                         |        `pi-default` |        `freehands` |  Delta |
| ------------------------------ | ------------------: | -----------------: | -----: |
| Pass rate                      |        24/24 (100%) |       24/24 (100%) |   0.0% |
| LLM calls (total / median)     |             192 / 8 |            125 / 5 | -34.9% |
| Tool calls (total / median)    |           297 / 9.5 |            101 / 4 | -66.0% |
| Cumulative input tokens, raw   | 4,446,555 / 155,005 | 2,776,181 / 99,919 | -37.6% |
| Cumulative input, normalized   |           4,349,019 |          2,776,181 | -36.2% |
| Output tokens, incl. reasoning |             129,660 |            111,932 | -13.7% |
| Final context size (mean)      |              26,706 |             25,131 |  -5.9% |
| Wall-clock time (total / med.) |    1,453.0s / 55.2s |   1,197.0s / 47.2s | -17.6% |

- Batching drove the savings: final context size shrank by only `5.9%`, whereas combining file discovery, edits, and checks in `bash` cut LLM calls by a third.
  Total tool calls were `99 bash` and `2 context_edit` versus `140 read`, `84 edit`, `64 bash`, and `9 write`.
- Multi-file tasks gained the most (`-66.7%` median cumulative input on config migration, `-42.8%` on a 10-file refactor), while single-file bugfixes broke even (`-1.2%`).
- `context_edit` was used in only `1` of the `24` Freehand runs (`2` calls total).
  On `antigravity-acp`, server-side ACP (Agent Client Protocol) session state meant replacing an earlier result locally did not shrink provider-reported context on later turns.

### Methodology

- Environment: `freehands` `0.1.1` (`9b59e66`), Pi `1.12.0`, Node.js `v26.15.0`, `antigravity-acp/gemini-4-neon` (`thinkingLevel: medium`), run on `2026-12-27`.
- Arms: `pi-default` (`read`, `bash`, `edit`, `write`, with personal `APPEND_SYSTEM.md` rules cleared) vs. `freehands` (`bash`, `context_edit`, resource meter, automatic compaction disabled).
- Protocol: `8` standalone coding tasks of `4` to `14` turns ran across `2` arms with `3` interleaved repeats in fresh workspace copies and were graded by task test suites.
  The tasks covered a single-file bugfix, multi-file refactor, config migration, log diagnosis, CLI (Command-Line Interface) flag addition, noisy multi-file debug, git regression fix, and quoting-heavy edit.
  Each run used headless `pi --no-session --no-extensions --no-skills --no-prompt-templates --no-themes --no-context-files --mode json -p ...`.
- Normalization: prompt-normalized input subtracts the `508`-token 1-turn base prompt difference (`15,669` vs. `15,161` tokens) from each of the `192` `pi-default` LLM calls (`97,536` tokens).

## Model-directed effort control (`set_effort`)

### Findings

`set_effort` ships off by default (`effortControl: false`) because every tested task remained solvable at the `low` thinking level across `222` runs.
All `36/36` fixed `low` runs passed (`12` single-repeat baseline runs and `24` two-repeat calibration runs).
Overall, `221/222` runs passed, with one fixed `medium` formatting mismatch on `gemini-4-hydrogen`.

Placing a one-sentence purpose for `set_effort` in the system prompt let `gemini-4-neon` adjust its own thinking level without guided rules.
On a 3-task slice covering config transform, DST (Daylight Saving Time) scheduling, and wildcard routing, `gemini-4-neon` passed `3/3` from both `high` and `low` starting levels and matched guided rules when starting from `low`:

| Model             | Condition / Starting level  | Pass | LLM calls | Cum. input | Output (vs. fixed `high`) | Reasoning (vs. fixed `high`) | Wall time (vs. fixed `high`) | Switches                                 |
| ----------------- | --------------------------- | ---: | --------: | ---------: | ------------------------: | ---------------------------: | ---------------------------: | ---------------------------------------- |
| `gemini-4-neon`   | Fixed `low`                 |  3/3 |        24 |    676,346 |           49,712 (-33.8%) |              29,135 (-32.6%) |              345.1s (-27.9%) | —                                        |
| `gemini-4-neon`   | Fixed `high`                |  3/3 |        29 |    971,703 |             75,146 (0.0%) |                43,256 (0.0%) |                478.9s (0.0%) | —                                        |
| `gemini-4-neon`   | Visible purpose / `low`     |  3/3 |        21 |    524,393 |           52,666 (-29.9%) |              31,865 (-26.3%) |              359.6s (-24.9%) | DST: `low->medium`                       |
| `gemini-4-neon`   | Visible purpose / `high`    |  3/3 |        25 |    734,558 |           57,124 (-24.0%) |              36,417 (-15.8%) |              388.4s (-18.9%) | config: `high->low`, DST: `high->medium` |
| `gemini-4-neon`   | Guided rules / `low`        |  3/3 |        23 |    561,176 |           53,829 (-28.4%) |              34,289 (-20.7%) |              368.7s (-23.0%) | DST: `low->medium->low`                  |
| `gemini-4-neon`   | Guided rules / `high`       |  3/3 |        25 |    606,890 |           48,626 (-35.3%) |              29,570 (-31.6%) |              340.5s (-28.9%) | config, DST, router: `high->low`         |
| `gemini-4-carbon` | Hidden description / `low`  |  3/3 |        25 |    793,804 |                    66,554 |                       47,276 |                       738.7s | DST: `low->medium->low`                  |
| `gemini-4-carbon` | Hidden description / `high` |  3/3 |        23 |    606,849 |                    52,199 |                       34,402 |                       593.9s | config, DST, router: `high->low`         |

- Lazy MCP providers hide tool descriptions unless the purpose sits in the system prompt.
  `pi-antigravity-acp-provider` bridges Pi tools as lazy-loaded MCP (Model Context Protocol) tools and injects only `{param: type}` signatures, hiding `registerTool({ description })`.
  Moving the one-sentence purpose into `buildSystemPrompt` let `gemini-4-neon` match guided rules from `low` on latency (`359.6s` vs. `368.7s`) with fewer cumulative input tokens (`524,393` vs. `561,176`).
- Self-routing tracked model capability.
  `gemini-4-carbon` routed in `4/6` runs even when the tool description was hidden.
  `gemini-4-neon` rose from `1/6` with a hidden description to `3/6` with a visible purpose, and reached `15/18` across the full 6-task suite under guided rules.
  `gemini-4-hydrogen` rarely switched without guided rules (`1/6` with a visible purpose, `0/42` without a visible purpose) and switched in `10/18` runs under guided rules.

### Methodology

- Environment: `freehands` `0.2.2` (`a52438b`) with prototype `set_effort` and `effort <level>` meter field (shipped in `0.3.0`), Pi `1.12.0`, Node.js `v26.15.0`, `antigravity-acp` patched to apply `pi.setThinkingLevel()` on parked tool continuations ([`zacbemis/pi-antigravity-acp-provider#190`](https://github.com/zacbemis/pi-antigravity-acp-provider/pull/190)), run on `2026-12-29`.
- Models and tasks: `gemini-4-neon`, `gemini-4-hydrogen`, and `gemini-4-carbon` (restricted to `low`, `medium`, `high`) across `6` tasks starting in a failing state (`2` mechanical, `2` hard-reasoning, `2` multi-phase) graded by external scripts.
- Design (`222` runs): `48` calibration runs tested fixed `low` vs. fixed `high` with `2` repeats across `6` tasks × `2` models, and `174` single-repeat headless runs covered six prompt conditions:
  - `36` fixed `low`/`medium`/`high` baseline runs
  - `36` minimal stub runs (tool name only in the system prompt)
  - `36` short hint runs (generic effort hint in the system prompt)
  - `36` guided rules runs (per-tier rules in the system prompt)
  - `18` hidden-description runs (`registerTool` description only) on the 3-task slice across all `3` models
  - `12` visible-purpose runs (one-sentence purpose in the system prompt) on the 3-task slice across `gemini-4-neon` and `gemini-4-hydrogen`
- Coverage limit: `gemini-4-carbon` was tested only on the 3-task hidden-description slice without a fixed `high` baseline.
- Gain interpretation: because all tasks passed at `low`, measured gains reflect output/reasoning token and latency savings relative to starting higher rather than pass-rate recovery.
