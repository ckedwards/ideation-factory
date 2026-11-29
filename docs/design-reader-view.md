# Design: a reader view for an idea's files

**Date:** 17 November 2026. **Written against:** `feat/app-bar` at 5b0d319, which has [the app's bar](design-app-bar.md). To build it, start from [the handoff](handoff-reader-view.md). **Status:** built in #147, and renamed focus view in #148. Editing in it waits for the Milkdown page editor ([rich text](design-rich-text.md)): an Edit button in the top line will open the whole draft, with its changes, Preview, Commit and Discard in the side column. Six choices of mine are listed under [Choices to confirm](#choices-to-confirm); they're written into the rest as if settled.

The figures are from a working mockup built from the app's real documents, comments and styles at 1440×900. Sizes below are what the mockup uses.

## What this is

A way to read an idea's Markdown files with everything else out of the way, like a browser's reader view. Each file is a page on its own sheet, one under the other in a single scroll. The pages' names are down the left. Comments are hidden until asked for. Getting in and out is animated, and so is showing and hiding comments.

![The reader view on an idea with two files](design-review/reader-pages.png)

## What's been asked for

- A minimal mode that removes anything not needed for reading.
- Comments can be turned on and off, and animate in and out.
- Comments can be acted on in the reader: replied to, resolved, and a suggested edit accepted or rejected. Their buttons can stay hidden until the pointer is on them.
- Pages are visibly separate, but in one scrollable list. A page is one `.md` file.
- A minimal page navigation on the left.
- Entering and leaving the reader view is animated.

## Choices to confirm

1. **A new comment needs comments on.** With comments showing, selecting text offers Comment and Suggest as the Files tab does. With them hidden, selecting text only selects.
2. **A thread grows over the one below it while you point at it.** Its buttons take no room at rest. The alternative is to keep an empty line for them at the foot of every thread.
3. **Only open comments show.** Resolved and outdated ones stay on the Files tab.
4. **The page list shows file names**, as the Files tab's list does, not each file's first heading.
5. **It has its own address**, so a link can open an idea straight into the reader and the browser's Back leaves it.
6. **No text controls.** No size, typeface or width settings; the document's own type is used.

## Getting in and out

**In:** a "Reader view" button in the file's toolbar (`DocToolbar`), first in its actions, before Source.

![The Files tab with the Reader view button in the file's toolbar](design-review/reader-entry.png)

- It's there when reading the latest version or an older one (`?v=`).
- It isn't there while the editor is open or while comparing versions.
- It opens on the file you were on, as far down that file as you had scrolled.

**Out:** the "Exit reader view" button at the top right, the Esc key, or the browser's Back. You land on the Files tab, on the file whose page was at the top of the reader.

**Address:** the Files address with one more search parameter, `view=reader`, alongside the existing `file` and `v`. `file` says which page to open on. Entering pushes a history entry, so Back exits. The existing `comment` parameter is ignored in the reader.

## What's on the screen

Everything is drawn over the whole window, above the app's bar and the idea's bar. The page underneath is `inert` while the reader is open.

**The ground** is `--surface-2`. The sheets are `--surface`. That contrast, with the gap between sheets, is what makes the pages read as separate.

**A line across the top**, which stays as the page scrolls. It has no border and the ground's colour behind it.

- Left: the idea's title (`--font-display`, `--text-md`, weight 600, `--ink-2`), then its version and age in small `--ink-3`, as the idea's bar writes them ("v1 · 22h ago").
- Right: a **Comments** toggle with the count of open comments across all the pages, then **Exit reader view** with "Esc" beside it as a hint.

**The page list**, down the left, 13rem wide, `--space-5` from the edge. It stays in place as the pages scroll, and it's out of the layout's flow so the sheets centre on the window, not on what's left beside the list.

- One row a page: its number, then its file name. `--text-sm`, `--ink-3`.
- The page at the top of the window is marked: `--ink`, weight 600.
- That page's second-level headings open under it, indented, in `--text-xs`, with a hairline down their left. The heading you're in has an accent bar on that line and `--ink` text.
- Clicking a page or a heading scrolls to it smoothly.
- While comments are on, each heading shows its count of open comments, in the same yellow pill the Files tab's contents use.
- "The page at the top" is the last page whose top edge is above a line 140px down the window. The same line picks the heading.

**The pages**, one sheet a file, in the order the Files tab lists them.

- A sheet is 46rem wide: `--space-7` of padding each side of a 40rem text column. **The text column must be the same 40rem as the Files tab's**, so the lines break in the same places and the text can be carried between the two without re-flowing.
- Hairline `--rule` border, `--radius-lg` corners, `--shadow-sm`.
- `--space-6` between sheets, and 6rem of ground after the last one.
- At the head of each sheet, above a hairline: the file's name on the left in the mono face, "1 of 2" on the right, both `--text-xs`, `--ink-3`.
- Then the document, drawn exactly as the Files tab draws it (`MarkdownView`), without the comment highlights.

An idea with one file is one sheet, and the page list is that file and its headings.

![A long single file, with comments on](design-review/reader-long-file.png)

## Comments

Off when the reader opens. The toggle is a pressed button (`aria-pressed`).

![The reader with comments on](design-review/reader-comments.png)

**With comments on:**

- The sheets move left to make room. At 1440px they go from centred (their left edge at 352px) to 264px, just clear of the page list.
- Each page's threads are in a 22rem column to the right of its sheet, with a 1.5rem gap.
- A thread on a piece of text sits level with that text. If the thread above it is in the way, it sits under that one, 12px below. This is the Files tab's rule (`layoutNotes` in `packages/ui/src/comments/gutter.ts`).
- A thread on a whole file comes first on that page, under a small "On the whole file" label. A thread on a section sits level with the section's heading.
- The text a thread is about is highlighted in the sheet, as on the Files tab.
- Clicking a highlight marks its thread, and clicking a thread marks its highlight (the Files tab's "active" look).
- If a page's threads run longer than its sheet, the next sheet starts below the last thread.

![Scrolled to the second page, with a comment on the whole file](design-review/reader-second-page.png)

**What a thread shows:** who, when, the text, and its replies, as `CommentCard` draws them. A suggested edit shows its change. Your own pending comments show with their "Pending" tag.

**Acting on a thread.** Everything a thread can do on the Files tab it can do here, with the same rules about who may: Reply, Resolve, Delete, and on a suggested edit Accept as a new version, Add to draft and Reject.

![A suggested edit's thread at rest, and with the pointer on it](design-review/reader-thread-hover.png)

- **The buttons take no room at rest.** A thread is its words and nothing else, so a column of comments reads as text.
- **They open at the thread's foot** when the pointer has rested on it for 120ms, when keyboard focus is inside it, or when it's the active thread. The pause is so that moving the pointer across the column doesn't set each thread off in turn.
- **The thread grows downward over whatever is below it**, lifted on `--shadow`. Nothing else moves. It covers the top of the next thread while it's open.
- **On a screen with no hover** (`@media (hover: none)`), the buttons are always shown, and the threads are laid out with them.
- **Reply** opens the reply box in the thread. That does change the thread's height for good, so the threads below it move down, and back up when it closes.
- **Resolve, Reject and Delete** take the thread out: it fades to the right, its highlight leaves the text, the counts drop, and the threads below move up.
- **Accept as a new version** makes the new version, as on the Files tab. The reader stays open and shows it: the thread goes, and the changed words flash in `--ins-bg` for a moment where they now are. **Add to draft** says so in place of the buttons.

**A new comment.** With comments on, selecting text in a sheet shows the Files tab's selection menu (Comment, Suggest, and adding to your review). With comments off, selecting text only selects. Commenting on a whole file or a section stays on the Files tab.

**Which threads:** the open ones, placed in the version being read. On the latest version that's the live collection the Files tab uses, so a comment made by someone else while you read appears. A thread whose text is no longer in the file isn't shown.

## How it moves

All of it uses one curve, `cubic-bezier(.4, 0, .2, 1)`.

| When | What happens | Time |
|---|---|---|
| Entering | The app's bar, the idea's bar and the tabs fade and lift 1.5rem. The left column fades and slides 2rem left; the right column 2rem right. The file's toolbar fades. The ground's colour fades in. The top line fades in. The text you were reading is carried to the centre on its sheet (below). Other sheets fade in, rising 2.5rem. The page list fades in, sliding 0.75rem from the left, starting a third of the way through. | 300ms |
| Leaving | The same in reverse. | 300ms |
| Comments on | The sheets slide left. Each thread fades in and slides 1.25rem from the right, starting 30ms after the one above it (the delay stops growing after the eighth). The highlights fade in. The counts in the page list fade in. | 240ms |
| Pointing at a thread | After 120ms, its buttons open at its foot and it lifts on a shadow. They close when the pointer leaves. | 220ms |
| A thread dealt with | It fades out to the right. The threads under it move up. An accepted edit's new words flash green in the text. | 240ms |
| Comments off | The threads fade out together, with no stagger. The highlights and counts fade. The sheets slide back to the centre. | 240ms |

![Part-way through entering, and part-way through leaving](design-review/reader-motion.png)

**Carrying the text.** The point of the entering animation is that the words you were reading don't jump or blink.

1. At the first frame, the Files tab's text is hidden and the reader's sheet for that file is placed so its text is exactly where the Files tab's was. The two have the same column width, so they match line for line.
2. The sheet starts with no fill, border or shadow, and gains them as it travels to its place. Its head (the file name and "1 of 2") fades in.
3. Leaving runs the other way: the sheet travels from where it is to where the Files tab has that file's text, losing its fill as it goes. When it arrives, the Files tab's text is shown and the reader is removed.

The mockup does this with a measured start position and the Web Animations API. The View Transitions API would also do, if it gives the same result: one copy of the text on screen at every frame.

**When it can't be carried.** If the text would have to travel more than 600px (the Files tab was scrolled somewhere the reader isn't), the sheet fades in or out in place.

**Leaving with comments on.** The threads fade as they do when toggled off. The sheet is carried from where it was showing, to the left of centre, straight to the Files tab's position.

**Reduced motion.** With `prefers-reduced-motion: reduce`, nothing moves or fades: each change happens at once.

**Changing your mind.** Toggling or leaving while something is still moving cancels it and starts the new change from the settled state.

## Narrower windows

The figures and sizes above are for 85rem (1360px) and wider, where the page list, a sheet and the threads fit side by side.

- **62.5rem to 85rem:** the page list isn't shown down the side. It's behind a "Pages" button at the left of the top line, opening as a menu. Sheets and threads keep their widths while they fit; below 71rem the thread column narrows to 18rem.
- **Below 62.5rem:** the sheet takes the window's width less a gutter. With comments on, a page's threads are listed under its sheet, each with the text it's about quoted above it, in place of sitting level with it. They fade in; nothing slides.

## Keyboard and screen readers

- Entering moves focus to the reader, which is a region labelled "Reader view". Leaving returns focus to the Reader view button.
- Tab order: Comments, Exit, the page list, then each page followed by its threads. Tabbing into a thread opens its buttons, as pointing at it does.
- Esc exits, unless a reply box has focus, where it closes the box first. The page scrolls with the usual keys.
- The page list is a `<nav aria-label="Pages">`, with `aria-current` on the page and heading being read.
- Each sheet is an `<article>` labelled by its file name. Each thread column is an `<aside>` labelled "Comments on" and the file name, and is `inert` while comments are off.

## Where the code is

No new data is needed. `filesQuery` already holds every file of the version with its text, `outlineQuery` holds every file's headings, and the comments are the live collection `IdeaView` already reads.

| File | What changes |
|---|---|
| `packages/web/src/routes/$place/idea/$number/files.tsx` | A `view` search parameter (`'reader'` or absent), passed to `IdeaView`. |
| `…/-components/links.ts` | `files()` takes `view`, so the button and the exit can build their addresses. |
| `…/-components/DocToolbar.tsx` | The "Reader view" button, given a handler; left out when there's none (editing, comparing). |
| `…/-components/IdeaView.tsx` | Draws the reader when `view` is `reader`, handing it what it already has: the version's files, the outlines, the threads, the people, and the handlers for writing comments and deciding suggestions. Those are written for the one file being shown (`anchorOf`, `suggestionOf`, `place`); the reader needs them for whichever file a selection or thread is in. It navigates to enter and leave. |
| `…/-components/ReaderView.tsx`, `ReaderView.css` (new) | The reader itself: the top line, the page list, the sheets, the threads, the scroll-spy and the animations. Drawn in a portal on `document.body`, so it's above `AppShell`'s bar and `IdeaFrame`'s. |
| `packages/ui/src/document/MarkdownView.tsx` | Nothing to change. Its `idPrefix` exists for a page that shows more than one file, so two files with a "Why" heading don't share an ID. Give each page its own prefix. |
| `…/-components/view.ts` | Nothing to change. `place(thread, file)` already says where a thread sits in a file, or that it doesn't. Call it once a page. |
| `packages/ui/src/comments/CommentCard.tsx` | Used as it is, with the same handlers `IdeaView` gives the Files tab's threads (`commentWrites`, and its `accept`). Hiding its buttons until hover is the reader's own CSS, on the reader's wrapper around each card; the card doesn't change. |
| `packages/ui/src/comments/SelectionMenu.tsx` | Used as it is, on each sheet, while comments are on. |
| `packages/ui/src/comments/gutter.ts` | `layoutNotes` is the rule for threads pushing each other down. `CommentGutter` itself is built for a panel that scrolls separately from the document; in the reader a page and its threads scroll together, so use the rule, not the component. |

Which files count as pages: the ones the Files tab draws as documents. If an idea can hold another kind of file, it's left out of the reader and out of "1 of 2".

Add a story for the reader with two files, and one with a single long file, each with comments off and on, and with a suggested edit among the threads. The interactions worth a test: Comments shows and hides the threads; a thread's buttons appear on hover and on focus; resolving a thread removes it and its highlight; a page's name scrolls to its sheet; Esc leaves.

## How to tell it's right

- On an idea's Files tab there's a Reader view button in the file's toolbar. It isn't there with the editor open or while comparing.
- Pressing it removes both bars, the tabs, both side columns and the file's toolbar. What's left is the top line, the page list and the sheets.
- An idea with two files shows two sheets with ground between them, marked "1 of 2" and "2 of 2", in one scroll.
- The text you were looking at before pressing the button is at the same place on screen at the animation's first frame, with the same line breaks, and is never shown twice.
- Scrolling changes which page is marked in the list, and which heading under it.
- Comments are off at first, and the text has no highlights. Turning them on slides the sheets left and brings each thread in level with its text; turning them off reverses it.
- A thread shows no buttons until the pointer rests on it or focus is inside it. Opening them moves nothing else on the page.
- Reply, Resolve and Delete work on a thread, and Accept, Add to draft and Reject on a suggested edit, with the same results as on the Files tab.
- Resolving a thread removes it and its highlight, and the threads below close the gap.
- With comments on, selecting text in a sheet offers Comment and Suggest. With comments off it doesn't.
- Esc, the Exit button and the browser's Back all leave, to the Files tab on the file that was being read.
- Opening the reader's address directly shows the reader with no animation.
- With reduced motion set, nothing slides or fades.
- Light, dark and high-contrast themes: the sheets are distinguishable from the ground in each.

## Left out on purpose

- Commenting on a whole file or a section from the reader.
- Finishing your review from the reader. Comments added to a review wait, as now, for the idea's bar.
- Resolved and outdated comments.
- Comparing versions and the Markdown source in the reader.
- Text size, typeface and width controls.
- A reader for the Overview tab.
- Remembering whether comments were on.
