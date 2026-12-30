# Phase 0 results: 0.4, Jam and clean restart

> Run on 2026-12-30, same versions and platform as [0.2b](RESULTS-0.2b.md): Claude with claude-haiku-5-5, Codex with gpt-6.3-astra at low effort. Synthetic facts and scratch folders only. Native memory was off for both agents.

**Outcome:** a Jam with two agents and a clean restart with the other agent both work, in both directions, within the limits below.

## How it was tested

The host sends the same request to both agents at the same time, with a deadline and a text limit. Each agent gives one result or one explicit failure. The host then calls one designated synthesizer once. Every scenario ran with each agent as **lead** (synthesizer, writer, or author of the note) and the other one as reviewer or fresh agent.

| Check | Lead: Claude | Lead: Codex |
|---|---|---|
| Both agents work at the same time and answer independently | Pass | Pass, see "Failures" |
| One synthesis; disagreement and both positions shown | Pass | Pass |
| Missed deadline: `timed_out`, no partial text used, named as missing | Pass | Pass |
| Too much text: `too_long`, stopped, not passed on, agent usable afterwards | Pass | Pass |
| Crashed agent: `failed`, the round still ends | Pass | Pass |
| Synthesizer crashes: both answers kept, no second synthesis | Pass | Pass |
| No agent left: two failures, no synthesis | Pass | Pass |
| Writer edits; reviewer finds an old mistake and changes nothing; one follow-up fixes it | Pass | Pass |
| Only the confirmed fact is saved, in one commit | Pass | Pass |
| After the end: processes gone, unsaved fact not found on disk | Pass | Pass |
| Fresh agent finds the saved fact and the current project file | Pass | Pass, after a prompt change |
| Fresh agent does not know the unsaved fact or the fact planted in native memory | Pass | Pass |
| Fresh agent proposes the right next step from the current file | Pass | Pass |

Before the end, the open Jam did know the unsaved fact, so its absence afterwards means something. The project file changed after the note was saved, and the fresh agent followed the file.

## Failures

- **Restart, prompt wording.** The first prompt said "UNKNOWN for anything you cannot find". Fresh Claude answered UNKNOWN for a fact that was in the note it had been given. Repeating only that step gave 1 correct answer out of 8. With "neither in the note nor in the file" it gave 8 out of 8, and all later restarts passed.
- **Round, unclear cause.** In one run with Codex as lead, the check "only the informed agent knows the tag" failed. It combined two conditions and the answers had not been recorded, so that run cannot show whether the informed agent left the tag out or the other one had it. The check was split, answers are now recorded, and the request asks for the tag on its own line. The next six rounds passed; the uninformed agent always wrote UNKNOWN.
- **Adapter.** A turn sent to a Claude process that was already dead waited for the deadline. It now fails at once.

Runs: two full passes gave 9 of 10 scenarios each, with the two failures above. After the changes, restart and round ran three times per lead (12 of 12), then the other three scenarios once per lead (6 of 6). No marker appeared in the user's normal provider or notes folders.

## Consequences for the design

1. The host must own the outcome of each voice and show missing ones itself. The synthesizer reported them correctly, but that is model behaviour, not a guarantee.
2. The synthesizer is also a participant. With both answers present, Codex recommended its own choice in three syntheses out of five; Claude never did in five. Show the original answers beside the synthesis, or let the user choose a neutral synthesizer.
3. If the synthesis fails, show the collected answers and offer a retry. Do not switch to another agent silently.
4. The restart prompt must say that saved notes are a valid source, and that the current project files win when they disagree.
5. A round costs one turn per agent plus one. Codex starts with about 11k input tokens per turn, mostly cached, even for a short question.

## Phase 0 matrix

| Test | Claude | Codex | Report |
|---|---|---|---|
| 0.1 Multi-turn, approvals, files | Pass | Pass | [0.1 and 0.2](RESULTS.md) |
| 0.2 Local disk traces | Pass | Pass, technical logs remain | [0.1 and 0.2](RESULTS.md) |
| 0.2b Native memory and Knowledge | Detection measured; undo not built, no enforced boundary | Same | [0.2b](RESULTS-0.2b.md) |
| 0.3 Side conversations | Pass | Pass | [0.3](RESULTS-0.3.md) |
| 0.4 Jam and restart | Pass | Pass | this file |

**What stays on disk:** project files, confirmed notes and their Git history; provider configuration, sign-in and caches; for Codex also SQLite databases with thread ids and technical events. The text of temporary sessions was not found.

**Cleanup limits:** the scan covers plain text and whole gzip or zstd files in the isolated configuration, project and temporary folders. It does not cover memory, the page file, deleted blocks, other encodings or what providers keep on their servers.

**Proposed decision:** temporary sessions and clean restart are feasible for both agents. This is a recommendation; the gate is closed after independent review and the owner's decision. Still to be built and tested later: the agent notes screen, the change warning and its undo, crash recovery and other retention modes.

## Limits

- Few repetitions, short texts, one small model per agent. No judgement of synthesis quality on real decisions.
- Positions were assigned in the request, to make sure there was a disagreement.
- The host gave the fresh agent the right note. Choosing the notes, as `/resume` must do, was not tested.
- The checks look for exact markers. A paraphrased leak would not be found.
- One writer is a rule of the test code. A lock against two simultaneous writers was not built.
- Confirmation is simulated in code; there is no interface.
