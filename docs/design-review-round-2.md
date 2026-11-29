# UI design review, round two

**Date:** 16 November 2026. **Reviewed:** the web app on `fix/suggestion-buttons-wrap` (2d752b1), running as the test-ui Compose with its seed data, signed in as the site admin (Riley Chen). This follows [the first review](design-review.md), whose 33 suggestions are all marked done; I went back through every page those changes touched, at 1440, 1280, 1024, 820 and 390px wide, in the light and dark themes.

The changes did what they were meant to. The idea's document now has a 640px measure at 1440px (it was 432px) and 528px at 1280px (it was 272px). Home answers "what's waiting on me" in its first card. The overview reads description, then activity, with the review beside it. The inbox scans in one pass, lists have counts and filters, the sign-in page and the emails look like the product, and phones have a top bar. None of the 33 was done in name only.

What's left falls into three groups: a few places where a new layout breaks at a width nobody looked at, the phone layouts (which got a top bar but still spend their first screen on chrome), and some second-order roughness that only shows now the big problems are gone. Callout numbers in each figure match the list under it; everything is ranked in one table [at the end](#every-finding-ranked).

## Fix first

These are breakages, not taste.

1. **The inbox's title column collapses below about 1200px.** The idea's title gets 213px at 1280px, 143px at 1180px, 63px at 1100px and 51px at 1024px, where it wraps one word to a line with the status pill on top of it. See [The inbox](#the-inbox).
2. **A team's settings scroll sideways on a phone.** The page is 580px wide on a 390px screen, because the six tabs don't wrap or scroll. See [Phones](#phones).
3. **The idea's rail shows "Contents" with nothing under it at 1024px.** The links are there but have no size. See [Files at tablet width](#files-at-tablet-width).
4. **"Review" in the document's toolbar goes to the overview and opens nothing.** The reader leaves the document and has to find "Give your review" themselves. See [The overview](#the-overview).
5. **The review and close dialogs have the stretched segmented control** that #94 fixed for Open | Closed. See [Dialogs](#dialogs).
6. **Opening the editor reflows the document.** Paragraphs move 15px right and narrow from 640px to 613px, so lines break in different places from the ones the reader was just looking at. See [Editing](#editing).

## The inbox

![The inbox at 1024px wide](design-review/r2-inbox.png)

1. **The title column is whatever's left over**, and at this width that's 51px. The status, reason and time columns keep their fixed widths, and so does the filter column, so the one column that carries the information is the one that gives. Give the title a minimum (16rem or so) and let the others yield: the reason can move under the title as a second line, and the time can shorten to "34m".
2. **The status pill overlaps the title** once the title wraps, and at 1440px "Changes in progress" is wider than its column and touches "Participating". Size that column to the longest status.
3. **The filter column should fold before the list does.** Under about 1100px, make it a row above the list: Inbox, Unread and Done as tabs, and Why and Teams as two selects.

Three smaller things on this page, at any width:

- **Unread and read are the wrong way round to the eye.** Unread rows are tinted with a bold title; read rows are white. White reads as "fresh" and tinted as "dealt with", which is how GitHub does it (I'm going from memory of GitHub here, as in round one). Bold alone, plus a dot, would say unread without the tint.
- **The row icons are text characters**: a quote mark, an arrow and a question mark. The question mark, on "asked for your review", reads as "unknown". An eye or a tick-in-a-box would say review.
- **The list's card has no bottom edge.** The last row ends without the border and rounded corners the top has.

## Phones

![Files, Ideas, the inbox and a team's settings at 390px wide](design-review/r2-phone.png)

The top bar from #96 is right, and the menu behind it works. What's under the bar hasn't been rethought for the width yet: on three of these four pages the first screen is mostly controls.

1. **The idea's Files page has no Menu button.** Every other page has one; here the bar has only the logo and Notifications, so the way out is Home.
2. **The contents list is always open**, above the document. On a phone it wants to be a "Contents" disclosure, closed to start with.
3. **The document's heading starts 523px down an 844px screen**, after the rail, the toolbar and a notice that comments come after the document. The notice could be a link beside the file name ("1 comment ↓") and do the same job in one line.
4. **Ideas spends its first screen on filters.** Search, Author, Team, Reviewer and Drafts only each take a row, and the first idea starts at 492px. Put the filters behind a Filters button that shows how many are set.
5. **The inbox's filter column comes first**, all ten rows of it, so the first notification starts 554px down. The fold from callout 3 in the inbox section fixes this too.
6. **Each notification is five lines**: team and title, who did what, the status pill, the reason, the time. The pill and the reason can share a line with the time.
7. **A team's settings tabs run off the side** and take the page with them: "Approval requirements" wraps and is cut off, and the whole page scrolls sideways. Let the tab row scroll on its own.
8. **The sort select and "Add someone" are off-screen** for the same reason. The member rows themselves, with "Role:" and "Joined:" labels, are fine.

Idea cards are also tall on a phone: about 230px each, because the status, requirement, thread count and reviewers each get their own line. That's the same density point as on the desktop, below.

## Files at tablet width

![The Files page at 1024px wide](design-review/r2-files-tablet.png)

Comments beside the text at this width (#111) is the right call, and the document keeps a good measure.

1. **"Contents" has no list.** At 820px the list is there and at 1440px it's there; at 1024px the heading stands alone above an empty band. Show both or neither. (Neither is fine here: the rail is a band across the top at this width, and a disclosure would serve.)
2. **The two comment filters stack** because the second is too wide for the row.
3. **Source, Review and Edit are 19px tall**, as are the inbox's "Mark all as read" and "Mark all as done" and the buttons in the comment and suggestion forms. That's small for a mouse and too small for a finger; 24px is the usual floor, and the app's own medium button is already bigger. I'd use the medium button in the toolbar and keep the small one for inside cards.

## The idea's document

![The Files page at 1440px, on an idea with anchored comments](design-review/r2-comments.png)

This page is the biggest improvement of the lot, and most of what follows is finish.

1. **The comments column is empty above the first anchor.** Threads now line up with the text they're on, which is what a reader wants, and the cost is this gap when the first comment is halfway down. It's a good place for the whole-file comment box, which today is a button out of sight at the end of the panel.
2. **The toolbar's buttons** are the small size (see above), and "Finish your review (1)" is the only one with any weight. When there's no review in progress, nothing in the toolbar says which of Source, Review and Edit is the main thing to do.
3. **The title is cut short** ("Offline mode for the fiel…") in a rail with room for two lines. Let it wrap.
4. **There's a blank row under "Contents"**, about 30px, before the first heading.
5. **The comment filters change width** with what's chosen: "Anyone" is 192px here and about 105px once a form is open beside it. Fixed widths would stop the jump.

Three things the figure doesn't show:

- **The rail's head has the logo and Notifications and nothing else.** That was the trade for the width and it's the right one, but a "← Mobile" link back to the team, where a breadcrumb would be, costs one line and saves a trip through Home.

- **The selection's highlight goes when the comment form opens.** The quote is in the form, in italics, but the document no longer shows what you're commenting on. Keep the text marked until the comment is sent or cancelled.
- **The selection menu covers the line above the selection.** That's the usual place for it and I'd leave it, but it sits at the selection's left edge and hides the start of the previous line, which is often the sentence you were reading. Centring it over the selection hides less.

## Editing

![The editor with one block open](design-review/r2-edit.png)

The block editor now fits its block and uses the reading face (#101), and "Save to draft", "Commit as v3" and "Close editor" say what they do (#117).

1. **The text moves when the editor opens.** In reading mode this paragraph starts at 344px and is 640px wide; in the editor it starts at 359px and is 613px wide, so "With six nodes, the scan" becomes "With six nodes, the" and every line after it shifts. The toolbar goes too, and the heading jumps up 48px. Keep the measure the same in both modes: give each block its hover padding with a negative margin, not by shrinking the text.
2. **The comments column becomes instructions.** That's a reasonable use of it, but the open threads are what an editor is usually answering, and they vanish. Keep the threads under the instructions, read-only if need be.
3. **"Save to draft" and "Cancel" are the 19px buttons** again, under a block of 20px text.

## The overview

![An idea's overview](design-review/r2-overview.png)

1. **Each review appears twice**: in the Review column and again in the activity, with the same words. The column is for state, so I'd keep the name, the state and the version there and leave the summary to the activity. That also shortens the column enough for "Give your review" to stay on screen.
2. **The comment box at the end gives no sign of how to send** until you type, when "Add to your review" and "Comment" appear. Show the Comment button, disabled, from the start.
3. **Removing a reviewer is a bare ×** beside "Not yet": a small target, next to the state people come here to read. (I didn't click it, so I can't say whether it asks first.) A menu on the row ("Remove", and later "Ask again") would match the members table.
4. **"Give your review" is where the toolbar's Review should lead.** It opens a dialog, so the Files page can open the same dialog over the document. Today its Review link goes to this page and stops, and the reader has lost their place.

## Dialogs

![The review dialog](design-review/r2-dialog.png)

1. **The Approve | Request changes | Reject control's border runs the width of the dialog.** The Accepted | Rejected control in the close dialog does the same. It's the fix from #94 applied to one more component, or better, to the shared one.
2. **The review dialog has no Cancel**; the close dialog has one. Both have the × in the corner. Pick one pattern; I'd give both a Cancel.

Sharing as a dialog (#115) works well, and so does the account menu (#113).

## Idea lists

![The Ideas page at 1440px](design-review/r2-ideas.png)

1. **The narrow pages are centred and the wide ones aren't.** Ideas, a group's page, team settings and Not found sit in an 800px column in the middle; Home, the inbox, a team's page and an idea's overview start at the left. Going from Home to Ideas moves the heading 160px to the right. Start every page at the same left edge.
2. **The filters are a second search form.** Three text boxes, a link and a checkbox sit under the search box, and "Asked of me" disappears once it's set, replaced by "Clear filters" on a new row that pushes the list down. GitHub and GitLab both put filters in one bar as menus (Author ▾, Team ▾, Reviewer ▾) that show their value when set; that takes one row, and the "Asked of me" shortcut becomes the first item in the Reviewer menu.
3. **The count line repeats the subtitle**: both say "the most recently changed first".
4. **A card's right side is four stacked lines**: status, approvals, threads, reviewers. Four ideas fit at 1440×900, where the first review counted about five at 800px high, before the filters. Put the thread count in the left-hand line with the author and version, and the reviewers beside the status, and a card drops from about 125px to about 90px.
5. **Searching hides the filters and the tabs.** Type "queue" and the filter row and Open | Closed both go, so a search can't be narrowed to a team or to open ideas. If search is a separate mode that covers everything, say so in the count line ("1 idea matches, open or closed"); better, let them combine.

The match highlight in search results, here and in the sidebar's quick search, is the same amber underline that marks commented text in a document. A plain bold would keep the two apart.

## Email

![A notification email](design-review/r2-email.png)

The title, the "why you're getting this" line, the quoted comments and the button (#112) make this a different email from the one in round one.

1. **"Suggested an edit" quotes the reason, not the edit.** The reader can't tell what Maya wants changed. Show the old and new text, struck through and underlined as the app does.
2. **The button reads "View Move background jobs to a queue".** Two verbs in a row. "Open the idea" is enough, as the title is at the top.
3. **The footer links are browser blue**, the one thing left that isn't the app's palette.
4. **Events with nothing to quote sit at the same weight as comments.** "Made v2" and "accepted a suggestion" could be one grey line between the comments, as the app's activity does.

The sign-in code email is a sentence, a large code and a line about ignoring it, which is all it needs.

## Smaller things

- **Home's summary line isn't links.** "1 idea waiting on your review · 3 ideas with unread updates" is the obvious thing to click.
- **Home's review card says it twice**: a "You're asked" chip and "Review:" with your own avatar.
- **The sign-in page's email box is grey-filled**, which reads as disabled next to the app's white inputs.
- **Not found's search box** is about half the width of the card above it.
- **A group's "Used in approval requirements" line** runs the full width of the column at 1440px, with a grey clause on the end. Two lines, the second in grey, would read better and hold at any width.
- **Approval requirements** show Save and Discard only once something has changed (good), but nothing on the untouched form says changes will need saving. A disabled Save from the start would.

## What I didn't check

The high-contrast theme, the consent and token pages, a person's settings page, the source view and the comparison view beyond its header. Dark held up on Home, the overview, Files, the inbox, team settings and the comparison. I didn't send a comment, submit a review or commit an edit, so nothing here is about what happens after those; the seed data is as it was, apart from an editing draft I opened on `platform/idea/2` and didn't change.

## Every finding, ranked

Impact and effort mean what they did in round one (S: a day or less, M: a few days).

| # | Finding | Where | Impact | Effort | Status |
|---|---|---|---|---|---|
| 1 | Give the inbox's title column a minimum width; let reason and time yield; size the status column to the longest pill | Inbox | High | S | Done (inbox) |
| 2 | Let the team settings tabs scroll on their own; wrap the members toolbar | Team settings, phone | High | S | Done (shell) |
| 3 | Open the review dialog from the Files toolbar, over the document | Files | High | S | Done (files) |
| 4 | Keep the document's measure the same in the editor | Editing | High | S to M | Done (editor) |
| 5 | Fix the empty "Contents" at 1024px | Files, tablet | Medium | S | Done (files) |
| 6 | Fix the stretched segmented control in the review and close dialogs | Dialogs | Medium | S | Done (overview) |
| 7 | Phone Files: a Menu button, contents as a disclosure, the comments notice as a link | Files, phone | Medium | M | Done (files) |
| 8 | Phone Ideas and inbox: filters behind a button or folded into a row | Lists and inbox, phone | Medium | M | Done (lists) |
| 9 | One filter bar of menus on idea lists; search and filters combine | Lists | Medium | M | Done (lists) |
| 10 | Shorter idea cards: threads on the left line, reviewers beside the status | Lists | Medium | S | Done (lists) |
| 11 | Start every page at the same left edge | Shell | Medium | S | Done (shell) |
| 12 | Reviews once: state in the column, words in the activity | Overview | Medium | S | Done (overview) |
| 13 | Fold the inbox's filter column into a row under about 1100px | Inbox | Medium | M | Done (inbox) |
| 14 | Use the medium button in the document toolbar, the editor and the inbox's bulk actions | Throughout | Medium | S | Done (editor) |
| 15 | Keep the selection marked while its comment form is open | Files | Medium | S | Done (files) |
| 16 | Keep open threads visible in the editor | Editing | Low | M | Done (editor) |
| 17 | Whole-file comment box at the top of the comments column | Files | Low | S | Done (files) |
| 18 | Email: show the suggested change, shorten the button, colour the footer links, quieten bare events | Email | Low | S | Done (email) |
| 19 | Inbox: swap the unread and read treatments, draw the icons, close the card's bottom edge | Inbox | Low | S | Done (inbox) |
| 20 | Rail: let the title wrap, a link back to the team, close the gap under "Contents" | Files | Low | S | Done (files) |
| 21 | A menu for removing a reviewer; a visible Comment button on the idea's comment box; Cancel in the review dialog | Overview | Low | S | Done (overview) |
| 22 | The smaller things above | Throughout | Low each | S each | Done (smaller) |
