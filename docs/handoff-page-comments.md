# Handoff: rebuild the comments on an idea's pages

**Date:** 21 November 2026. **For:** whoever builds it. **Starts from:** `master` at 2381bb5.

## What you're building

Comments beside a page that stay readable when there are many of them. A comment card takes only the room its part of the page has: full where the page is quiet, smaller where it's crowded, and whole again when opened. Whole-file comments get a place of their own, and a block (a table, a diagram, a paragraph) or a section can be commented on in one click.

It starts with a defect: today some in-text comments can't be seen at all. Fix that first; it needs no design decision.

**Status, 27 November:** all seven steps of the build order are built and merged (21 November). What follows is the handoff as written.

Nothing was built then. Some of the design is decided, some is proposed and not yet confirmed, and some is open. The three lists below say which is which. Build what's decided, ask where it says to ask, and don't redesign.

## Read these first

| What | Where |
|---|---|
| The design, with the options that were weighed, what other products do, and every picture | The Claude doc "Comments on pages: design options": https://claude.ai/artifact/3oep7dXHP5jyUivVFrEHgN (private to the person who gave you this; read it with the Claude Docs connector, not a web fetch) |
| What it looks like | `docs/design-review/comments-*.png` (seven pictures, listed under "Pictures") |
| House rules for code, commits and pull requests | `AGENTS.md`, `CONTRIBUTING.md` |

This handoff is written to be enough on its own if you can't open the doc. Where the two disagree, the doc wins; tell the person who gave you this.

## How to work

- Branch in this checkout. Don't create a worktree unless you're asked to. One branch and pull request per step of the build order; step 1 is `fix/comment-gutter-clipping`.
- The checkout has uncommitted changes in `packages/ui/src/editor/` (`Page.stories.tsx`, `identity.ts`, `milkdown.ts`). They aren't part of this work. Don't change, stash or commit them.
- Don't commit or push until you're asked to. When you do, follow the commit rules in `AGENTS.md`: a scoped title (`fix(ui): …`, `feat(web): …`) and a body that says why.
- Every `if`, `else`, `for`, `while` and `do` body is a block in braces on its own lines. `bun run format` fixes layout.
- American spelling in code, the interface and docs.
- It's alpha: no compatibility shims and no migrations. Step 6 changes the API; the others don't.

## Decided

Don't reopen these. If one turns out to be impossible, stop and say so.

- **Cards compress, and may overlap, where the page is crowded.** Where there's room a card shows the comment and its replies in full. Selecting the highlighted text shows the whole thread. This was the user's own idea and the design is built on it.
- **Blocks and sections can be commented on.**
- **The mark for a commented block is two corner marks**, top left and bottom right, in the comment color, with its count. Pointing at the block, its count or its card completes the rectangle. No bars or lines down the side: the user rejected them.
- **A commented section shows only a count beside its heading** at rest. Pointing at the count or the card draws a rectangle around the whole section.
- **The focus view never shows "Not in this version" comments.**

## Proposed, not yet confirmed

The user has seen these in the design and hasn't objected, but hasn't said yes either. Treat them as the plan. Two need a yes before you build them, marked **ask first**.

- **Four card sizes:** Full, Short, Line and Pile (table under "The card").
- **The fit rule** that picks a size for each crowded stretch (under "The pieces of logic").
- **An opened card is drawn over its neighbors, which don't move. Ask first:** the other way is to push the neighbors down, as today. The design recommends building both in Storybook and letting the user choose (step 3).
- **Opening a commented block fills its rectangle with the comment color.** This is a reading of the user's words, "hovering fills in the rectangle": pointing completes the lines, opening adds the color. Not confirmed. Keep the fill as one CSS rule so it can move to pointing.
- **A List view**, with a switch at the top of the panel: Beside the text, or List. A narrow screen gets the list only. "Not in this version" comments move into it, as a group at the end.
- **Whole-file comments sit beside a header line on the file. Ask first:** this is option 1 of four in the design. The user asked how it fits the focus view and had that written into the design, but never chose it outright.
- **A comment button appears beside a block when it's pointed at.** A heading's button comments on its section.
- **Keys:** J and K for the next and previous comment, R to reply, E to resolve, Escape to put the card down. With the document focused, the arrow keys move a block at a time and C comments on the block in focus.
- **Ticks down the document's right edge**, one per comment, and each file's count of open comments in the Files list.

