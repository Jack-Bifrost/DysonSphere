# Draft knowledge contract

> **Design status: version 1 draft, not a released format.** This is the proposed portable contract for the [README](../README.md). [Plan](PLAN.md) Phase 1 must validate it with real migration and resume exercises; the [architecture](ARCHITECTURE.md) defines the write boundary. A note remains useful as ordinary Markdown without DysonSphere.

## Repository and identity

The knowledge repository contains UTF-8 Markdown files and Git history. Top-level directories are areas: `learning/`, `projects/`, `decisions/` and `references/` are suggested names, not mandatory categories. A folder may hold a project and its related notes. The planned interactive graph derives area membership from folder paths, node labels from front matter and edges from links; opening or editing a note uses the same validated note path as the first version's list. It can rebuild from files at any time. An optional root `INDEX.md` is a human-readable entry point with ordinary links; it is not a second source of truth or a required registry.

Each note has one stable `name` identifier, unique across the repository, using lowercase letters, digits and hyphens, beginning with a letter. Renaming or moving a file does not change `name`. A name change is a deliberate migration that updates every `[[name]]` reference in the same approved transaction. `description` is a one-line plain-language summary. `metadata.type` is one of `user`, `feedback`, `project`, `reference`, `decision`, `learning` or `checkpoint` in version 1; extensions may use a namespaced value such as `example.custom`, which an older reader displays without special behavior. The first four values preserve compatibility with simple existing `name` / `description` / `metadata.type` notes. `metadata.schema` is optional for imported notes and defaults to `1`; writers emit it on new or changed notes. No provider, machine path or secret is part of the schema.

Example, entirely fictional, at `projects/aurora-garden/index.md`:

```markdown
---
name: aurora-garden
description: A small community garden planning project
metadata:
  type: project
  schema: 1
---

# Aurora Garden

The planting calendar is described in [[spring-calendar]].

## Resume checkpoint

- Last verified: 2026-03-10
- State: The draft layout is complete; the planting dates are unconfirmed.
- Next step: Compare the draft with the current calendar file before editing it.
- Verify against: The project's planting calendar and current task list.
```

The checkpoint is ordinary Markdown with four labeled bullets, not hidden chat state. `Last verified` is an ISO date for the last real check, not an automatic freshness claim. `State` separates verified work from uncertainty; `Next step` is one actionable suggestion; `Verify against` names the external source to inspect without embedding a machine-specific absolute path. A project may have its checkpoint in its main note or in a linked `metadata.type: checkpoint` note when it grows. Readers must tolerate missing checkpoints and say that no reliable next step is recorded.

## Links and validation

`[[name]]` is an internal link to the unique note with that `name`; ordinary relative Markdown links may point to a specific file or heading. Keep external URLs as Markdown links. List, search, agent context and the later graph use the same link index and derived backlinks; search results cite source note paths or stable names. The graph never crawls external sites or project folders as knowledge nodes. A broken or ambiguous link is a diagnostic, not a reason to invent a target. Folder moves preserve `[[name]]` links but require updating affected relative links.

Before a requested write, validate YAML parsing, required fields, supported schema version, unique names, safe relative paths, allowed metadata types, link resolution, and UTF-8 text. Reject unknown future schema versions for editing while still offering raw read access. Reject duplicate identifiers and paths escaping the repository, including symlinks that resolve outside it. Compare the canonical real Knowledge root with each managed agent's effective native-memory path, including junctions and ancestors in either direction; on overlap, warn and redirect only that managed agent to a stable per-agent/project location where supported, without copying notes or changing user configuration. Verify the effective path before the first user turn; if redirect is unavailable, disable native memory for Claude or Codex and verify it is off, or block the turn if that cannot be verified. A reader can index valid notes while reporting invalid ones; no automatic fix occurs during `/resume` or map browsing. Front matter is small metadata, not a place for transcripts, credentials or opaque application state.

## Read and write commands

