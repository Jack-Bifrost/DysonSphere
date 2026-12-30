# Phase 0 results: 0.1 and 0.2

> Run on 2026-12-30. For the later tests and the whole phase see the [matrix](RESULTS-0.4.md#phase-0-matrix). Findings apply to the versions and settings below.

**Outcome:** 0.1 and 0.2 passed for both agents, within the limits listed at the end.

## Setup

| | Claude Code | Codex |
|---|---|---|
| Interface | Agent SDK 0.3.358, CLI 2.1.358 | app-server 0.180.0 |
| Model | claude-haiku-5-5 | gpt-6.3-astra, low effort |
| Temporary session | `persistSession: false` | `thread/start` with `ephemeral: true` |
| Sign-in | Personal plan, separate sign-in | ChatGPT, separate sign-in |
| Hardened settings | no settings files, no external MCP, auto-memory off | memories, hooks, plugins and shell snapshots off |
| Permissions | `default`, host callback | `untrusted`, read-only sandbox, host approval |

Windows 11 x64, Node 22.17.0. Both agents used isolated configuration folders and scratch projects. The shared scenarios ran in two full passes. `main` gained two extra scans in the second; `nativeMemory` was rewritten for it. `defaults` ran once for Codex and twice for Claude, `memoryRead` once.

## 0.1 Multi-turn adapters and files

| Check | Claude | Codex |
|---|---|---|
| Turn two uses the marker, no host replay | Pass | Pass |
| Approved write, file survives the end | Pass | Pass |
| Denied write leaves no file | Pass | Pass |
| Interrupt during output, session still usable | Pass | Pass |
| 4 s deadline gives `timed_out`, session still usable | Pass | Pass |
| Killed process gives `failed`, never an answer | Pass | Pass |

## 0.2 Disk and native memory

| Marker found on disk | Claude | Codex |
|---|---|---|
| While the session is live | No | No |
| After explicit end | No | No |
| After a 5 s idle limit enforced by the host | No | No |
| After a crash | No | No |
| With provider defaults, after the end | No | No |
| **Control:** persistence on | Yes, transcript | Yes, transcript and two SQLite logs |

Fresh sessions after an explicit end and after a crash did not know the marker. No marker appeared in the user's normal `~/.claude` and `~/.codex` folders.

What remains after a temporary session:

- **Claude:** configuration, its backups, model and plugin caches. No session id was found.
- **Codex:** about ten SQLite databases, caches and a sandbox log. `logs_2.sqlite` keeps the thread id and technical events of temporary threads. Searches for phrases from the prompts found nothing there.
- **Both:** the files the agent was asked to write in the project.

Native memory:

- **Claude reads it even in a temporary session.** A fact planted in its memory folder was visible with auto-memory on and hidden with `autoMemoryEnabled: false`. Auto-memory is on by default.
- When asked to save a fact, both agents said they had no persistent memory, and nothing was written. **Corrected by [0.2b](RESULTS-0.2b.md):** this test used a minimal system prompt for Claude and an empty memory for Codex. With Claude's normal prompt, or existing Codex memories, both do write.
- With default settings Claude also loaded one MCP connector from the signed-in account, despite the empty configuration folder.

## Design consequences

1. Temporary sessions are feasible for both agents. After a crash there is no provider transcript to recover: any recovery needs DysonSphere's own record.
2. `persistSession: false` is not isolation. Adapters must also set settings sources, MCP servers and native memory explicitly. After these tests the owner decided that native memory may stay on in the product, provided it is stored outside the knowledge repository. Claude's `autoMemoryDirectory` setting can point it anywhere, so adapters must check the effective location. That check has not been built or tested.
3. The host must own turn status. Claude reports an interrupt as `error_during_execution`; a turn with a denied action ends as `completed` for both, so denials need their own field.
4. The idle limit belongs to the host.
5. Cleanup wording should say that conversation text was not found, not that no trace remains.

## Open question for 0.3

**Answered by [0.3](RESULTS-0.3.md):** a context package built by the host works, so neither a provider fork nor a temporary transcript is needed. The original question, from the installed types and schema: Claude's native fork needs a saved session, which `persistSession: false` rules out. Codex documents `thread/fork` as loading the thread from disk, and an ephemeral thread has no path. Side conversations may therefore need either a bounded context replay by the host, or a temporary transcript that DysonSphere deletes and accounts for.

## Limits

- The search covers plain text (UTF-8, UTF-16) and whole gzip or zstd files, in the isolated configuration, project and temporary folders. It does not cover memory, the page file, deleted disk blocks or other encodings.
- Two files could not be read during two scans: a plugin file that had just disappeared and a locked SQLite index (`-shm`).
- Hooks and external plugins were not configured, so only their absence was tested. Codex native memory was enabled but not tested with existing memories.
- Sessions were short, with no context compaction. Nothing here says what providers keep on their servers.
- File permissions were tested through approvals, not as a hard security boundary.
