# Handoff: build the reader view

**Date:** 17 November 2026. **For:** whoever builds it. **Starts from:** `feat/app-bar` at 5b0d319 (the app's bar is in, and the file toolbar's sticky bug is fixed), or `master` once that has landed.

## What you're building

A reader view for an idea's Markdown files: a full-window mode with nothing but the documents. Each file is a page on its own sheet, all in one scroll, with the pages' names down the left. Comments are off until asked for, and can be acted on when they're on. Entering, leaving and toggling comments are animated.

The design was agreed over several rounds with a working mockup. Your job is to build what was agreed, not to redesign it.

## Read these first

| What | Where |
|---|---|
| The design: every size, rule and behaviour | [design-reader-view.md](design-reader-view.md) |
| What it looks like | `docs/design-review/reader-*.png` (seven figures, all shown in the design) |
| The mockup's styles, for exact values | [design-review/reader-view-reference.css](design-review/reader-view-reference.css) |
| House rules for code, commits and pull requests | `AGENTS.md`, `CONTRIBUTING.md` |

Where this handoff and the design disagree, the design wins; tell the person who gave you this.

## How to work

- Branch in this checkout as `feat/reader-view`. Don't create a worktree unless you're asked to.
- Don't commit or push until you're asked to. When you do, follow the commit rules in `AGENTS.md`: a scoped title (`feat(web): …`) and a body that says why.
- Every `if`, `else`, `for`, `while` and `do` body is a block in braces on its own lines. `bun run format` fixes layout.
- It's alpha: no compatibility shims. Nothing here needs a schema or API change.

## What's settled

Don't reopen these while building. If one turns out to be impossible, stop and say so.

- A page is one `.md` file. Sheets are visibly separate, in one scroll.
- The page list is file names, with the current page's second-level headings under it.
- Comments are off on entry. Only open threads show.
- Threads can be acted on: Reply, Resolve, Delete, and Accept as a new version, Add to draft and Reject on a suggested edit.
- A thread's buttons take no room at rest. They open at its foot after the pointer rests on it for 120ms, or when focus is inside it, over 220ms. The thread grows over what's below; nothing else moves.
- A new comment needs comments on: then selecting text offers Comment and Suggest.
- The reader has its own address (`view=reader` on the Files address). Back, Esc and the Exit button leave.
- No text-size, typeface or width controls.
- Entering and leaving carry the text you were reading: it never jumps and is never on screen twice.

## Build order

Each step leaves the app working and is a sensible commit. Add or extend stories with the step that needs them.

1. **The reader, plain.** The `view` search parameter in `files.tsx` and `links.ts`. The "Reader view" button in `DocToolbar`, absent while editing or comparing. A new `ReaderView` drawn in a portal over the whole window: the top line (title, version, Exit), and a sheet for every Markdown file with its head ("offline.md", "1 of 2"). Esc, Exit and Back leave, to the file that was at the top. The page beneath is `inert`. No animation yet.
2. **The page list.** Files down the left, the current page marked, its headings under it, the current heading marked. Clicking scrolls. The scroll-spy line is 140px down the window.
3. **Comments, read.** The toggle with its count. Each page's open threads in a column beside its sheet, level with their text, pushing down, never overlapping. Highlights in the text only while comments are on. Counts beside headings in the page list. The toggle's animation.
4. **Comments, acted on.** The Files tab's handlers on each thread. The buttons hidden until hover or focus. Reply opening and closing. A resolved, rejected, deleted or accepted thread leaving, and the others closing up.
5. **New comments.** The selection menu on a sheet while comments are on.
6. **The carry.** The entering and leaving animation.
7. **Narrower windows.** The rules under "Narrower windows" in the design.

Steps 1 to 3 are the bulk of the value. If something has to slip, it's 7, then 5.

## Where the code is

The design has a table of every file. The short version:

- All the data is already loaded by `IdeaView.tsx`: `filesQuery` has every file's text, `outlineQuery` every file's headings, and the comments are the live collection it reads. Nothing new is fetched.
- `IdeaView` works on one file at a time today (`shown`, `file`, `anchorOf`, `suggestionOf`, and `place(thread, file)` over one `FileView`). The reader needs the same things for each file. Expect to lift those into something that takes the file as an argument.
- `MarkdownView` has `idPrefix` for a page that shows more than one file. Use it, one prefix a page.
- `CommentCard` and `SelectionMenu` are used as they are. Hiding the buttons is the reader's CSS around the card.
- `layoutNotes` in `packages/ui/src/comments/gutter.ts` is the rule for threads pushing each other down. `CommentGutter` is built for a panel that scrolls apart from the document, so use the rule and not the component.
- Layering: the app's bar is `z-index: 20`, menus 40, tooltips 60, toasts 90. The reader goes between the bar and the menus.

## The three pieces of logic

These are from the mockup, in plain DOM terms. They're here so the behaviour is unambiguous, not to be pasted.

**Which page and heading are current.** Run on scroll.