## The defect, measured

In the `Ideas/IdeaPage` story `Comments`, on `master` at 2381bb5:

| Window | Where | In-text card c1 | In-text card c2 |
|---|---|---|---|
| 1440×900 | At rest | 0 of 103px shown | 0 of 103px |
| 1440×900 | After clicking c1's highlight | 0 of 103px | 0 of 103px |
| 700×900 | Scrolled to the comments | 0 of 103px | 0 of 103px |
| 700×900 | At the bottom of the page | 0 of 103px | 0 of 103px |

The Comments tab counts 4 and the panel shows 2 (`docs/design-review/comments-today.png`). The story's test passes, because `toBeVisible` doesn't look at clipping.

**Why, on a wide screen.** `CommentGutter` is the last thing in the panel, under the filters, the folded "Comment on the whole file" box, and the "On the whole file" and "Not in this version" cards. It's `overflow: hidden`, and it moves its notes so each is level with its text. A note whose text is higher in the window than the gutter's own top is cut off. With one whole-file card and one outdated card, the gutter's top is 448px down a 900px window, so a comment shows only while its text is in the lower half.

**Why, on a narrow screen.** Under 62.5rem the panel comes after the document. The notes are still moved level with their text, which is all above the gutter, so every one is cut off.

## The card

Today's card always shows everything: author, time, body, suggested edit, every reply, Reply and Resolve. The smallest is 103px tall (measured: one line of text, no replies).

| Size | Shows | Height | Used when |
|---|---|---|---|
| Full | Author, time, the whole comment, a suggested edit, replies, a reply box, Resolve | As tall as it is | The thread is open, or its stretch of the page has room |
| Short | Author, time, two lines of the comment, then "3 replies · Ana, 2h ago" | About 72px | Its stretch is getting tight |
| Line | Face, name, the first words, a reply count | About 32px | Its stretch is crowded |
| Pile | The top line, the edges of those under it, and a count | About 32px, plus 6px for each of up to three more | The lines don't fit either |

Every height but 103px is a target, not a measurement.

At any size:

- A full card with a long thread shows the first comment and the last two replies, with "4 earlier replies" between.
- A long comment is clamped to about six lines, with "Show more".
- A card that isn't on text is headed by a small tag: File, § Rollout, Table, Diagram. `CommentCard` already draws "Whole file" and "§ Rollout" tags when `showTarget` is set; the block kinds are new.
- Pointing at a card lights its text, and pointing at the text lights its card. An open card that isn't level with its text gets a thin line to it.
- An agent's comment keeps its violet rail at every size; on a Line or a Pile it's the left edge.
- Reply and Resolve are on the open card only.

## Build order

Each step leaves the app working and is a pull request of its own. Add or extend stories with the step that needs them.

