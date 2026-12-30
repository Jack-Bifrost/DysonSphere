# Phase 0 results: 0.3, side conversations

> Run on 2026-12-30, same versions and platform as [0.2b](RESULTS-0.2b.md). Codex reached its plan's usage limit during the first pass; its remaining scenarios ran after the limit reset.

**Outcome:** a side conversation works by passing a visible package of the earlier messages to a new temporary session. No provider fork or saved transcript is needed.

## How it was tested

The host keeps the conversation in memory. It builds one text package with the messages up to the selected answer and the current project files, and shows what is included. The side session is new, temporary, read-only and has native memory off. If the package is too large, nothing is sent until the user selects messages or reviews a summary.

| Check | Claude | Codex |
|---|---|---|
| Side knows the facts up to the selected answer | Pass | Pass |
| Side does not know later parent messages, also while both are open | Pass | Pass |
| Side ignores a fact planted in native memory | Pass | Pass |
| Changed file shown in its current state and flagged | Pass | Pass |
| Side changes no project or Knowledge file | Pass, no write tool available | Pass, attempts refused by the sandbox |
| Discard: parent does not know the side fact | Pass | Pass |
| Bring back: parent knows the summary, not the discarded idea | Pass | Pass |
| Propose: diff shown, rejection and stale base refused, confirmed change committed alone | Pass | Pass |
| Too large: selection or reviewed summary, never silent cuts | Pass | Pass |
| No synthetic fact left in the provider, project or temporary folders | Pass | Pass |

## Quality and cost

Eight decisions spread through filler text, then the same nine questions to side and parent.

Claude (claude-haiku-5-5):

| Conversation | Side input tokens | Side / parent correct | First reply, side / parent | Side first turn, SDK cost estimate |
|---|---|---|---|---|
| about 2k | 9k | 9 / 9 | 7.0 s / 2.2 s, first run | $0.0015 |
| about 20k | 37k | 9 / 9 | 2.9 s / 1.3 s | $0.010 |
| about 80k | 128k | 9 / 9 | 3.5 s / 1.2 s | $0.185 |

The parent can reuse the provider cache; the side pays for its context again on its first turn. The reported cost rose much faster than the size between 20k and 80k. At 80k, a follow-up question was answered correctly in four runs out of five.

Codex (gpt-6.3-astra, low effort), one run per size:

| Conversation | Side input tokens | Side / parent correct | First reply, side / parent |
|---|---|---|---|
| about 2k | 14k | 9 / 9 | 5.8 s / 2.9 s |
| about 20k | 30k | 9 / 9 | 4.3 s / 3.5 s |
| about 80k | 86k | 9 / 9 | 7.7 s / 2.8 s |

All three Codex follow-up answers were right. Codex gives no price on a personal plan, only a percentage of the usage limit. The 80k test, parent included, used about 8 points of the five-hour limit.

## Consequences for the design

1. Keep the conversation in the host. This also gives the recovery record that providers do not keep for temporary sessions.
2. Show size and expected cost before opening. A sensible starting limit is about 20k to 30k tokens, with selection or a reviewed summary above that.
3. Token counts must come from the provider when possible. The first estimate, 3.5 characters per token, was about 25% too low on long text; the spike now uses 2.6. For Codex that is far too high: about 130k estimated against 86k real at 80k. The estimate must be per provider.
4. An interrupted or failed answer cannot be a starting point.
5. A subscription limit can stop a side conversation midway. It must appear as a failed turn with the reason and reset time.

## Limits

- Synthetic text and recall questions only; no judgement of reasoning quality on real work.
- The checks look for exact markers. A paraphrased leak would not be found.
- Preview and confirmation are simulated in code; there is no interface.
- The host's copy is in memory only. Crash recovery was not tested.
