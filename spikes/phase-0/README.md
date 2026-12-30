# Phase 0 spike (disposable)

Headless experiments for [Phase 0](../../docs/PLAN.md) of the plan. This is not product code. It covers [0.1 and 0.2](RESULTS.md) and [0.2b](RESULTS-0.2b.md), within the limits stated in each report. Checks 0.3 and 0.4 have not run.

Everything the spike generates (agent installs, provider configuration, scratch projects, reports) stays outside the repository, in `%LOCALAPPDATA%\dysonsphere-spike` or the folder set in `SPIKE_WORK`.

## Setup (Windows, PowerShell)

```powershell
$S="$env:LOCALAPPDATA\dysonsphere-spike"
mkdir -Force "$S\homes\claude","$S\homes\codex","$S\claude","$S\codex" | Out-Null
npm install --prefix "$S\claude" @anthropic-ai/claude-agent-sdk@0.3.358 zod
npm install --prefix "$S\codex" @openai/codex@0.180.0
$env:CLAUDE_CONFIG_DIR="$S\homes\claude"; claude auth login
$env:CODEX_HOME="$S\homes\codex"; & "$S\codex\node_modules\.bin\codex.cmd" login
```

The isolated folders need their own sign-in. Do not copy credentials from your normal configuration.

## Run

```text
node run.mjs                                  all scenarios, both agents
node run.mjs --agent codex --only main,crash  a subset
node run-0.2b.mjs                             0.2b, same options, about four minutes
node show.mjs <report.json>                    evidence recorded in a report
```

`run-0.2b.mjs` temporarily adds synthetic hooks, settings and memories to the isolated provider homes. It also marks those homes, copied executables and scratch projects as Low integrity, and that label stays. Never point `SPIKE_WORK` at your normal configuration.

`SPIKE_CLAUDE_MODEL` and `SPIKE_CODEX_MODEL` select a model. Markers are random, never printed, and appear in reports only as short hashes. The `control` scenario turns persistence on and must find its marker; otherwise a clean disk scan proves nothing.

## Next handoff: 0.3 and 0.4

The 0.2b decision is recorded in [RESULTS-0.2b.md](RESULTS-0.2b.md): no enforced write boundary; detection, warning and confirmed undo.

Then test **0.3** with visible bounded context through a selected earlier answer, current file state, no native-memory access, read-only tools and no new disk transcript; test all three exits, leakage in both directions, answer quality and cost. A disk-transcript fallback needs a separate design decision. Then test **0.4** with one synthesis, one writer and reviewers, and a fresh cross-agent restart using saved versus unsaved markers with native-memory reads and writes disabled. Do not treat the existing measurements as results for these checks.