1. **Fix the two defects.** No in-text card is cut off on a wide screen, and a narrow screen lists the in-text comments in document order, each with its quote, not placed level with text that isn't beside them. Add a test that checks a card is on screen (under "The pieces of logic"). Needs no decision.
2. **Card sizes.** Full, Short and Line in `CommentCard`, with folded threads, the clamp, the hover tie both ways, and J, K, R, E and Escape. A story for each size. Nothing picks a size yet. Needs no decision.
3. **The fit rule.** `layoutNotes` gains the runs, the step-down and the Pile. Build the opened card both ways in the `Comments/CommentGutter` story (over its neighbors; pushing them), show the user, and wire in the one they choose.
4. **The List view and its switch.** Outdated comments move into it. The narrow list from step 1 becomes this.
5. **The file's header line**, once the user has said yes to it. The path, the count and a Comment button, on every file. Whole-file comments become the first notes in the gutter, level with the header and tagged File. The "On the whole file" group and the folded box leave the panel. Counts in the Files list. In the focus view, each sheet's header gains the count and the button.
6. **Block comments.** A `block` kind in the API, the server following it across versions, the cli and `add_comment`, then the hover button, the corner marks, and the count that replaces the § badge.
7. **Ticks down the edge**, and dots for what needs you if the app can know it (it's an open question).

Steps 1 and 2 are safe to start today. If something has to slip, it's 7, then 4.

## Where the code is

All read on `master` at 2381bb5. `…/-components/` is `packages/web/src/routes/$place/idea/$number/-components/`.

| What | Where |
|---|---|
| Where each note goes: a pure function, with tests | `packages/ui/src/comments/gutter.ts` (`layoutNotes`), `gutter.test.ts` |
| The gutter: measures each mark, follows the document's scroll, clips | `packages/ui/src/comments/CommentGutter.tsx`, `CommentGutter.css` |
| The card | `packages/ui/src/comments/CommentCard.tsx`, `CommentCard.css` |
| A thread with what can be done to it; used by the page, the page while editing, and the focus view | `…/-components/ThreadCard.tsx` |
| The panel: filters, the whole-file box, the two groups, the gutter | `…/-components/IdeaPage.tsx`, around lines 100 to 275 |
| The page's three columns and its widths | `packages/ui/src/layout/IdeaPageLayout.css` (15rem, a 40rem measure, 24rem; 20rem from 62.5rem to 75rem; one column under 62.5rem) |
| The narrow screen's "3 comments ↓" link | `.idea-narrow-note` in `…/-components/IdeaPage.css` and `IdeaPage.tsx` |
| Where a thread sits in the file shown | `place()` and `Placement` in `…/-components/view.ts`; `headingOffset` and `sectionAt` in `anchors.ts` |
| The same while editing | `props.editing` in `IdeaPage.tsx`; the places come from `…/-components/editing.tsx` |
| Marks in the document | `packages/ui/src/document/MarkdownView.tsx` (`marks`, `sectionMarks`; each top-level block carries `data-start` and `data-end`) and `MarkdownView.css` (`.md-mark`, `.md-section-mark`) |
| The selection menu, with "Comment on the section" | `packages/ui/src/comments/SelectionMenu.tsx` |
| The focus view's comment column | `Notes` in `…/-components/FocusView.tsx`, around lines 596 to 720 |
| Colors | `--mark`, `--mark-active`, `--mark-line`, `--mark-ink` in `packages/ui/src/theme/tokens.css` |

For step 6, what a comment can be on:

| What | Where |
|---|---|
| The API's `Anchor` and `AnchorInput` (idea, file, section, text) | `packages/api/src/schemas.ts`, lines 21 to 44 |
| The same types in core, and `checkAnchor`, which refuses a section ID that doesn't start with `s` | `packages/core/src/idea.ts`, lines 29 and 137 to 165 |
| `locate(idea, id)`: finds any unit by its ID, heading or not | `packages/core/src/idea.ts`, line 127 |
| Following a comment through an edit | `packages/core/src/apply.ts`, around line 139 |
| Following a comment through an upload | `packages/core/src/upload.ts`, around line 100 |
| The server's own copy of the input's shape | `packages/server/src/idea/service.ts`, line 91 |
| `add_comment`: its input is `AnchorInput`, and its description lists what can be commented on | `packages/api/src/operations.ts`, line 255 |
| The cli's `--section`, and how it prints an anchor | `packages/cli/src/commands/comment.ts` (`anchorFor`), `output.ts`, `show.ts`, `main.ts` |
| What the web sends | `…/-components/comments.ts`, around lines 234 to 250 |
| What the card is told it's on (`CommentTarget`) | `packages/ui/src/comments/CommentCard.tsx`, line 14 |

A section comment is stored as its heading's unit ID. Through an edit or an upload it's found again by that ID: found is `exact` or `moved`, not found is `outdated`. A block comment is the same branch with a block's ID, so the server's part of step 6 is small. Anchors are kept as text, a row per comment per version (`anchors` in `packages/server/src/idea/schema.ts`), so I expect no table change; check before you rely on it.

## The pieces of logic

These are here so the behavior is unambiguous, not to be pasted.

**Is a card on screen.** For the test in step 1. In the story, each in-text card whose highlight is in the window must have most of its height showing.

```ts
const gutter = document.querySelector('.comment-gutter')!.getBoundingClientRect()
for (const note of document.querySelectorAll('.comment-gutter-note')) {
  const box = note.getBoundingClientRect()
  const top = Math.max(box.top, gutter.top, 0)
  const bottom = Math.min(box.bottom, gutter.bottom, window.innerHeight)
  const shown = Math.max(0, bottom - top)
  // today: 0 for both cards, at both widths
}
```

**The fit rule.** Run when the comments, the filter or the window's width change. Never on scroll, and never because a card was opened.

```ts
const sizes = ['full', 'short', 'line', 'pile'] as const
// every note starts full
for (;;) {
  // as today: each level with its text, or just under the one above; nothing is pinned
  const tops = layoutNotes(notes.map(heightAtItsSize), null, gap)
  // a run: a note sitting level with its text, and every note after it that was pushed down by the one above
  const runs = runsOf(notes, tops)
  // how far its last note sits below its text
  const drift = (run) => tops.get(run.at(-1).id) - run.at(-1).anchor
  const crowded = runs.filter((run) => drift(run) > twoLinesOfProse && run[0].size !== 'pile')
  if (crowded.length === 0) {
    break
  }
  // the most crowded run goes down one size, all of it together
  const worst = maxBy(crowded, drift)
  for (const note of worst) {
    note.size = sizes[sizes.indexOf(note.size) + 1]
  }
}
```

- `twoLinesOfProse` is twice the document's line height (`--leading-prose` times `--text-prose`). Read it; don't hard-code it.
- A run that becomes a Pile is one note: the top line at the first note's text, the edges of up to three more under it, and a count.
- A note only ever gets smaller inside one pass of this, so it ends: at most three steps a note.
- The open thread is not part of this. It's drawn Full, level with its text, above the others, with a shadow and a line to its text. The others are laid out as if it were closed.
- A Pile opens in two steps. Pointing at it, or pressing J or K into it, fans it into Lines. Choosing a Line opens that thread.

**The mark's three states.** `docs/design-review/comments-mark-states.png`.

| State | A commented block | A commented section |
|---|---|---|
| At rest | Two corner marks and its count | The count beside its heading |
| Pointing at it, its count or its card | The marks grow along the edges into a full rectangle | A rectangle appears around the whole section |
| Its comment open | The rectangle stays, and fills with the comment color | The same |

- The lines draw over about 120ms, the time `.md-mark` already takes to change. With reduced motion the rectangle appears at once.
- A section has no corner marks at rest: they'd be a screen apart and read as belonging to two blocks.
- Touch has no pointing. Tapping a block's count opens its comment and goes straight to the filled rectangle.
- Moving block by block with the arrow keys completes the rectangle on the block in focus.
- A one-line block keeps both marks, a few pixels outside the text.

## Traps

- **`toBeVisible` passes on a card that's entirely clipped.** That's how the defect got through. Check rectangles.
- **Make Short and Line fixed heights in CSS** (one line; a two-line clamp). Then only Full has to be measured, and the fit rule stays a pure function of numbers. If every size has to be drawn to be measured, the layout draws, measures and draws again, and flickers.
- **`CommentGutter` watches every note's height** with a `ResizeObserver` and lays out again when one changes. Opening a card, a reply box, or a Pile fanning out will all count. Sizes must not change because of them.
- **`layoutNotes` pins the active note today** and moves the ones above it up. With the opened card drawn over its neighbors, nothing is pinned. Its tests in `gutter.test.ts` describe today's behavior and change with it.
- **The gutter follows the document's scroll by moving its inner element**, and takes the wheel to scroll the document. Whatever replaces the clipping has to keep that: the panel doesn't scroll with the document.
- **The focus view lays its notes out itself.** It calls `layoutNotes` directly, with nothing active, from each card's height without its buttons (`restHeight`), and its buttons already open over the card below. Its column is 240px wide, narrower than the page's, so it'll sit at the smaller sizes more often. It also never clips, so the defect isn't there.
- **The page while editing uses the same panel**, with each comment where the draft has it. Check every step there too.
- **Lay out again after the fonts load.** Heights measured in a fallback font are wrong by a line or two.
- **The `contrast` theme sets `--mark-active` to white** on a black page. Check the filled rectangle there, and in the dark theme.
- **A block's ID isn't in the document's HTML.** Blocks carry `data-start` and `data-end`; the page maps a unit ID to an offset with `unitIds` (`anchors.ts`). The corner marks and the hover button need the same mapping the § badge uses for a heading.
- **A commented block inside a commented section** has to read as two things: the block's marks stay when the section's rectangle is drawn (the picture shows it).
- **Tables and code blocks have fills of their own.** The open block's fill has to show over them without hiding a text highlight inside.

## Pictures

In `docs/design-review/`. All but the first are mock-ups drawn with the app's own tokens and fonts, not screenshots of anything built.

| File | Shows |
|---|---|
| `comments-today.png` | Today's page in the story: the tab counts 4, the panel shows 2 |
| `comments-sizes.png` | The fit rule on a long page: quiet stretches full, crowded ones as Short, Line and Pile |
| `comments-open.png` | An opened card drawn over its neighbors, with the line to its text |
| `comments-list.png` | The List view |
| `comments-file-header.png` | The file's header line, with whole-file comments beside it |
| `comments-blocks.png` | Corner marks, the hover button, a section's count, and an open section comment |
| `comments-mark-states.png` | The mark's three states, for a block and for a section |

## Checking your work

Commands, from the repository's root:

```sh
bun run typecheck
bun run lint
bun run test
bun run --filter '@ideaf/ui' test:stories
bun run --filter '@ideaf/web' test:stories
```

Storybook: `bun run --filter '@ideaf/web' storybook` (port 6007) for `Ideas/IdeaPage` and the focus view; `bun run --filter '@ideaf/ui' storybook` (port 6006) for `Comments/CommentCard` and `Comments/CommentGutter`.

To try it in a browser: `scripts/test-ui.sh up`, then `scripts/test-ui.sh seed` if the data is fresh. The site is at http://localhost:28080 (sign in as `admin@example.com`; the code arrives at http://localhost:28025).

| Idea | Why it's useful |
|---|---|
| Your ideas, "Handbook: being on call" | One long file with many threads, several close together: the fit rule |
| Mobile, "Offline mode for the field app" | Two files, threads on both, one on a whole file |
| Mobile, "Crash reporting with symbol upload" | A suggested edit |

Each step is done when it holds at 1440, 1100 and 700px wide, in the light, dark and contrast themes, with reduced motion set, on the page, on the page while editing, and in the focus view.

## Bring these back; don't decide them

The first two block a step. The rest are the design's open questions.

- **Before step 3:** an opened card over its neighbors, or pushing them down. Show both.
- **Before step 5:** the file's header line as the home for whole-file comments (option 1), or one of the other three in the design.
- Whether color belongs on pointing as well as on opening, for the block's rectangle.
- One size for a whole run, or a size per card (yours, or the newest, kept bigger).
- Whether the app knows what each person has seen in a thread. Nobody has checked. The dots and a "For you" filter depend on it.
- Several blocks in one comment, by dragging down the margin.
- Whether `add_comment` takes a block in the same release as the page.
- The header line on an idea with one file: always, or only when there are several.
- Resolved comments show only in the List. Whether authors want them beside the text on request.
- Anything under "Decided" that the code makes impractical.

## Not in this work

- Comments on the idea as a whole. They stay in the idea's activity.
- "Not in this version" comments in the focus view.
- Changing what a suggested edit is or how it's decided.
- Live co-editing and the Milkdown page editor's own work.
- Faces-only and hidden modes for the whole page (the design's option C). The fit rule is instead of them.
