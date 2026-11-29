# UI design review

**Date:** 15 November 2026. **Reviewed:** the web app on `fix/idea-list-details` (570e390), running as the test-ui Compose with its seed data, signed in as the site admin (Riley Chen, `admin@example.com`).

The app's visual language is in good shape: the type, the paper-and-spruce palette, the four themes and the status pills all carry over from the prototypes and hold together. What it lacks is layout and hierarchy. Most pages are one 800px column with everything stacked in it, the idea page spends more width on navigation than on the document, and several things the prototypes worked out (a home page built around what's waiting on you, a filtered inbox, list filters, an activity feed with context) didn't make it across. The suggestions below are mostly about where things sit and what gets emphasis, not about new features.

Each section has a screenshot with numbered callouts; the numbers match the list under it. Prototype screenshots use letters. Everything is ranked in one table [at the end](#every-suggestion-ranked).

## The ten changes that would help most

1. **Done in #90.** **Give the document the width on the idea's Files page.** At 1440px the text column is 432px (about 47 characters a line); at 1280px it's 272px (about 27). Drop the site navigation on idea pages, as experiment 1 did, or collapse it to icons. See [Reading a file](#reading-a-file).
2. **Done in #91.** **Reorder the idea's overview: description first, activity second, review state in a right-hand column.** Today the review form sits above the description, and a third of the page width is empty. See [The idea's overview](#the-ideas-overview).
3. **Done in #93.** **Rebuild Home around "Waiting on your review".** It's the one question a reviewer opens the app to answer, experiment 2 led with it, and the app doesn't have it. See [Shell and Home](#shell-and-home).
4. **Done in #94.** **Add filters and counts to idea lists**: Open and Closed as tabs with counts, then reviewer, author, team and drafts. See [Idea lists](#idea-lists).
5. **Done in #95.** **Show requirement progress in list rows** ("1 of 2 requirements met") instead of a bare approval count, and label the reviewers.
6. **Done in #92 and #112.** **Style the sign-in page and the notification emails.** They're the first two things a new person sees, and both are browser-default HTML. See [Sign-in and email](#sign-in-and-email).
7. **Done in #96 and #111.** **Give phones and tablets a real layout.** On a phone the navigation fills the first screen of every page; at 1024px the idea's comments drop below the document. See [Small screens](#small-screens).
8. **Done in #97 and #98.** **Put context in the activity feed**: the quoted text a thread is about, resolved threads collapsed, and review and status events in the timeline. See [The idea's overview](#the-ideas-overview).
9. **Done in #99.** **Split the team's Settings tab** into Approval requirements, General and Access, and give requirements a Save button: today every click applies at once to ideas already in review. See [Teams, groups and settings](#teams-groups-and-settings).
10. **Done (each quick fix's PR is noted on it below).** **Fix the small breakages**: the unstyled Sharing link, the stretched Open | Closed control, redline words that run together, and the four-line editing box. They're listed under [Quick fixes](#quick-fixes).

## What I looked at

- **The app**, page by page at 1280 and 1440px wide, then at 1024px, at 390px (a phone) and in the dark theme: Home, Notifications, Ideas, Your ideas, Teams, Groups, a team's page and settings, a group's page, a person's page, your settings, and an idea's Overview, Files, Changes, Sharing and Move pages, with selecting text, commenting, suggesting, editing and closing. The sign-in page and the emails in Mailpit too.
- **The prototypes**: `experiments/experiment1` (the idea page) and `experiments/experiment2` (the rest of the site), run from their dev servers, with their write-ups.
- **GitHub pull requests and GitLab merge requests**, from memory rather than fresh screenshots, wherever the app and prototypes don't settle a question. The patterns I lean on are named where they're used.

Reading ideas while reviewing marked some of the seed's notifications read, so the badge counts in the screenshots vary.

## Shell and Home

![Home, with callouts](./design-review/01-home.png)

1. **No search in the sidebar.** Search exists only on the Ideas page, and only over titles. Experiment 2 had a quick search above the navigation (ideas, teams and groups, `/` to focus) on every page. GitHub's `/` works everywhere for the same reason: finding one known thing is the most common navigation.
2. **"Signed in as @riley."** is the page's subtitle, and it says what the sidebar's bottom corner already says. Use the line for a summary that changes: "3 reviews waiting on you · 2 ideas with unread updates".
3. **Home starts with your own ideas.** There's no "Waiting on your review" list anywhere in the app, though the inbox knows what you've been asked to review. Lead with it, then your open ideas, then what's unread.
4. **A closed, rejected idea is the second thing on Home.** "Your ideas" should be your open ideas; closed ones belong behind See all.
5. **The right third of the page is empty** at any desktop width, while the page scrolls. Experiment 2 used a second column for Unread, Needs you as a maintainer (join requests waiting) and Your teams. The app has join requests and unread counts already; they'd fit here.
6. **The account block is five separate controls**: avatar and name, a "Your settings" link, a four-way theme switch, and Sign out. The theme switch is the largest control in the sidebar and the one used least. Make the name and avatar one button that opens a menu with Settings, Theme and Sign out, as GitHub and GitLab do.

Also in the shell: "Your teams" doesn't mark the team you're in (the active item is only shown for the top-level links), and there's no **Watching** section, though watch levels are built.

For comparison, experiment 2's Home:

![Experiment 2's Home](design-review/p2-home.png)

- **A** Quick search above the navigation.
- **B** "Waiting on your review" first, each row saying why it's yours ("You're a reviewer").
- **C** Requirement progress on every row.
- **D** A second column: what needs you as a maintainer, then Unread, then your teams with their active idea counts.
- **E** Watching, with the level beside each team.
- **F** The account as one item that links to Settings.

## Idea lists

![The Ideas page, with callouts](design-review/02-ideas.png)

1. **Search covers titles only.** The placeholder is honest about it, but people will type an author's or a team's name. Experiment 2 searched title, team, author and description and ranked them in that order.
2. **Open | Closed is a segmented control stretched across the whole row**, with no counts. It looks like an empty text field with a button in it. Make them tabs with counts ("Open 12", "Closed 40"), as GitHub's issue list and experiment 2 do.
3. **"1 approval" doesn't say whether that's enough.** The idea's own page knows ("1 approval from a person ✓, an approval from any of Security ○"). The row should say "1 of 2 requirements met" or "✓ Requirements met", with the list on hover. The implementation plan notes this is waiting on reviews reaching the index; it's the single most useful thing a row could add.
4. **The reviewer chip has no label.** A violet "Design" or "Security" pill at the bottom right reads as a tag or a category. Violet was reserved for bots in the prototypes' design notes. Prefix the group of reviewers with "Review:" or an eye icon, and show people as avatars and groups as neutral chips.
5. **Rows are tall.** Each is about 125px, so about five fit on an 800px-high screen; GitHub fits about ten pull requests in the same space. The description line can go (or shrink to one truncated line beside the title), and the three right-hand lines can sit on one.
6. **No filters, no count, no pages.** Add the filters experiment 2 had (drafts, reviewer, author, team), a total ("12 ideas · recently updated first") and paging. "Reviewer: you" is the filter that matters most; it's also the "See all" target for Home's review list.

Experiment 2's Ideas page had all of this:

![Experiment 2's Ideas page](design-review/p2-ideas.png)

- **A** Tabs with counts.
- **B** Filters in one row under the tabs.
- **C** Requirement progress.
- **D** The total and the sort order.

## The idea's overview

This is the page a notification opens, so it gets the closest look.

![An idea's overview, with callouts](design-review/03-idea-overview.png)

1. **The title has no address.** GitHub shows "#123" beside every pull request's title; here the address (`platform/idea/2`) appears only in the URL and in email subjects. Show it, small and copyable, beside the title: it's what people paste into chat and what the cli takes.
2. **The status is shown twice**, as a pill in the header and as a dropdown 150px below it. Keep one. If the header pill is the dropdown for people who can change it, the Review section loses a row.
3. **The header's actions don't match each other.** "Subscribe" is a very small outlined button and "Sharing" is an unstyled link in the browser's default blue (purple once visited, and worse in the dark theme). Make both ordinary buttons, and put Close with them.
4. **The requirements checklist is good; make it lead somewhere.** The unmet rule ("An approval from any of Security") could say who can satisfy it and whether they've been asked: "Security, asked 2d ago, no review yet". GitLab's approval widget lists each rule with its approvers and who has approved.
5. **Asking for a reviewer takes a full-width row of three controls** (a kind picker, a name box and a button) for something done once or twice per idea. Collapse it behind "+ Ask for a review", and make the box one combobox that finds people and groups together. Reviewers also show no state: list each with what they've done (approved, requested changes, not yet), as GitHub's Reviewers sidebar does.
6. **The review form is always open, above the description.** Someone arriving from an email sees "Approve | Request changes | Reject" and a text box before they've read what the idea is. GitHub keeps this behind a "Review changes" button beside the files, where you are when you've finished reading. Do the same: a Review button on the Files page (it's where pending comments are made), and on the overview only a one-line prompt once you've been asked.
7. **The description is the third section.** It should be directly under the title; it's the idea's opening post.
8. **A third of the width is unused**, while Review, Description and Activity stack in one column and push the activity below the fold. A right-hand column, as on a GitHub pull request, would hold the status, requirements, reviewers, Subscribe and Sharing, and leave the main column for the description and the feed.

Scrolling down to the activity:

![An idea's activity, with callouts](design-review/04-idea-activity.png)

1. **The timeline has only versions and threads.** Reviews ("Maya Patel approved v2"), status changes, review requests and closing are in the Review section or nowhere. Put them in the feed in order, as experiment 1's feed and GitHub's Conversation tab do, so the page reads as the story of the idea.
2. **Resolved threads are shown in full.** Two of the three threads here are resolved and take two-thirds of the feed. Collapse a resolved thread to one line ("Sam Okafor · resolved · 3 comments · Show"), as both experiment 1 and GitHub do.
3. **"On jobs-queue.md" is all the context a thread gets.** There's no quote of the text it's about and no section name, so "A week isn't long enough" means nothing here. Experiment 1 showed the quoted line with the selection highlighted, the section path ("Proposal › Conflicts") and a "View in document" link. The file name should also link to the comment in place, not to the top of the file.
4. **An accepted suggestion shows only the new text**, in monospace. Show the old and new words together, as the open suggestion card does.
5. **There's nowhere to write.** Reply is the only way to say something on this page. An idea-level comment box at the end of the feed is the pattern people know from pull requests; experiment 1 left it as an open question. If idea-level comments are out, a whole-file comment box would do, as the web app has no way to add one (the cli does).

Experiment 1's feed, for comparison:

![Experiment 1's comments feed](design-review/p1-feed.png)

- **A** Filters: everything, comments only, open threads, and by author.
- **B** Events in the timeline: versions with their changed files, review requests, status changes.
- **C** A thread's header says what it's on and whether it's outdated, with the quoted text and "View in v2".
- **D** Reviewers with the version each last saw.
- **E** "What's new for them" compares from the version a reviewer last saw.

The app's Review section does more than the prototype's Details tab (verdicts, requirements, dismissing), so this isn't a call to go back; it's the feed's context and the reviewers' last-seen versions that are worth bringing over.

## Reading a file

![An idea's Files page at 1280px, with callouts](design-review/05-files.png)

1. **The site navigation stays on the idea page.** With the idea's own rail and the comments panel, that's three panes of chrome around the document: 256 + 272 + 384 = 912px. The document gets what's left: 368px at 1280px wide, 528px at 1440px. Experiment 1 had no site navigation on the idea page; its left pane was the idea's rail, with the logo leading home. Do that, or collapse the site navigation to an icon strip here.
2. **The title is on the page twice within 60px**, in the rail and as the document's own heading, each wrapping to several lines. The rail also repeats the team, status and author from the overview. Shrink the rail's header to one line (the title, truncated, with the status dot).
3. **The document's heading wraps to three lines** because of the narrow column. It follows from 1.
4. **Edit floats alone above the title.** There's no bar saying which file and version this is. Experiment 1 had a thin toolbar across the top of the document with the file's path, "@ v2" when it isn't the latest, and the view options. It gives Edit, a Review button and a "view source" toggle a home.
5. **The line length is about 27 characters at 1280px and 47 at 1440px.** Comfortable reading is 60 to 75; experiment 1 set the measure to 40rem. Reclaiming the navigation's 256px gets 1440px screens there, and 1280px screens close.
6. **The comments panel has no controls.** No Open, Resolved or All filter, no author filter, no way to add a whole-file comment, and "On the whole file" is set as a large serif heading, heavier than the comments under it. Experiment 1's panel had the filters and an Anchored | List switch.
7. **The contents list is bare.** Experiment 1's had a "Contents" label, nesting, and each section's open-comment count (the app shows a count only once a section has one, which is right) plus a dot for changed sections on every view, not only when comparing. With one file, the Files list is hidden; with two it's two plain lines of text with no label. Give both lists headings.

Selecting text:

![The selection menu](design-review/06-selection.png)

1. **The menu covers the line under the selection**, which is the next thing the reader's eye goes to. Put it above the selection (Medium, Google Docs), or in the right margin level with it.
2. **Three text buttons of equal weight, the third of a different kind.** "Comment on 'Problem'" comments on the section, not the selection. Separate it with a divider, and give Comment and Suggest icons and their shortcuts.

Suggesting an edit:

![The suggestion composer](design-review/07-suggest.png)

1. **The composer floats over the document**, covering the paragraph being discussed and the ones below it. The comments column beside it is empty at that height. Open the composer there, level with the selection, where the finished card will sit; the text stays readable while you write about it.
2. **"Add to review" and "Suggest" look alike** and say nothing about how they differ. GitHub's pair is "Add single comment" and "Start a review", with the review as the primary button once one is started. Say what each does ("Post now", "Add to your review"), and make the pending one primary after the first pending comment.
3. **The primary button is washed out until the text changes.** That's right, but a line saying why ("Change the text to suggest an edit") would stop it looking broken.
4. The comments column: the composer's natural place.

Experiment 1's idea page:

![Experiment 1's idea page](design-review/p1-idea.png)

- **A** The feed, with its open-thread count, is the rail's first item.
- **B** Files as a tree with change badges and comment counts, and Changed | All.
- **C** Contents, nested, with comment counts.
- **D** A toolbar with the file's path and a source toggle.
- **E** Anchored | List, Open | Resolved | All, an author filter and "Suggestions only".
- **F** A suggestion shown as a redline in its card (its button, just below the fold here, reads "Accept → new version").

## Changes and versions

![Comparing two versions, with callouts](design-review/08-changes.png)

1. **Removed and added words run together.** "a week" became "every two weeks", and it renders as "aevery weektwo weeks":

   ![The redline, close up](design-review/08b-redline-zoom.png)

   Two things would fix it: put a space between a removal and the addition after it, and merge changes separated by a single unchanged word into one ("~~a week~~ every two weeks"), as Google Docs' suggestions and Word's track changes do.
2. **The changed section's dot is easy to miss**, a 6px dot at the far edge of the rail. Add a summary at the top of the document ("1 section changed") with previous and next arrows, like GitLab's "jump to next unresolved thread" button, and tint the contents entry.
3. **The Versions panel is the range picker, but doesn't look like one.** "viewing" and "compared against" are labels on rows; to change the range you click version numbers and find out what happens. Put two small pickers above the list ("Show v2 ▾ compared with v1 ▾"), as GitLab's merge request does with "Compare latest version ▾ with version 1 ▾", and as experiment 1 did.
4. **Changes is a tab beside Files, but it's a mode of the same view.** It also disappears for an idea with one version, so the tab row changes shape between ideas. A "Compare" control in the document's toolbar would be steadier, leaving two tabs: Overview and Files.

The banner at the top of a comparison ("Changes since v1 · in v2: added text is underlined, removed text struck through") is a legend that never goes away. Once there's a toolbar, it can be a chip there ("Changes v1 → v2 ✕"), as in experiment 1.

Not in the app yet: experiment 1 labelled moved blocks as **Moved** and showed changed images side by side. Comparing against `main` is already in the implementation plan.

## Editing

![Editing a block, with callouts](design-review/09-edit.png)

1. **The editing box shows three and a half lines** of a paragraph that's ten lines long, in small monospace, where the rendered paragraph was a moment ago. Size the box to its content (it can't be smaller than the block it replaces), and use the reading font at reading size: it's prose, not code.
2. **"Keep" is the app's own word.** It means "add this change to the draft", and the hint says "⌘↵ to keep". "Save to draft" or just "Done" says it; "Keep" could as easily mean "keep the original".
3. **"0 changes"** is a large serif heading for an empty state. Start with the instruction ("Hover a block to edit it, add below it or delete it") and show the count once it isn't zero.
4. **"Done" beside "Commit as v3" and "Preview"** doesn't say what happens to the draft. It leaves edit mode and keeps the draft, for everyone. Say so: "Close editor", with "Your changes stay in the draft" under it.

Two more things in edit mode. Every block's actions ("Edit · Add below · Delete") appear on hover as small text at the block's bottom right; they'd be easier to hit and to find as icons in the left margin, where Notion and GitHub's editor put theirs. And the explanation of the draft ("The draft, on v2: everyone who can edit works on it, and committing makes v3.") is the smallest text in the panel, while being the one thing a first-time editor needs to read.

## The inbox

![Notifications, with callouts](design-review/10-inbox.png)

1. **Filtering is a dropdown and a checkbox.** Experiment 2 and GitHub both use a left column: Inbox and Done, then reasons with counts (Review requested, Participating, Watching), then teams with counts. With 800px of empty space beside the list, there's room, and counts tell you where to look before you click.
2. **The bulk actions are the smallest buttons on the page**, and sit under the filters as a second toolbar. One toolbar: the select-all box, the filters, then the actions at the right.
3. **The status pills don't line up.** They're right-aligned against reasons of different widths, so the eye zigzags. Give state, reason and time fixed columns. Experiment 2 also shortened the state to an icon and two words ("In review", "Reqs met"), which reads faster than five differently coloured pills.
4. **"Review requested" looks like every other reason.** It's the one that asks something of you. Experiment 2 set it in bold amber.
5. **The row's icon is the actor's avatar**, so there's no way to tell a comment from an approval from a new version without reading. Experiment 2 had an icon per kind of update, in a column of its own, with the avatar small beside the name.

Smaller: unread is shown by a bold title and a green bar, but the bar is on the list's outer edge and reads as part of the list's border; a tint across the row, as in experiment 2, is clearer. And with more than a day of notifications, group by date (Today, Yesterday, This week).

Experiment 2's inbox:

![Experiment 2's notifications](design-review/p2-notifications.png)

- **A** Reasons and teams with counts, down the left.
- **B** The idea's state as an icon and a short label, in its own column.
- **C** "Review requested" emphasised.
- **D** Grouped by date.
- **E** An icon for the kind of update.

## Teams, groups and settings

![A team's page, with callouts](design-review/11-team.png)

1. **The header's meta line and its controls are one loose row.** "platform · team · 6 members" at the left; a label, a dropdown, a pink pill and a link at the right, none aligned to anything. Put the watch level and Settings together as buttons on the title's line, and the role as a quiet tag beside the name.
2. **"You're an admin" looks more like a button than Settings does.** Settings is the action; make it the button.
3. **Nothing says how the team approves ideas.** Experiment 2's team page showed the approval requirements read-only, with Change for maintainers. It's what an author wants to know before asking for review.
4. **Open | Closed** again: stretched, no counts, no filters.
5. **Members is a full-width list, one person a row.** Six people take 300px; sixty would take the page. Experiment 2 showed admins and maintainers first, then the first twelve, then "Show all". As a right-hand column of avatars and names, it would sit beside the ideas instead of under them.

There's also no way to start an idea from here except knowing the cli. The empty states say "Start one with `ideaf start`", which is right; a "New idea" button that shows the same command (and, since editing in the browser is built, could one day start a blank one) would say it when the list isn't empty.

![A team's Settings tab, with callouts](design-review/12-team-settings.png)

1. **"Platform: settings", then a tab called "Settings".** The tab holds three unrelated things. Split it: **Approval requirements**, **General** (name, handle, what it's for) and **Access** (who can start ideas, what a new idea starts with). Experiment 2 had General, Members, Approval requirements and Archive.
2. **Approval requirements save on every click**, and the note under them says they "apply at once, to ideas already in review too". Changing "1 approval" to "3" by mis-click changes what every open idea needs. Profile, 400px below, has a Save button. Give requirements Save and Discard, with a summary of what will be required, as experiment 2 did.
3. **Labels at the far left, controls at the far right**, 600px apart. On a wide row the eye loses the line. Put each control beside its label, or cap the form at about 500px.
4. **A group rule is five controls in a box**: a mode dropdown, the groups, a picker, a checkbox and a remove button. Experiment 2 wrote the rule as a sentence ("One approval from any of [Security] or [API reviewers]"), with the any/each choice appearing only once there are two groups. It reads as what it means.
5. **Save is disabled, and washed-out green.** Fine, but it's the only Save on a page where everything else applies immediately. Pick one behaviour for the page.
6. **"Its ideas"** is about access; the name doesn't say so.

![A team's members, with callouts](design-review/13-members.png)

1. **Six dropdowns down the page.** The role is read far more often than it's changed. Show it as text with a small "Change" or a menu on the row, as GitHub's and GitLab's member lists do.
2. **"Remove" is plain text**, with nothing to mark it as destructive, level with every row. Move it into a row menu, or show it on hover in the danger colour, and confirm it (experiment 2's confirmation said what the person would lose).
3. **Joined** shows the same date on every row here, which is the seed, but dates at this precision are rarely useful; "3 months ago" with the date on hover is enough.

![A group's page, with callouts](design-review/19-group.png)

1. **"Security isn't part of any team"**, yet Platform's approval requirements name it and it's a reviewer on three of Platform's ideas. That's the first thing to know about a reviewing group. Experiment 2's group page had **Used in approval requirements** (each team rule that names it) and **Reviewing** (the active ideas it's on). The sentence is also misleading: a reader takes it to mean nobody uses the group.
2. Members: the same full-width list as the team page.

Sharing an idea:

![An idea's Sharing page, with callouts](design-review/14-sharing.png)

1. **Sharing is a page of its own**, two clicks from the document and with a back link. It's a short list and one form; a dialog over the idea, like Google Docs' Share, keeps the place. Move would follow from it.
2. **Three row styles in three rows.** The owner is plain text, the group and the team are bold underlined links, and the team is described as "Platform's members". Use the same chips as everywhere else (avatar and name, group chip, team chip), with the kind as a quiet label.
3. **Adding takes four controls.** As with reviewers, one combobox that finds people, groups and teams would do, with the permission beside it.
4. **"Where it is · In Platform. · Move it"** is a section for one sentence. It can be a line under the title.

Still to come, as the plan says: a site admin page. Experiment 2's had people, deployment settings and sign-in.

## Sign-in and email

![The sign-in page](design-review/15-signin.png)

The sign-in page is unstyled: the system font, browser-default buttons, a white background, no logo or product name, and "Or [sign in with a passkey]" as a sentence with a button in it. It's the first page anyone sees, and nothing on it says it belongs to the app behind it. It has its own inline styles in `packages/server/src/auth/pages.ts`; giving it the app's tokens (the paper background, Source Serif for the heading, the green primary button) and the mark would do most of it. Experiment 2's sign-up page had the six-digit code step with "Send it again" and "Use a different email", and the passkey offer after the code. The consent and token pages share the same styles, so they'd improve together.

![A notification email](design-review/16-email.png)

The notification email is a bullet list, "Open it" and a footer. It works, and the headers and threading behind it are thorough, but the body doesn't say which idea it's about (only the subject does), every update is a bullet of the same weight whether it's a comment or an approval, and the link text is "Open it". GitHub's notification emails are also plain, but each has the comment in full, the name of who wrote it, and a link that says where it goes. Put the idea's title and team at the top, quote comments as blocks under the author's name, and name the link ("View Onboarding revamp").

## Small screens

![An idea on a phone](design-review/17-phone.png)

1. **On a phone the navigation is the first screen** of every page, with the account block and theme switch included; the content starts at 500px of 844. Collapse it to a top bar with the logo, the notification count and a menu button. (Experiment 2 stacked the sidebar the same way, so this was never designed.)
2. The Sharing link, in the browser's blue.

![An idea's Files page at 1024px](design-review/18-tablet.png)

1. **Below 1200px the idea's rail stacks above the document**, pushing it down by the height of the header and contents, and stays there as wasted space once you scroll.
2. **The comments panel drops below the document**, so comments are no longer level with their text, and there's no sign in the document that a passage has one beyond its highlight. At this width the site navigation is still taking 256px. Dropping it on idea pages would let the rail or the comments stay beside the text down to about 1000px. Below that, experiment 1 switched comments to a list and said why.

## Quick fixes

Things that look like oversights, each small:

- **Done in #91.** **The Sharing link on an idea's header** is an unstyled link: browser blue, underlined, larger than the button beside it (every theme).
- **Done in #94.** **Open | Closed** stretches its border across the full row on Ideas, a team's page and a person's page.
- **Done in #100.** **The redline** puts no space between a removed word and the added one after it.
- **Done in #101.** **The block editor's box** is about four lines high whatever the block's length.
- **Done in #91.** **An idea's header** mixes sizes: the "Started by … 24m ago" text is larger than the team and status chips beside it and than the author's name inside it.
- **Done in #93.** **Home's "Your ideas"** includes closed ideas.
- **Done in #109.** **A group's page** says it "isn't part of any team" when teams' requirements name it.
- **Done in #99.** **The team settings tab** is called Settings.
- **Done in #103.** **"Changes"** comes and goes from an idea's tabs depending on its version count.
- **Done in #119.** **The idea rail's team and status chips** blend into the rail on the Files page: their fill is the rail's own colour, so the status reads as a dot and bold text, not a pill.
- **Done in #121.** **Not found** has a title and a box but no search and no hint of what might have happened (no access looks the same as no page, which is right, but saying "or you don't have access to it" helps the person who was sent a link).

## What to keep

So the above doesn't crowd it out: the reading typography, the status colours and pills, the four themes (the dark theme held up on the overview, the Files page and the lists, the pages I checked it on), the requirements checklist on the overview, the older-version banner with its two links, the quote at the top of the comment composer, section comments from the selection menu, the "this one" tag on your current session, and the tone of the copy ("An objection stands: it can't be closed as accepted until it's withdrawn or dismissed"). The team settings' explanations are clear enough that they mostly need layout, not rewriting.

## Every suggestion, ranked

Impact is how much it changes the experience for most people; effort is a guess at the size of the change (S: a day or less, M: a few days, L: a week or more, or needs API work). Status says what's been done, and in which pull request.

| # | Suggestion | Where | Impact | Effort | Status |
|---|---|---|---|---|---|
| 1 | Drop or collapse the site navigation on idea pages; set the measure to about 40rem | Files | High | M | Done (#90) |
| 2 | Overview: description first, review state in a right-hand column, review form behind a button | Overview | High | M | Done (#91) |
| 3 | "Waiting on your review" on Home, with a summary line and a second column | Home | High | M | Done (#93) |
| 4 | Tabs with counts, and filters (reviewer, author, team, drafts), a total and paging | Lists | High | M to L | Done (#94) |
| 5 | Requirement progress in list rows; label reviewers | Lists | High | L (needs reviews in the index) | Done (#95) |
| 6 | Style the sign-in, consent and token pages with the app's tokens | Sign-in | High | S | Done (#92) |
| 7 | A top bar and menu on phones | Shell | High | M | Done (#96) |
| 8 | Quoted text and section on feed threads; collapse resolved threads | Overview | High | M | Done (#97) |
| 9 | Reviews, status changes and review requests as events in the feed | Overview | Medium | M | Done (#98) |
| 10 | Save and Discard for approval requirements; split the Settings tab in three | Team settings | Medium | S to M | Done (#99) |
| 11 | Fix the redline's spacing and merge neighbouring changes | Changes | Medium | S | Done (#100) |
| 12 | Size the block editor to its content, in the reading font | Editing | Medium | S | Done (#101) |
| 13 | Open the comment and suggestion composers in the comments column; menu above the selection | Files | Medium | M | Done (#102) |
| 14 | A toolbar on the document: file and version, Edit, Review, Compare, source | Files | Medium | M | Done (#103) |
| 15 | Inbox: a filter column with counts, fixed columns, an icon per kind of update, "Review requested" emphasised | Inbox | Medium | M | Done (#104) |
| 16 | Quick search in the sidebar, over ideas, teams and groups | Shell | Medium | M to L | Done (#105) |
| 17 | Reviewers with their state (approved, changes requested, not yet, last version seen) | Overview | Medium | M | Done (#106; the version last seen in #126) |
| 18 | The idea's address beside its title, copyable | Overview | Medium | S | Done (#107) |
| 19 | Version pickers above the Versions list; a change summary with previous and next | Changes | Medium | M | Done (#108) |
| 20 | Group page: "Used in approval requirements" and "Reviewing" | Groups | Medium | M | Done (#109) |
| 21 | Approval requirements, read-only, on the team's page | Teams | Medium | S | Done (#110) |
| 22 | Keep comments beside the text down to about 1000px; a list below that, with a notice | Files | Medium | M | Done (#111) |
| 23 | Notification emails: the idea's title, quoted comments, named links | Email | Medium | S | Done (#112) |
| 24 | One account menu for Settings, Theme and Sign out | Shell | Low | S | Done (#113) |
| 25 | Members as a compact column; roles as text with a menu; Remove in the menu, confirmed | Teams | Low | M | Done (#114) |
| 26 | Sharing as a dialog; one combobox for people, groups and teams (reviewers too) | Sharing | Low | M | Done (#115) |
| 27 | Filters and a whole-file comment box in the comments panel | Files | Low | S to M | Done (#116) |
| 28 | Rename Keep and Done in the editor; show the draft's explanation properly | Editing | Low | S | Done (#117) |
| 29 | Group rules written as a sentence with chips | Team settings | Low | M | Done (#118) |
| 30 | Headings for Files and Contents in the rail; a one-line rail header | Files | Low | S | Done (#119) |
| 31 | A comment box at the end of the feed (idea-level or whole-file) | Overview | Low | M (a product decision first) | Done (#125: on the whole idea, your decision) |
| 32 | Watching in the sidebar; mark the current team | Shell | Low | S | Done (#120) |
| 33 | The quick fixes above | Throughout | Low each | S each | Done (#91, #93, #94, #99, #100, #101, #103, #109, #119, #121) |

The first eight are where I'd start, in that order: 1, 2 and 6 change how the app feels on first use, and 3 to 5 make it answer "what do I need to do?" without opening anything.
