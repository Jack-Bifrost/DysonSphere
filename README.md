# DysonSphere

A self-hosted workspace where you think, learn and build with AI agents. You choose how long conversations stay. What you choose to keep becomes a knowledge base that belongs to you.

> **Status: design stage.** There is nothing to install yet. This README describes what we intend to build, and it will change.

## Why

Many people now use AI agents to study, plan, research and build. The tools they use are organized around conversations: a growing list of old chats, with memory added on the side. The useful part (a decision, a lesson learned, the point where you stopped) ends up buried in the noise.

DysonSphere turns this around. Your knowledge is at the center, like a star. Agents and projects orbit around it and draw from it. Conversations are only the place where the work happens.

One test guides every design choice:

> If you deleted every conversation, everything you chose to keep should still be there, and you should be able to pick up where you left off.

## Principles

- **Conversation history is optional.** Think out loud, change your mind, go off topic. Choose when chats expire or delete them yourself.
- **Memory is intentional.** Agents can read your knowledge at any time, but they write to it only when you ask.
- **Work is persistent.** Code, documents and other files live in your project folders, not in a chat.
- **Knowledge is yours.** It is plain Markdown in a Git repository. You can read it, edit it and move it without DysonSphere.
- **Agents are replaceable.** Changing model or provider should not mean starting again.

## How it will work

### Sessions and Knowledge

Sessions are where work happens; Knowledge keeps the decisions you choose to carry forward. **Resume** uses a hint from you to find relevant notes and check current project files; **Update** distills a requested slice of work into those notes. The first desktop version includes a note index and search across names, descriptions and links, with sources and backlinks shown. You can open and edit one note at a time in the app; the interactive graph comes later.

### Conversations

Open a chat with a single agent to ask a question, do some research or work on a project. Chats and Jam Sessions are temporary by default: you can end them explicitly, set an inactivity limit, or keep them locally until you delete them. You can change the retention setting; closing a window or losing a connection is not the same as ending a chat. History stays separate from saved knowledge, project files and tasks.

**Start fresh** opens a new chat, or a new Jam with the same agents, using the current project and relevant saved notes. It does not replay the old transcript. You can first review unsaved decisions and explicitly request a memory update, then check whether the new session can pick up the work before separately choosing whether to delete the old one. An optional, initially unchecked setting excludes the agents' own local memory from this check; project instructions may still load. If the restart fails, the original remains available.

### Jam Sessions

A Jam Session is a conversation with a variable number of agents, including several instances from the same provider. By default everyone takes part: each agent forms its own opinion, then you get one combined answer that says where they disagree. You can still address a single agent by name.

When a Jam works on files, one agent makes the changes and the others review them.

### Memory

Agents never write to your DysonSphere knowledge on their own initiative. You decide when, with a command or by simply asking.

| Command | What it does |
|---|---|
| `/update-memories` | On request, distills decisions into notes, validates and commits only touched Knowledge files locally, then shows the final diff with undo; deletions and broad rewrites need prior confirmation |
| `/resume <topic>` | Reads the notes, checks the actual state of the project and suggests the next step |
| `/tidy-memories` | Later, finds duplicate names, stale notes and broken links, then uses the same scoped Update rules for requested fixes |

You can be specific: `/update-memories only the decision about the database`.

DysonSphere's own tools will write to your knowledge only through these commands. An agent that can run commands could still change those files by mistake. DysonSphere should detect that, tell you and let you undo it; it does not promise to make it impossible.

### Knowledge map

A planned interactive graph of what you know, grouped into areas with their own icons and colors: learning paths, projects, decisions, references. Open and edit a note, follow the same links and backlinks available to agents, or resume a project in a chat or Jam Session. This follows the first desktop version and planned Jam work.

The map is generated from the Markdown files. There is no separate database to keep in sync.

The same screen will have a separate area for **agent notes**: what each agent chose to remember by itself while working in DysonSphere. You can read them, clear them after confirmation, or explicitly request that a useful one be added to Knowledge through Update.

### Example: a course that lasts months

You study orbital mechanics with one agent or a Jam Session. After an exercise, you ask to save the bigger picture: your goal, why you chose a simulation approach, what still confuses you and the next step. Then you keep talking.

One answer raises a question about numerical error. You open a temporary deep dive from that answer, with a visible, bounded selection of context through that point and the current file state, initially read-only. Its messages do not enter the main chat, and it does not use the agent's own local memory. When you finish, you can discard it, preview a short summary and bring that summary back to the chat without saving it to memory, or explicitly request an Update from a proposed memory change. If the context will not fit, you choose what to include or summarize; this flow still needs testing.

Months later you open a new chat, perhaps with another agent, or use Start fresh to keep the same Jam participants. With `/resume`, they can recover the goal, decisions and reasons, open questions and next step from the relevant notes, then check the current project files. You could also try this with no chat history to see whether the notes are enough. This workflow is planned, not yet validated.