```ts
const line = reader.getBoundingClientRect().top + 140
const page = rows.findLast((row) => row.getBoundingClientRect().top <= line) ?? rows[0]
const heading = [...page.querySelectorAll('.prose h2')].findLast((h) => h.getBoundingClientRect().top <= line)
```

**Where each thread sits.** Run for each page when its threads change, when the sheet's size changes, and after fonts load.

```ts
let floor = 0
for (const { note, mark } of threads.sort(byPositionOfMark)) {
  // a whole-file thread has no mark: it starts at the top
  const level = mark ? mark.getBoundingClientRect().top - sheet.getBoundingClientRect().top - 12 : 0
  const top = Math.max(level, floor)
  note.style.top = `${top}px`
  floor = top + note.offsetHeight + 12
}
// the row is at least this tall while comments are on, so the next sheet starts below the last thread
column.style.setProperty('--notes-h', `${floor}px`)
```

**The carry.** `from` is the Files tab's text, `to` is the same file's text in its sheet, measured after the reader has been scrolled to that file.

```ts
const a = from.getBoundingClientRect()
const b = to.getBoundingClientRect()
const there = `translate(${a.left - b.left}px, ${a.top - b.top}px)`
const bare = { backgroundColor: 'transparent', borderColor: 'transparent', boxShadow: '0 0 0 transparent' }
const options = { duration: 300, easing: 'cubic-bezier(.4, 0, .2, 1)' }

// entering: the sheet starts where the Files tab's text was, with no fill, and travels home
sheet.animate([{ transform: there, ...bare }, { transform: 'none' }], options)

// leaving: from where it's showing now back to the Files tab's place, losing its fill, and holding there
sheet.animate([{ transform: showingNow }, { transform: there, ...bare }], { ...options, fill: 'forwards' })
```

If `a.top - b.top` is more than 600px either way, skip the carry and fade the sheet instead.

## Traps

Things that went wrong, or nearly did, while building the mockup.

- **The text column has to be exactly 40rem**, the Files tab's measure. Any other width re-breaks the lines and the carry visibly re-flows the paragraph.
- **Double text.** Hide the Files tab's text at the first frame of entering (a zero-length change), and when leaving show it again only when the sheet has arrived (a zero-length change after a 300ms delay). The reference CSS does this with `transition: opacity 0s linear var(--d)`.
- **Opening the address directly has nothing to carry from.** No animation in that case.
- **The hover growth must not re-run the thread layout.** If a thread's height is watched with a `ResizeObserver`, opening its buttons will count as a change and push the threads below down, which is the one thing the design says can't happen. Lay threads out from their height with the buttons closed.
- **The reply box is the opposite:** it does change the layout, and the threads below move.
- **Lay out again after the fonts load.** Thread heights and mark positions measured in a fallback font are wrong by a line or two.
- **A horizontal scrollbar flashes** when comments turn on, because threads start 1.25rem to the right. The reader's scroller is `overflow-x: hidden`.
- **The thread column's minimum height applies only while comments are on.** Otherwise hidden threads leave gaps between sheets.
- **Leaving with comments on.** Turn comments off without animating the sheets' slide, measure, then run the carry from where the sheet was showing. Animating both at once lands the sheet 88px off.
- **Cancel what's running** before starting another change. Two overlapping carries leave a sheet stuck part-way.
- **Heading IDs are prefixed** in the reader. The scroll-spy and the page list use the prefixed IDs. Check that a link inside a document to one of its own headings still lands.
- **Touch screens have no hover.** Under `@media (hover: none)` the buttons are always shown, and the layout uses that height.
- **A new version can arrive while you read.** `IdeaView` already follows the latest and says so in a toast. The reader should stay on the same page and heading when its sheets re-render.

## Checking your work

Commands, from the repository's root:

```sh
bun run typecheck
bun run lint
bun run test
bun run --filter '@ideaf/web' test:stories
```

To try it in a browser: `scripts/test-ui.sh up`, then `scripts/test-ui.sh seed` if the data is fresh. The site is at http://localhost:28080 (sign in as `admin@example.com`; the code arrives at http://localhost:28025). Three seeded ideas cover the cases:

| Idea | Why it's useful |
|---|---|
| Mobile, "Offline mode for the field app" | Two files, threads on both, one on a whole file, one of your own pending |
| Your ideas, "Handbook: being on call" | One long file, eleven threads, several close together |
| Mobile, "Crash reporting with symbol upload" | A suggested edit |

It's done when every line under "How to tell it's right" in the design holds, in the light and dark themes, and with reduced motion set.

## Bring these back; don't decide them

- `CommentCard` can't have its buttons hidden from outside without changing it.
- An idea can hold files that aren't Markdown, and it isn't clear what the Files tab does with them.
- Esc is already taken by something that can be open in the reader (a menu, the selection menu), and the order of what it closes isn't obvious.
- The carry can't be made to look right with the real components, and a plain cross-fade is the alternative.
- Anything in "What's settled" that the code makes impractical.

## Not in this work

- Whole-file and section comments from the reader, and finishing a review from it.
- Resolved and outdated threads.
- Comparing versions or the Markdown source in the reader.
- Text controls.
- A reader for the Overview tab.
- Remembering whether comments were on.