`/resume <topic>` begins with the user's topic, project or note hint. Search names, titles, descriptions and links; show candidate notes and ask the user to choose if ambiguous. Read the selected notes and checkpoint, cite their paths or stable identifiers, then check actual project state through read-only operations when available. Report what the notes say, what was verified, any disagreement or unavailable check, and one proposed next step. Resume does not update notes, Git, files or tasks. A stale date is a cue to verify, not a reason to rewrite. Start fresh uses this same read path with the current project and selected agents, without replaying managed chat history; its optional clean check excludes native-memory reads and writes while still loading intended project instructions. Deleting the old chat is a separate choice.

`/update-memories` or an equivalent explicit request starts a proposed knowledge transaction. The user may narrow it to a decision, project or named note. The flow is:

1. Capture the last user-approved repository commit and existing staged/unstaged state. Give the model only the requested conversation material, relevant notes and current project facts under editable distillation instructions: retain decisions and reasons, rejected alternatives, current state, doubts and the next step; separate proposals from established facts, correct existing notes, omit intermediate chat steps, and reread the result as if no transcript existed. Record the input scope. Never mine all conversations or save automatically on close.
2. Let the model propose only affected note files and necessary links or an optional `INDEX.md` entry. Validate the proposal and affected paths. A narrow, ordinary Update request authorizes the scoped write and local commit without a second approval. Deletion or a broad rewrite, provisionally more than 3 notes or at least 25% of a note's existing body text removed or replaced, excluding insertions, requires a preview of the exact diff and explicit confirmation before application; tune the threshold with user tests. Cancellation before application leaves Knowledge unchanged.
3. Under a repository write lock, recheck the base and resulting note set. If the base changed, regenerate the proposal and revalidate it against the new last approved commit; a prior confirmation does not transfer. If an external tool committed a note change and the checkout is clean, show that commit and require explicit user approval before treating it as the new base. Apply the authorized changes and make one local Git commit containing only touched Knowledge paths. Keep unrelated staged/unstaged work out of the commit, for example through a separate index and path-scoped operation. Report the commit id, final diff, source scope, uncertainty and separate undo option. Never push automatically.
4. If validation, file replacement or commit fails, report what changed, preserve unrelated work and offer a recoverable retry; do not claim success or delete the user's edits. The write path should use temporary files and atomic replacement where the filesystem supports it. A manual edit in the app uses the same validation, scoped commit and undo path; the user's save action authorizes a narrow edit, while deletion or a broad rewrite follows the prior-confirmation rule.

Undo is a separate explicit request that shows the inverse diff and creates a new, scoped Git commit after confirmation. It refuses to overwrite later edits or reverse unrelated commits; conflicts require a reviewed merge. Git history retains old note content, so users should not treat deletion or undo as secure erasure. Concurrent updates are serialized and compare their base commit; a losing proposal is regenerated. Project file changes are outside this transaction and survive cancellation or memory undo.

`/tidy-memories` comes later. It scans for duplicate names, stale checkpoints and broken links, then uses the same validation, scoped commit and undo path, with prior confirmation for deletions or broad rewrites. It must not infer that a note is obsolete solely from age. Agents' ordinary access through DysonSphere is read-only. Command-capable agents can bypass it, so unexpected changes are detected, reported and undone only after confirmation (see [architecture](ARCHITECTURE.md)). Agents' own notes are not part of this contract until the user promotes one.

## Migration and portability

Import existing Markdown conservatively: parse notes with `name`, `description` and `metadata.type` as schema 1; leave their content and filenames intact. Build a report of duplicate names, missing fields, unresolved links and relative links that would break on a move. A requested broad migration needs a preview and prior confirmation; never rewrite a whole repository merely to make it look uniform. Keep imported history and user edits. A fresh clone with no SQLite database must load notes, reconstruct links and offer `/resume` from the same files. Export is simply the Git repository; changing agent or host must not require a proprietary conversion.
