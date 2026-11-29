# Handoff: live editing in an idea's draft

**Date:** 22 November 2026. **For:** whoever builds it. **Starts from:** `feat/focus-view-editing` at b30c1a2 (the focus view's editing, #183), or `master` once that has landed. `master` is at 1f84793 and doesn't have it yet.

## What you're building

Several people typing in one draft at once, as in Google Docs: typing merges as it happens, each person's cursor shows in the text, and the faces of who is there show in the bar. Agents edit the same draft and are shown doing it. Commit still makes one version out of commands, as it does now.

Today the draft is a list of changes. The page editor saves a block a second after typing stops, other people's changes arrive only when you have nothing unsaved, and two people in one block get "Someone changed this meanwhile". The draft becomes one live document for each file, held by the idea's actor.

Nothing is built. The look is mostly settled. How typing is merged is not: the first step is a two-day test that decides it, and that step needs no decision from anyone. Build what's decided, ask where it says to ask, and don't redesign.

## Read these first

| What | Where |
|---|---|
| The design: what other products do, the options that were weighed, every picture | The Claude doc "Live editing in drafts: design options": https://claude.ai/artifact/1jEsQWB1ffMQE8nupm1hyj (private to the person who gave you this; read it with the Claude Docs connector, not a web fetch) |
| What a brainstorm is, and how an agent is told about comments and shown as listening | The Claude doc "Brainstorms: a shared draft before an idea": https://claude.ai/artifact/1eZR6SSEm6jfYUcQ2RioJk |
| What it looks like | `docs/design-review/live-*.png` (thirteen pictures, listed under "Pictures") |
| The draft and the editor as they are now | `docs/architecture.md` ("Drafts", "File editing"), `docs/design-rich-text.md` |
| House rules for code, commits and pull requests | `AGENTS.md`, `CONTRIBUTING.md` |

This handoff is written to be enough on its own if you can't open the docs. Three things under "Decided" were settled in the design doc's comments after it was written; they sit there as suggestions that may not be accepted yet. On those three this handoff is right. On anything else, the design doc wins; tell the person who gave you this.

## How to work

- Branch in this checkout. Don't create a worktree unless you're asked to. One branch and pull request per step of the build order; step 1 is a spike and is not merged.
- Don't commit or push until you're asked to. When you do, follow the commit rules in `AGENTS.md`: a scoped title (`feat(server): …`, `feat(web): …`) and a body that says why.
- Every `if`, `else`, `for`, `while` and `do` body is a block in braces on its own lines. `bun run format` fixes layout.
- American spelling in code, the interface and docs.
- It's alpha: no compatibility shims and no migrations. Step 2 changes the idea's schema: edit the v1 migration in place and freeze it again, as `AGENTS.md` says.
- No hosted service and no separate collaboration server. Everything runs in the idea's actor and its SQLite.
- No caching to make something fast without asking first.

## Decided

Don't reopen these. If one turns out to be impossible, stop and say so.

- **Typing merges as people type, and each person's cursor shows in the draft**, as in Google Docs and Confluence. A cheaper version (changes sent after a pause, presence per block) was turned down on 21 November. Don't build locks, or merging block by block, and call it live.
- **One mechanism.** A brainstorm and an idea's draft edit the same way. A brainstorm is only a simpler interface over it.
- **A connected agent shows as listening.**
- **The page editor is one Milkdown document under a toolbar**, and it saves by itself.
- **A suggestion is accepted into the draft**, never straight into a version.
- **The focus view edits every file at once** (built, #183).
- **No faces beside the files** (22 November: "too noisy and doesn't add a lot"). Not in the Files list. I read that as covering the focus view's page list too; the pictures show neither.
- **More than five people: five faces, then "+3".** Choosing it opens a list of everyone in the draft, in the order they arrived. The list doesn't say which file anyone is in. Only an agent's row carries a word: "listening" (22 November).
- **The interface never says "block".** It says "5 changes in 2 files" and "Undo this change" (22 November). "Block" stays in the code, the API and the agents' tools, where it's the model.
- **An agent's edit lands at once, its new words underlined in dots with the agent's name** (25 November, choice 5, tried in the story `Editor/Agent edit (prototype)`, `packages/ui/src/editor/AgentEdit.stories.tsx`). The words that came in get a dotted violet underline and a flag, "Agent for Tomás", in the space above them, as people's carets have. No outline round the paragraph, and what the agent took out isn't shown. It stays 3 seconds, then fades over a second. Pointing at the words or the flag starts the 3 seconds again. The clock runs whether or not the change is on screen. Screen readers hear "Agent for Tomás changed “Monday morning” to “Tuesday at nine”."
- **Losing the connection** (25 November, choice 4). Short gaps merge by the letter. After a long gap, your page is compared with the draft paragraph by paragraph: what only you changed goes in, and where you both changed one you choose. No full offline mode.
- **Restore points are kept until they pass 50 MB together** (26 November, replacing "two versions later", which let two quick overwrites delete the only copy): the oldest are dropped then, leaving their labels marked no longer kept. The idea's owner, or someone who made one of its changes, can delete one. No notice when they're dropped.
- **When restore points are taken** (26 November): once nobody has changed the draft for 5 minutes (an actor alarm, off the typing path), a minute after someone who typed leaves it, before an agent changes it (unless it was the last to), and before a discard, an overwrite or a restore; never two of the same draft. None every 10 minutes while busy.
- **Earlier drafts in the web app** (26 November): option A of the mockups (https://claude.ai/artifact/LLNRHVGcXGyeBAU27Unr1c), in the Versions tab under the draft, each named by when, who and the first thing changed; a reason only when taken before something; opening one shows it read-only, marked against the draft now.

## Proposed, not yet confirmed

The design gives five choices, each with a recommendation (the fifth, how an agent's edit appears, is now decided: see above). The user has read them and hasn't chosen. Treat the recommendation as the plan, and get a yes before the step that depends on it.

| # | Choice | Recommended | Ask before |
|---|---|---|---|
| 1 | The engine that merges typing | **A:** the idea's actor orders the editor's own changes (ProseMirror's collab module). The other is **B:** Yjs, through Milkdown's collab plugin. | Step 2, with step 1's result in hand |
| 2 | Whose changes a commit takes | Everything in the draft at that moment, after a dialog names the other people in it. Not "wait until nobody is typing", and not "tick which changes go in" (that can come later). | Step 5 |
| 3 | Who gets the credit for a version | The committer, and on each step of the version, who typed in that block | Step 5 |

Also proposed, and shown in the pictures:

- **The faces sit in the top bar, beside "Editing the draft, on v1"**, in the page's bar and in the focus view's top line. The formatting bar has no room for them. Each face is the person's usual avatar with a ring in their color for this draft.
- **Before you open the draft, the line above the text says who is in it now**, with their faces. That line exists today ("The draft has 4 changes, by …"), beside the button that already reads "Open the draft".
- **Commit opens a dialog** when other people are in the draft. Today it has none: the button commits at once and closes the editor.
- **The saving line** replaces "Saved to the draft" (table under "What people see").
- **A name flag shows while a caret moves and for two seconds after**, and when you point at it.
- **Colors:** the app's eight avatar colors, given out in the order people arrive and kept while they stay. They repeat after eight. You never see your own. Agents are always violet.
- **Numbers to start from and measure:** 20 people in one draft; the last 2,000 steps or 10 minutes kept for catching up, whichever is more; a restore point when the draft has been quiet for 5 minutes, when someone who typed leaves, and before an agent's change, a discard, an overwrite or a restore.

## Step 1 is a test, and it can change the plan

Two days. It needs no decision and nothing from it is merged.

**What to run.** The real page editor (`packages/ui/src/editor/`, Milkdown 7.23.0) in two browser windows, on ProseMirror's collab module, against an authority held in memory. Then the server's half with no browser: read a file's Markdown into the editor's document, apply steps to it, and write only the changed blocks back as Markdown.

**It passes if these still work with two people in one file:**

- Typing in the same paragraph, and in different ones.
- Cut and paste that moves blocks, and keeps their IDs (`identity.ts`).
- Tables: typing in cells, adding a row while the other person types in another.
- Undo takes back your own typing and leaves theirs.
- Comment marks stay on their words.
- A long file with many comments ("Handbook: being on call" in the sample data) stays responsive.
- A block split in two gets one new ID, from the authority, and both windows agree on it.

**If it fails**, run the same list on Yjs through `@milkdown/plugin-collab` (not a dependency yet) before anything else.

**Bring back:** which engine passed, what broke and how, the size of a step and of a snapshot for that long file, and whether the editor's schema could be loaded on the server without a DOM.

**What is already known.** Two small checks were run while designing. Neither used two browsers or the real editor's full set of plugins.

| Engine | What was run | Result |
|---|---|---|
| A | `prosemirror-collab` 1.3.1 with `prosemirror-state` 1.4.4, `-model` 1.25.13, `-transform` 1.12.6 and `prosemirror-history` 1.5.2, in Bun, on a small stand-in schema whose paragraphs carry `blockId`. No browser. | Seven of seven: two people typing in one paragraph merge; an agent's replace and a person's typing both land; a comment stays on its word; a split block's new half gets its ID from the authority; undo takes back only your own typing; an agent replacing words that have gone is refused; someone 200 steps behind catches up and keeps what they typed |
| B | Yjs with the real Milkdown 7.23 in Bun, with happy-dom standing in for the browser | Three checks passed on 21 November |

The scripts were throwaway and aren't in the repository. The authority from the first one is under "The pieces of logic".

**Why A is recommended, and what would reverse it.**

- Every write to an idea already goes through its actor, one at a time. The draft becomes one more.
- The changes are the editor's own, so its block IDs, its paste handling, its comment marks and its undo keep working. Yjs's ProseMirror binding has a reputation for replacing the whole document on a remote change, which breaks things that follow positions; its authors are rewriting it, and Milkdown's plugin swaps the editor's undo for Yjs's.
- One place hands out IDs for new blocks, so two halves of a split block never share one.
- Every step arrives with who sent it, which is what the credit in choice 3 needs.
- Its weakness is a long time offline. Its author says so. Choice 4's fallback covers that.
- It reverses if the collab module fights Milkdown in the test, or if editing for hours offline becomes a goal.

## What people see

None of this depends on the engine.

| Part | What it does |
|---|---|
| Cursor | A thin caret in the person's color where they are. Their name on a flag while it moves and for two seconds after, and when you point at it. Tapping a caret shows its flag. |
| Selection | The text they have selected, tinted in their color |
| Faces in the top bar | Everyone who has the draft open, in the order they arrived, each ringed in their color, beside "Editing the draft, on v1". Five at most, then "+3", which opens the list of everyone. Choosing a face, or a row in the list, scrolls to that person, in whichever file they are in. |
| An agent | A face in the same row, ringed in the violet agents already use (`--bot`), with a green dot while it's listening. Pointing at it says whose it is and what it's doing: "Agent for Tomás · listening". An agent never has a caret in the text. |
| Before you open the draft | The line above the text says who is in it now, with their faces, and how many changes it has |
| The saving line | In the formatting bar, where "Saved to the draft" is now (table below) |
| An agent's edit | The words change at once, the new ones underlined in violet dots with a flag, "Agent for Tomás", above them, for 3 seconds and then a second's fade. Pointing at them starts the 3 seconds again |
| The list of changes | In the focus view's side column, as now. Each change shows the faces of who typed in it and "Undo this change", which returns that paragraph to how the latest version has it. |
| The commit dialog | "This takes the whole draft as it is now: 5 changes in 2 files." Then each person with changes, other people before you, with how many, and “typing in “Why” now” beside anyone who is. A note: "Anything typed after you commit stays in the draft for the next version." Cancel, and "Commit for everyone". |

The saving line:

| State | The line says | What is true |
|---|---|---|
| Everything you typed is with the server | Saved | The server has stored it, not only received it |
| Something is on its way | Saving… | Shown only after half a second, so it doesn't flicker on every key |
| The connection dropped | Offline. Your typing is kept here and will be sent when you are back. | You can keep typing. Other people's cursors and faces are gone. The sentence takes a line of its own in the bar, which the bar already does for a long status. |
| It came back | Saved | What you typed was merged with what others did meanwhile |
| You were away too long to merge by the letter | Some of what you typed needs a look, with "Review 2 changes" | Choice 4's fallback |
| You lost edit access | You can no longer edit this idea | The page turns read-only, with your unsent typing shown so you can copy it |

Rules that need keeping:

- **You are never moved.** Other people's typing above you changes the text, not where you're looking: your line stays still on screen.
- **Somebody commits while you type.** A notice at the bottom says "Priya committed version 2. What you type now goes into the next one." with "See it". The bar moves on to the new version. Your cursor, your undo history and what you typed after the commit stay. The editor doesn't close.
- **Somebody discards.** Discard asks first, naming everyone else with changes in the draft. Everyone then sees "Priya discarded the draft" with Restore, which brings it back from a restore point.
- **Reduced motion.** Carets and flags appear and go without sliding or fading.
- **Screen readers.** People arriving and leaving are announced, and the list of who is here can be reached from the keyboard.

## How it works, with engine A

```mermaid
sequenceDiagram
    participant A as Ana's editor
    participant I as The idea's actor
    participant R as Raj's editor
    participant G as An agent
    A->>I: steps, and the count she last saw (12)
    Note over I: 12 is the count, so accept, store, then acknowledge
    I-->>A: accepted, the count is 13
    I-->>R: the step, and who sent it
    R->>I: steps, and the count he last saw (12)
    I-->>R: behind, here is what you missed
    Note over R: replays his typing on top of it
    R->>I: the same typing, at 13
    G->>I: change_draft, replace these words in block b10
    Note over I: the words are still there, so one step under the agent's name
    I-->>A: the step
    I-->>R: the step
```

**What the actor keeps.**

| Kept | Where | Why |
|---|---|---|
| Each file's draft, as the editor's document | In memory while anyone is connected; rebuilt from the last snapshot and the steps after it when the actor wakes | Steps are applied to it |
| Every accepted step, with who sent it and when | A table in the actor's SQLite, written before the step is acknowledged | So "Saved" means stored. Rivet's sleep hook is best-effort and doesn't run if the actor crashes. |
| A snapshot of each document | The same SQLite, every few hundred steps | Waking up doesn't replay everything, and old steps can be dropped |
| Restore points | Snapshots kept on purpose | A bad edit or a discard can be taken back before any version exists |
| Cursors and who is here | Memory only | Gone when the person goes |

**Committing.** The draft is a live copy of the latest version, so everything the list of changes did is worked out from the difference between the two, by block ID.

| Today | With a live draft |
|---|---|
| The draft is a list of changes on the latest version | The draft is a document for each file, which starts as the latest version |
| Commit makes a step for each change | Commit compares the draft with the latest version by block ID and makes a command for each block that differs. The page editor already saves this way, through core's `draftChanges`; commit runs it once, on the server. |
| Commit empties the draft and closes the editor | Commit moves the draft's starting point to the new version. Nobody's page reloads, and typing that arrives after it belongs to the next version. |
| Discard empties it for everyone | Discard returns every file to the latest version for everyone, after a restore point is taken |
| Accepting a suggestion adds its replace to the list | Accepting makes the replace in the live document, under the accepter's name, and remembers which suggestion it was so that commit resolves it. If its words have gone, it's refused and stays open, as now. |
| Undo takes a change out of the list | Undo is the editor's: your own typing, in order. It survives a commit. "Undo this change" in the list returns one paragraph to the version's. |
| A block someone else changed is refused as outdated | It merges |

**A version made around the draft.** An upload or an agent's batch can still make a version while people are typing. "Nothing is merged by guessing" moves to this edge.

- Blocks the draft hasn't touched take the new version's content at once, in everyone's editor.
- Blocks the draft has changed make the version wait, as today: it's refused with `draft_outdated`, naming them, until whoever makes it confirms.
- Once confirmed, each of those blocks keeps the draft's words and is flagged "also changed in version 7", with the version's words beside it and a choice of which to keep. Commit waits until every flag is settled.

**Comments.** The actor carries each comment's position through every step, so the panel shows comments where the draft has them, for everyone. Today the server works that out again each time the draft is read, and each editor carries marks through its own unsaved typing. At commit each position becomes an exact place in the new version's text; nothing is found again by searching. New comments on text that is only in the draft aren't possible today (selecting text offers Comment only when the editor is closed) and are the last step.

**Agents.** An agent keeps the tools it has.

| | Today | With a live draft |
|---|---|---|
| Reading (`get_draft`) | The draft as built from its changes | The same, read from the live document at that instant |
| Changing (`change_draft`) | Adds changes to the list | The same call. The server turns it into the smallest change inside the block and applies it as steps under the agent's name. A call with many changes is one message: all or none. |
| Someone typed in that block since the agent read it | Refused as outdated | It lands if the words it replaces are still there. If not, it's refused with the block as it now reads, and the agent reads again and retries. |
| Presence | None | A face in the bar while the agent is connected |
| Making a version directly | Refused if it would outdate the draft, until confirmed | The same rule, block by block |

The refusal is the safety: an agent works from what it read a moment ago, so a change whose words have gone is never guessed at. `ideaf listen`, how an agent is told about a comment, and the listening states are in the brainstorm design and are not built.

## Build order

Each step after the first leaves the app working and is a pull request of its own.

1. **The test** (above). Two days. Ask about the engine when it's done.
2. **The draft becomes a document on the server.** The idea's actor holds each file's draft as the editor's document, with steps and snapshots in its SQLite. `get_draft`, `change_draft`, `undo_draft_change`, `discard_draft` and `commit_draft` keep working on top of it, and commit works out its commands by block ID. Nothing looks different yet.
3. **Typing goes live.** A socket carries steps both ways and the editor sends them as you type. Typing merges, the saving line arrives, and a dropped connection recovers within the window. The one-second save and "Someone changed this meanwhile" go. `docs/architecture.md` ("Drafts", "File editing") and `docs/design-rich-text.md` ("Not live co-editing") change with this step.
4. **Seeing each other.** Cursors, selections, the faces in the top bar with "+3" and its list, choosing a face to go to that person, and the line above the text saying who is in the draft.
5. **Committing together.** The commit dialog. The list of changes with faces and "Undo this change". The version's history showing who typed in each step. The notices when someone commits or discards.
6. **Versions around the draft.** The block-by-block rule and its flags.
7. **Agents made visible.** The mark on the words an agent changed (built on `feat/agent-edit-mark`: `packages/ui/src/editor/agent-marks.ts`, the steps event's `by`), and the agent's face in the bar once there's a connection to show (`ideaf listen`, from the brainstorm design; not built).
8. **Restore points and the long-gap fallback.** Built on `feat/restore-points` (PR #200): points taken on an alarm once quiet 5 minutes, when someone who typed leaves, and before an agent's change, a discard, an overwrite or a restore; labelled with who changed what; kept until 50 MB, then dropped leaving their labels; deletable; Restore on the discard notice; `ideaf draft restore`, `forget`. After a long gap, changes are sent one by one and the ones someone else also changed are reviewed (`long-gap.ts`, `LongGapReview`). The list of earlier drafts in the web app, with the preview and Delete, is on `feat/earlier-drafts`, stacked on it.
9. **Comments on text that is only in the draft**, built with brainstorms.

Steps 2 to 4 are what makes it live editing. If something has to slip, it's 8, then 7.

## Where the code is

Read on `feat/focus-view-editing` at b30c1a2. `…/-components/` is `packages/web/src/routes/$place/idea/$number/-components/`.

| What | Where |
|---|---|
| A draft change (`DraftChange`: edit, delete, insert, move, move-text, suggestion) | `packages/core/src/draft.ts`, line 36 |
| The draft built from the latest version and its changes, with where each comment is | `buildDraft`, `packages/core/src/draft.ts`, line 93; `addChange` at 197, `commandsFor` at 271 |
| The difference between an editor's blocks and the draft, as changes: what commit will run on the server | `draftChanges`, `packages/core/src/changes.ts`, line 46 |
| The draft's table (key, seq, change, by, at) | `packages/server/src/idea/schema.ts`, lines 90 and 235 |
| The draft's writes (`draft`, `discard`, `commit`) and `outdateDraft` | `packages/server/src/idea/service.ts`, lines 123 to 128, 389, and 1391 to 1474 |
| The idea's actor, its `draft` event and action | `packages/server/src/actors/idea.ts`, lines 28, 36 and 69 |
| The live socket, `/api/ideas/{idea}/live`: server to browser only; the browser sends nothing but a token | `packages/server/src/live.ts` (141 lines); `LiveClientMessage` and `LiveEvent` in `packages/api/src/schemas.ts`, lines 243 to 263 |
| The draft as the API gives it (`Draft`, `DraftUnit`) | `packages/api/src/schemas.ts`, lines 270 to 302 |
| The operations agents and the cli use | `get_draft`, `change_draft`, `undo_draft_change`, `discard_draft`, `commit_draft` in `packages/api/src/operations.ts`, lines 385 to 435; `packages/server/src/mcp.ts` |
| The page editor: Milkdown, its plugins, its history, its comment marks | `packages/ui/src/editor/milkdown.ts` (`history` at line 1088, `commentMarks` near 364), `MarkdownEditor.tsx`, `Toolbar.tsx` (the status, line 529) |
| Block IDs in the editor: the `blockId` attribute, `data-block-id`, paste and cut, and "never one identity on two blocks" | `packages/ui/src/editor/identity.ts` (the last at line 374) |
| The editor on a page: the one-second save (`PAUSE_MS`), the block difference, "Someone changed this meanwhile", "Saved to the draft" | `…/-components/DraftEditor.tsx`, lines 25, 127 to 139, 219 and 224 |
| Opening, committing, previewing and discarding the draft; where each comment is while editing | `…/-components/editing.tsx` (`commit` near line 140) |
| "Editing the draft, on v1" and its buttons, on the page | `.idea-bar-mode-label`, `…/-components/IdeaFrame.tsx`, line 60 |
| The same in the focus view, and its side column of changes | `.focus-editing-label`, `…/-components/FocusView.tsx`, line 485; `EditPanel.tsx` |
| The line above the text, "The draft has 4 changes, by …" | `.idea-edit-start`, `…/-components/IdeaView.tsx`, line 312 |
| The web's use of the live socket | `…/-components/live.ts` |
| Avatars and their eight colors; the agents' violet | `packages/ui/src/people/Avatar.tsx`, `Avatar.css`; `--avatar-1` to `--avatar-8`, `--bot`, `--bot-soft` in `packages/ui/src/theme/tokens.css` |
| The notice at the bottom of the page | `packages/ui/src/overlays/Toast.tsx` |
| Tests that drive a browser | `packages/e2e/` |

`prosemirror-collab` and `yjs` are not dependencies. Milkdown brings `prosemirror-state`, `-model`, `-transform` and `-history` through `@milkdown/kit`. `rivetkit` is 3.1.1.

## The pieces of logic

These are here so the behavior is unambiguous, not to be pasted.

**The authority.** From the check that passed for engine A. In the app this is the idea's actor, one for each file's document.

```ts
const authority = {
  doc, // the file's draft, as the editor's document
  steps: [], // { step, clientID }, in the order accepted
  receive(version, steps, clientID) {
    if (version !== this.steps.length) {
      return false // behind: the browser takes what it missed, replays its typing and sends again
    }
    for (const json of steps) {
      const result = Step.fromJSON(schema, json).apply(this.doc)
      if (result.failed) {
        throw new Error(result.failed)
      }
      this.doc = result.doc
      this.steps.push({ step, clientID })
      // every comment's position goes through the step's map here
    }
    this.identify()
    return true // only after the steps are stored
  },
  // new blocks get their IDs here, and nowhere else: a step of the authority's own
  identify() {
    const seen = new Set()
    this.doc.forEach((node, offset) => {
      const id = node.attrs.blockId
      if (!id || seen.has(id)) {
        // setNodeAttribute(offset, 'blockId', next()), pushed as a step from 'authority'
      } else {
        seen.add(id)
      }
    })
  },
}
```

The browser's half is the collab module's own: `collab({ version, clientID })` as a plugin, `sendableSteps(state)` to send, `receiveTransaction(state, steps, clientIDs)` to take what others did.

**An agent's replace.** Find the words in the block as the authority has it now. If they're there, make the replace as steps and pass them through `receive` under the agent's name. If they aren't, refuse, and return the block as it reads.

**Commit.**

```ts
// for each file: the draft's blocks against the latest version's, by ID
const changes = draftChanges(latestVersion, blocksOf(draftDocuments))
const commands = commandsFor(latestVersion, changes) // one for each block that differs
// make the version; then the draft's starting point is that version, and the documents stay as they are
```

**Colors.** A person arriving gets one of the eight avatar colors that nobody in the draft holds, keeps it until they leave, and never sees their own. Past eight they repeat. An agent is always `--bot`.

**The window for catching up.** The actor keeps the last 2,000 steps or 10 minutes, whichever is more. A browser that comes back inside it gets the steps it missed and replays its own typing on top. One that comes back outside it takes choice 4's fallback.

## Traps

- **Draw cursors as the editor's decorations**, a widget for the caret and an inline one for the selection. The pictures drew them in a layer on top only because they are pictures. Anything put inside the editor's text by hand is read back as typing.
- **The editor's document has to exist on the server.** The schema lives in `packages/ui`, as Milkdown plugins. The actor has to read Markdown into that same schema, apply steps and write blocks back, without a DOM. The Yjs check did it with happy-dom. Find out in step 1 whether it can be done without, and where the shared schema should live.
- **Two things hand out and clear block IDs.** `identity.ts` clears an ID that appears on two blocks, in the browser, as a change kept out of undo. With an authority handing out IDs, a new block has none until the authority's step arrives. Everything keyed on `blockId` has to live with that for a moment, and the browser must never invent one.
- **A changed block is written back as Markdown; an unchanged one never is.** That rule is why commit goes by block ID. Don't serialize the whole file.
- **"Saved" is a promise.** Acknowledge a step only after it's in SQLite. The actor's sleep hook can't be relied on.
- **One incoming message is 64 KiB by default in RivetKit.** A large paste is bigger. Send it in parts or raise the limit, and test it.
- **The focus view has an editor for every file.** One person is in several documents at once, on one connection. Presence says which file a cursor is in.
- **The live socket takes nothing from the browser but a token today**, and closes with 4401 when it expires. A socket that carries typing has to renew its token without dropping what's unsent, and has to stop taking steps the moment edit access is gone.
- **Commit closes the editor today** (`args.setOpen(false)` in `editing.tsx`). In a live draft it stays open, for the committer and everyone else.
- **Agents send `change_draft` with blocks "as they read" (`was`).** Keep that contract. Only what happens on a mismatch gets gentler: the words still being there is enough.
- **A white name on a flag fails in the dark and contrast themes**, where the avatar colors are light. Pick the flag's text color from the theme.
- **The formatting bar wraps.** A long status already takes a line of its own (`.md-editor.is-page .md-editor-bar`). In the focus view the bar is narrower and wraps sooner. Keep the status and the Markdown switch together when it does.
- **The test app is a built image.** `scripts/test-ui.sh up` builds this checkout; a change isn't there until it's run again.
- **Lay out after the fonts load**, for anything that measures where a caret is.

## Pictures

In `docs/design-review/`. All but the last are screenshots of the app as it is on this branch, with sample data, with the live parts drawn on top. Nothing in them is built. Riley is the one looking.

| File | Shows |
|---|---|
| `live-editor.png` | The whole window with the draft open on the Files tab: faces in the top bar, Priya's cursor, Zoe's selection, a paragraph an agent just changed, comments still beside the text |
| `live-editor-bar.png` | Close up of the top bar: three people and an agent, with "Agent for Tomás · listening" |
| `live-editor-text.png` | Close up of the text: the caret and its flag, the tinted selection, the saving line, the agent's mark |
| `live-many.png` | The whole window with eight others in the draft: five faces, "+3", and its list open |
| `live-many-list.png` | Close up of the list |
| `live-rest.png` | The whole window before the draft is opened |
| `live-rest-line.png` | Close up of the line that says who is in the draft |
| `live-focus.png` | The whole window in the focus view: faces in the top line, cursors in the page, the list of changes with faces and "Undo this change" |
| `live-commit.png` | The whole window with the commit dialog open, in the focus view |
| `live-commit-dialog.png` | Close up of the dialog and the list of changes |
| `live-notice.png` | The whole window after someone else commits |
| `live-offline.png` | The whole window with the connection lost |
| `live-states.png` | A mock-up, not a screenshot: the saving line in each state, and the two notices |

## Checking your work

Commands, from the repository's root:

```sh
bun run typecheck
bun run lint
bun run test
bun run --filter '@ideaf/ui' test:stories
bun run --filter '@ideaf/web' test:stories
```

To try it in a browser: `scripts/test-ui.sh up`, then `scripts/test-ui.sh seed` if the data is fresh. The site is at http://localhost:28080; sign-in codes arrive at http://localhost:28025. Use two browsers, or one and a private window, signed in as two people: `admin@example.com` (Riley) and `priya@example.com` (the author of the first idea below). Everyone is in `scripts/test-ui-data.ts`.

| Idea | Why it's useful |
|---|---|
| Mobile, "Offline mode for the field app" | Two files, one with a table, comments on both. The pictures use it. |
| Your ideas, "Handbook: being on call" | A long file with many comments: speed, and comments staying on their words |
| Mobile, "Crash reporting with symbol upload" | A suggested edit to accept into a live draft |

From step 3 on, each step is done when it holds with two people and with one person in two windows; on the Files tab and in the focus view; in the light, dark and contrast themes; with reduced motion set; and after the connection is dropped and brought back (the browser's offline switch will do).

## Bring these back; don't decide them

The first five are the choices above, each before the step it blocks.

- **Before step 2:** the engine, with step 1's result.
- **Before step 5:** a commit takes everything in the draft, with the others named first. Credit on each step of a version for who typed in that block.
- Can someone without edit access watch a draft? Today the draft is only for people who can edit. A brainstorm has nothing else to show a viewer.
- Does the idea's page tell people who can't edit that a draft is being edited?
- How many people in one draft. 20 is a guess to be measured; past it the design has the draft open read-only and live.
- Name flags: while a caret moves, as proposed, or always.
- The same socket as the idea's live events, or a second one for the draft. The design leans to a second one.
- The same person in two windows: one face or two, and whose color. Not designed.
- Whether the line above the text says "5 changes" or names the files. Not designed beyond the picture.
- Anything under "Decided" that the code makes impractical.

## Not in this work

- The brainstorm itself: its page, its start and its end. Only the editing underneath is shared.
- `ideaf listen`, and how an agent is told about comments. They're in the brainstorm design.
- A view that colors the draft by who wrote each word.
- Choosing which changes go into a commit.
- Editing for hours offline.
- The redesign of comments beside the page (`docs/handoff-page-comments.md`).
- Following another person's view as they scroll.
