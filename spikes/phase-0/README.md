# Phase 0 spike (disposable)

Headless experiments for [Phase 0](../../docs/PLAN.md) of the plan. This is not product code. It covers [0.1 and 0.2](RESULTS.md), [0.2b](RESULTS-0.2b.md), [0.3](RESULTS-0.3.md) and [0.4](RESULTS-0.4.md), within the limits stated in each report. The last one also has the matrix for the whole phase.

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
node run-0.3.mjs                              0.3, same options
node run-0.4.mjs --lead codex --repeat 3      0.4, both agents always take part
node show.mjs <report.json>                    evidence recorded in a report
```

`run-0.2b.mjs` temporarily adds synthetic hooks, settings and memories to the isolated provider homes. It also marks those homes, copied executables and scratch projects as Low integrity, and that label stays. Never point `SPIKE_WORK` at your normal configuration.

`SPIKE_CLAUDE_MODEL` and `SPIKE_CODEX_MODEL` select a model. Markers are random, never printed, and appear in reports only as short hashes. The `control` scenario turns persistence on and must find its marker; otherwise a clean disk scan proves nothing.

Run 0.3 and 0.4 one after the other: both plant a temporary note in the isolated Codex memory. Codex tests use the plan's limits; `run-0.4.mjs` prints the percentage before and after, and refuses to start at 90% or more.

## Status

All five tests have run. The [proposed decision](RESULTS-0.4.md#phase-0-matrix) needs independent review and the owner's approval before the Phase 0 gate closes.
