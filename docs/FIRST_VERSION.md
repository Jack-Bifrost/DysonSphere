# First version: implementation brief

> **Design status: proposed scope, not shipped.** [Phase 0](research/phase-0/RESULTS-0.4.md) established feasibility on short synthetic tasks. This brief turns the next step into reviewable product work. [Plan](PLAN.md), [architecture](ARCHITECTURE.md) and [knowledge contract](KNOWLEDGE.md) provide the broader design.

## First desktop increment

Build an installable desktop application with one local user and one agent per chat. Its TypeScript/Node core is independent of Electron; the React client calls the core. A user selects a project and a Knowledge repository, can list and search notes, start a temporary chat, ask to resume a topic, and explicitly request a Knowledge update. Project files remain in the project folder. Use a disposable copy of a multi-chapter learning repository for acceptance tests; never develop against the personal original.

**Resume is user-directed.** Accept a topic, project or note named by the user. Search titles, descriptions, names and links, show candidate notes and ask the user to choose if ambiguous. Pass the selected notes, their links and a checkpoint to the agent with citations to note paths or stable identifiers. The agent checks current project state using read-only operations, reports what is verified versus uncertain, and suggests a next step. Do not silently search every note or replay old chat history.

**Update is user-requested.** The model distills the relevant conversation and project evidence into a proposed set of note edits under editable user instructions. The user sees the source scope, each diff and uncertainty before any write. For a narrow, ordinary edit, the explicit Update request authorizes the scoped write after review; broad rewrites, deletions and destructive changes require confirmation before application. Validate note paths and links, preserve unrelated work, make a local Git commit containing only approved Knowledge files, then show the commit and a separate, confirmable undo. Detect and report direct changes outside this path; never auto-commit, sync or undo them. Agent-native memory stays separate from Knowledge and is off on overlap when a safe redirect is unavailable.

## Acceptance gates

1. A clean desktop install can register a scratch project and a copied learning repository, list and search notes, open a single-agent chat, and close it without deleting project files.
2. Resume from a user-provided chapter or project hint returns cited relevant notes, decisions and reasons, uncertainty and next step; ambiguous hints expose choices, and stale notes are checked against current files.
3. Update produces a readable diff from an explicit request; cancellation leaves Knowledge unchanged, a scoped commit contains only chosen notes, and confirmed undo reverses it without touching unrelated edits. Broad edits and deletions never apply without prior confirmation.
4. An unrequested Knowledge write through DysonSphere tools is refused; a direct write by an agent or hook is detected and reported without silent repair. The overlap fallback disables native memory before the first turn if redirect cannot be verified.
5. A fresh chat with another agent can resume from the copied notes and current files without a transcript. Re-run local disk and privacy checks against the packaged build; do not claim provider-side deletion.

## Following increments

After the single-agent increment, add Jam with a variable number of participants, host-owned failure status, one designated synthesis, original answers visible, and one writer with reviewers. Add temporary side conversations with a visible bounded context package and three exits. Evaluate a read-only graph as a later proposal once list, search and links prove useful. Offer Docker only after the desktop core and its data boundaries work locally; reminders and wider automation follow. Subscription limits should surface a failed turn and any available reset time without automatic retry.

## Concrete task for `feat/first-version`

Create the smallest vertical slice that registers a copied Knowledge repository and a scratch project, lists and searches notes, opens one agent chat, runs user-directed read-only Resume with cited note identities, and proposes one explicit Update with diff, scoped local commit and confirmed undo. Keep the model distillation instructions editable and record exactly which note and project facts were passed to it. Demonstrate the five gates above with disposable fixtures and a clean install; document any gate that fails rather than expanding into Jam, graph, Docker or automations.

The software license and the remaining [Jam presentation decisions](PLAN.md#open-decisions-for-the-jam) remain open. No Phase 0 report proves general answer quality, production cleanup or multi-user security.
