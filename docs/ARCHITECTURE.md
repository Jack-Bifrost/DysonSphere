# Proposed architecture

> **Design status: draft.** This describes a target and explicit uncertainties, not implemented or proven security. [Plan](PLAN.md) Phase 0 tests the agent and session assumptions; [Knowledge](KNOWLEDGE.md) defines the portable data contract. The [README](../README.md) remains the product brief.

## Runtime shape

```text
React client ── typed local/remote API ── TypeScript/Node core
                                         ├─ session and Jam coordinator
                                         ├─ knowledge service ── Markdown + Git
                                         ├─ project registry ── user project folders
                                         ├─ operational store ── SQLite
                                         └─ agent adapters ── Claude Code / Codex processes
Desktop: Electron shell hosts the core.  Later: Docker hosts the same core.
```

The core owns product rules, process lifecycle, file access offered through its own tools, approvals and typed events. Electron owns windows, installation and the local bridge only; React renders state and requests actions. The remote client uses the same API after pairing. Do not put knowledge rules in the UI or require Electron APIs in the core. Version the API and migrate SQLite independently of the Markdown schema.

SQLite stores only operational state: registered projects, session retention settings and recovery metadata, reminders and action schedules when built, pairing records and bounded jobs. Managed conversation history, when retained, lives in a separate local store with its own deletion policy; it is not portable knowledge. The in-memory map index is rebuilt from Markdown and links; losing SQLite or chat history must not erase chosen notes or project files. Knowledge is a user-owned Git repository; projects are separately chosen folders. An agent's transient context is neither.

## Boundaries and permissions

| Boundary | Proposed rule |
| --- | --- |
| Client to core | Local-only listener by default; paired remote clients over a private network later. Authenticate every remote request, scope each approval to its operation and target, and log decisions without logging conversation content by default. A single trusted owner is the only supported account. |
| Core to knowledge | Normal chat, Jam and `/resume` get read access. `/update-memories` or an equivalent explicit request starts a narrow write transaction only after a visible diff and confirmation. `/tidy-memories` uses the same gate. See the [contract](KNOWLEDGE.md). |
| Core to projects | The user registers folders and grants read/write access for a task. Project edits persist even when chat or memory does not. Ending a session warns once if files changed without a memory update, but never saves knowledge on its own. |
| Core to agents | Each adapter starts and supervises an installed agent using its official supported interface, passes bounded context and tool permissions, and collects output, errors and approval requests. Timeouts and cancellation terminate the process tree where possible. |
| Host to provider | Agent installation and sign-in happen separately on each host. DysonSphere does not store or broker provider credentials. A desktop login does not authenticate a Docker host. Provider retention and subscription eligibility are governed by provider terms and must be checked, not assumed. |

**Enforcement limit:** a prompt or a read-only knowledge API cannot stop a command-capable agent from opening the same files directly. The server must deny knowledge writes through its own tools, but a real guarantee requires an OS sandbox, filesystem ACL, or container mount that makes the knowledge tree read-only to the agent process, with a separate tightly scoped writer process for approved updates. Until that isolation is implemented and tested on each supported platform, describe memory write protection as a best-effort policy, not a hard boundary. External tools, hooks and native auto-memory may also write outside DysonSphere's API; Phase 0 inventories them.

On desktop, project folders and the knowledge repo live on the user's machine. The agent's working directory is the selected project, with knowledge exposed read-only where isolation permits. In the later Docker mode, only explicitly selected project folders and the knowledge repository are mounted; default project mounts are scoped, and the agent container/process must not inherit the server's writable knowledge mount. A dedicated update service performs validated writes. The container host's agent installations, auth and filesystem permissions are separate from desktop. Do not mount broad home directories or provider credential stores merely for convenience.

## Session lifecycle