## What stays and what goes

| | Where it lives | How long it lasts |
|---|---|---|
| Conversation history | Server, separate from knowledge | Until ended, inactive for your chosen period, or deleted, according to your setting |
| Reminders and work in progress | Server | Until completed |
| Code and documents | Your project folders | Until you delete them |
| Knowledge | Markdown files in Git | Until you change or remove it |

Some limits to be clear about:

- Retention settings govern DysonSphere's local history, not AI providers' own retention policies.
- An agent may also keep its own built-in memory, separate from your knowledge. A new chat with that agent might recall something you did not save. Only what you saved is meant to carry over to another agent; clean restart checks exclude built-in memory.
- Temporary conversations may need local recovery data to survive a crash. Explicit ending and expiry should remove DysonSphere's copies; persistent chats remain until deleted. Cleanup behavior still needs testing.
- Git keeps history, so a deleted note can still be found in older commits.
- Ending or deleting a conversation does not undo project file changes. If you changed files without updating your memories, DysonSphere should warn you once; it should never save anything silently.

## Architecture

One application, two ways to run it:

- **Standalone:** server and client on the same computer.
- **Self-hosted:** the server runs on an always-on machine, such as a Raspberry Pi, and you connect from your computer, phone or tablet.

```text
   Desktop      Phone      Tablet
      |           |           |
      +-----------+-----------+
                  |
          DysonSphere server
                  |
      +-----------+-----------+
      |           |           |
    Agents    Knowledge    Projects
             (Markdown + Git)
```

The first supported agents will be Claude Code and Codex. You install them and sign in to them yourself, with your own accounts. DysonSphere does not handle those logins.

## Security

Agents can run commands on the machine that hosts the server, so access to DysonSphere means access to that machine. The planned defaults are:

- The server listens only on the local machine until you change it.
- Other devices must be paired explicitly, over a private network such as Tailscale.
- Sensitive actions ask for approval.
- One server is meant for one person. Multiple users are out of scope for now.

Do not expose the server directly to the internet.

## Roadmap

1. **First desktop version:** single-agent chat through Claude Code or Codex, user-directed resume and explicit knowledge updates, with note index, sourced search and manual note editing.
2. **Collaboration:** Jam Sessions with a variable number of agents, then temporary side conversations and Start fresh.
3. **Interactive graph:** browse and edit notes through the same links and backlinks agents use.
4. **Optional Docker host:** connect other devices after the desktop core is proven locally.
5. **Actions:** reminders and automations.
6. **Later:** more agents, local models, work spread across several computers, voice.

The first versions will suit people who already use command-line agents. Making installation easy for everyone else is a goal, not something we can promise at the start.

The [first desktop increment](docs/FIRST_VERSION.md) starts with a single-agent chat using either supported adapter, user-directed resume, explicit knowledge updates, and note list, search and manual editing. Jam and side conversations follow; the interactive graph follows them. [Phase 0 research](docs/research/phase-0/RESULTS-0.4.md) is archived at the public [`phase-0-spike` tag](https://github.com/Jack-Bifrost/DysonSphere/tree/phase-0-spike) and supports feasibility on synthetic tasks, not a released feature.

## Design documents

- [Implementation plan](docs/PLAN.md)
- [Proposed architecture](docs/ARCHITECTURE.md)
- [Draft knowledge contract](docs/KNOWLEDGE.md)
- [First version brief](docs/FIRST_VERSION.md)

## What it is not

- An AI model. It works with agents you already use.
- A full development environment. Coding is one activity among others.
- An automatic recorder of everything you say.

## Related projects

Several projects explore parts of this idea and are worth a look:

- [Perenna](https://github.com/scarletkc/Perenna): Git-backed Markdown memory shared between agents.
- [Zibaldone](https://portfolio.organizer.solutions/zibaldone/): an intentional knowledge base for AI conversations.
- [CodexHost](https://github.com/BytePioneer-AI/codex-host): several coding agents in one interface, with group chats.

DysonSphere aims to bring intentional memory, configurable conversation history, multi-agent sessions and a visual map into one experience.

## AI full disclosure

DysonSphere is designed and developed with **strong assistance from AI coding agents**, with humans leading the ideas, testing and debugging. We say this openly because it shapes how the project is built. If you are not happy with AI-developed code, this software is not for you.

The acknowledgement is equally important: this project would not exist without [Orca](https://github.com/stablyai/orca), where the idea was born, thanks to antirez and [DwarfStar](https://github.com/antirez/ds4), which inspired this disclosure.

## Contributing

The project is still being designed. Ideas and criticism are welcome in the issues.

## License

To be decided before the first release.

---

The name refers to the [Dyson sphere](https://en.wikipedia.org/wiki/Dyson_sphere), the hypothetical structure described by physicist Freeman Dyson. This project is not affiliated with Dyson Ltd or with the game *Dyson Sphere Program*.