1. **Open:** create a runtime session id, bind selected agent(s), project scope, permissions and retention mode. Default to temporary; allow explicit end, configurable inactivity expiry or local retention until deletion. Make any change to an existing session's setting and its effect on stored history visible before applying it. In Phase 0, test Claude Code Agent SDK `persistSession: false` and Codex app-server ephemeral threads as candidates; neither setting is a blanket no-write guarantee. [Claude SDK sessions](https://code.claude.com/docs/en/agent-sdk/sessions), [Codex app-server](https://developers.openai.com/codex/app-server).
2. **Active:** retain bounded multi-turn context and stream public responses and approval requests. Internal agent-to-agent dispatch and review messages are private runtime events, not user chat and not knowledge; show the final synthesis and meaningful status. From a selected earlier answer, a temporary side conversation receives context only through that answer and starts read-only. It can be discarded, return a previewed short summary to the parent without saving it, or propose a knowledge diff for explicit approval. Its other messages never enter the parent history.
3. **Crash or disconnect:** mark interrupted turns explicitly. A minimal temporary local recovery record may be needed; on restart offer a bounded recover-or-discard choice. Window close or client disconnect does not mean explicit end, deletion or cancellation of an active write task. Document recovery files and expiry.
4. **End or delete:** explicit end and inactivity expiry stop temporary sessions and remove DysonSphere's transient conversation/recovery data after cleanup succeeds. A keep-until-deleted session remains locally until a separately confirmed deletion. Keep project files, approved knowledge commits and operational tasks in every mode. If file changes have no memory update, show the README's one-time warning; never save knowledge silently. Provider caches, logs and remote retention remain outside the cleanup claim.
5. **Start fresh:** create a new chat or Jam with the same participants, current project and relevant saved notes only; do not replay transcript or internal messages. Offer a review of unsaved decisions and an optional explicit `/update-memories` proposal before restart. Verify the new session can resume before offering separate confirmed deletion of the old session; on failure preserve the original. This is a Phase 3 product flow, not a Phase 0 retention implementation.

Failure semantics are explicit: adapter crash yields a failed turn, a timeout yields a timed-out turn, and cancellation yields a canceled turn. Do not turn partial output into a successful answer. A knowledge update is atomic at the repository boundary or reports its partial state for recovery. Project file edits are not rolled back by conversation end, deletion or a failed knowledge update. Separate approval and audit records from chat content. Cleanup failures are visible and retried; never promise absolute deletion from provider systems.

## Jam coordination

All selected agents participate by default; addressing one agent by name routes only that turn to it. For a group turn, dispatch independent prompts concurrently to each selected agent. Each receives the same user request and approved common context, not another agent's private work. Bound each turn by deadline, output size and cancellation. Collect one result or explicit failure per agent, then invoke **one designated synthesizer** once with the collected results. The synthesis identifies disagreement and missing or timed-out voices; it does not pretend consensus. The designation can be user chosen or a stable default visible in the UI. Do not recursively start new group rounds for synthesis.

For work on files, appoint exactly one writer per task and make the others reviewers. Reviewers receive the diff and relevant files, then return findings; the writer may address them in a bounded follow-up. The coordinator owns locks on the affected project scope to avoid simultaneous edits. No reviewer silently modifies files, and none of these internal messages is committed to knowledge without `/update-memories`.

## Reuse and external interfaces

Build the Claude and Codex adapters against documented official interfaces, with version checks and compatibility tests: [Claude Agent SDK TypeScript](https://code.claude.com/docs/en/agent-sdk/typescript) and [Codex app-server](https://developers.openai.com/codex/app-server). Confirm ephemeral support against the installed Codex schema; app-server documentation also describes persisted threads and ephemeral forks, so the exact behavior belongs in Phase 0 evidence. Verify auth methods and terms for each supported mode before promising personal-plan login support.

[Orca's architecture](https://github.com/stablyai/orca/blob/main/docs/ARCHITECTURE.md) is a useful reference for separating a desktop shell from a headless runtime and for process supervision. DysonSphere is an independent project, not an Orca fork. Selective reuse of a process-host component is possible only after checking its package boundaries, transitive dependencies and license notices. Orca's [MIT license](https://github.com/stablyai/orca/blob/main/LICENSE) requires preserving its copyright and permission notice in copied substantial portions; this does not choose DysonSphere's own release license.
