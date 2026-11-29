# Design review: the idea's pages

**Date:** 16 November 2026. **Reviewed:** the web app on `fix/smaller-round-2` (e2166f6), running as the test-ui Compose with its seed data, signed in as the site admin (Riley Chen). This one covers only an idea's own pages (its overview, its files, comparing versions, editing, sharing and moving), at 1440 and 1280px wide in the light theme. Phones are left out on purpose.

The complaint this starts from is right: an idea has two different page frames, and the Files tab switches between them. Nothing about the idea changes when you click it, but the tab you clicked, the title, the status, the buttons and both side columns all move or disappear. The first section measures that. The next three are options for one frame that every page of an idea shares, with mockups built from the app's own components and a recommendation. After that come the notifications icon and some smaller findings. Everything is ranked in one table [at the end](#every-finding-ranked).

Callout numbers in each figure match the list under it.

## What happens now

![The overview, and the same idea after clicking Files](design-review/idea-now.png)

The same number marks the same thing in both halves.

1. **The tabs move.** Overview and Files sit at 288px across and 130px down, under the title. After clicking Files they're at 16px across and 182px down, inside the left column: 272px left and 52px lower. The control you just clicked isn't under the pointer any more.
2. **The title changes size and place.** It's a 32px headline across the top of the page, then an 18px label in the left column, wrapped onto two lines.
3. **The left column changes what it is.** On the overview it's the whole site's navigation (Home, Ideas, Teams, your teams), 256px wide, none of it about this idea. On Files it's the idea's own column (its files and contents), 272px wide. So the column that's about the idea only exists on one of the idea's two pages, and the page's left edge moves 16px.
4. **The status loses its words.** It's a pill that says "Requesting review" and can be changed; on Files it's an orange dot beside the title, with the words only for screen readers.
5. **The actions disappear.** Subscribe, Sharing and Close… are only on the overview, along with the idea's address and who started it. To share an idea you're reading, you go back to the overview first.
6. **The right column changes width.** The review is 320px wide starting at 1088px; the comments panel is 384px starting at 1056px.
7. **Notifications move too.** A row in the site navigation on one page, the word and a count beside the product's name on the other. Search and the account menu have no place on Files at all, and the `/` key that opens search elsewhere does nothing there.

Three more things about the flow that the picture doesn't show:

- **Every link into an idea lands on the overview.** Home's cards and the inbox's rows all go to `/team/idea/n`. The overview's description is one line, so reading the idea itself is always a second click, and that click is the one that rearranges the page.
- **Moving an idea is a third layout.** `/team/idea/n/move` has the site navigation, a "← Sharing" link above the title and no tabs.
- **The browser tab always says "Ideation Factory".** With three ideas open, the tabs can't be told apart. The idea's title should lead: "Offline mode for the field app · Mobile".

The cause is in the routes. The overview renders inside the app's frame, and `files.tsx` and `changes/$range.tsx` set `staticData: { wide: true }`, which swaps that frame for `IdeaView`'s own. Each page then renders `IdeaTabs` itself, in its own place. The route they share, `$place/idea/$number/route.tsx`, renders only `<Outlet />`, and is where one frame for both would go.

## What any fix should keep to

Whichever option you choose, four rules do most of the work:

1. **One frame for every page of an idea.** The title, status, version, actions and tabs are drawn once, by the idea's route, and don't move between its pages.
2. **Inside an idea, the site's navigation steps aside.** The idea is a sub-app because it has side panels of its own (files and contents on one side, review and comments on the other), and a page that needs both sides can't also give 256px to the site. What stays is a way out (the product's mark for Home, the team's name for the team), notifications and your account. Quick search keeps its `/` key and opens over the page.
3. **The same slots on every tab.** Left is what's in the idea, centre is what you're reading, right is the people and the discussion. Each tab fills the slots; none of them resizes.
4. **One place for the main action.** "Finish your review" is in the review column on the overview and in the file's toolbar on Files. It belongs in the frame, once.

## Option A: a bar across the top (recommended)

![Option A, on the overview and on Files](design-review/idea-option-a.png)

The idea gets a bar of its own, and the site navigation goes. This is the arrangement GitHub uses for a pull request: one header, then tabs, then whatever the tab shows.

1. **The bar.** The product's mark (Home), the team (back to it), the title on one line, the status as the same pill on every tab, and the version. On the right, Subscribe, Sharing, the review button and a ⋯ menu for Close…, Move and Copy the address. It's 56px tall and identical on both tabs.
2. **The tabs, under the bar.** They never move. A count on Files says how many files there are; a count of open comments could go there too.
3. **The left slot, 240px.** On Files, the files and the contents, as now. On the overview, the files (each a link straight to that file) and the details that crowd the title today: team, who started it, latest version, address.
4. **The centre.** The overview's text and the document share one 640px measure and one left edge, so "Description" sits where the document's heading will.
5. **The right slot, 384px on both tabs.** The review on the overview, comments and versions on Files.
6. **Notifications and your account**, at the bar's right end on every page. See [the icon](#notifications-an-envelope-and-a-count).
7. **The file's toolbar keeps only the file's controls** (Source, Edit, Compare). The review button moved up to the bar, because a review is of the idea, not of one file.

What it costs: 91px of height. The document's heading starts 180px down, where it starts 89px down now. If that matters, the bar can shrink to its first row once the document scrolls, or the tabs can join the first row when the title is short. It gives a little back in width: with a 240px left slot, the document's measure at 1280px would go from 528px to 560px.

## Option B: the idea's column on every page

![Option B, on the overview and on Files](design-review/idea-option-b.png)

The left column that Files has now becomes the idea's navigation on all its pages, in place of the site's. This is closer to how GitLab treats a project: the sidebar belongs to the thing you're in.

1. **The idea, at the top of the column:** back to the team, the title, the status pill and the version.
2. **The review button**, full width, in the same place on every page.
3. **The idea's pages as a list** in place of tabs: Overview, Files (with the files under it when it's open), Versions, Sharing. A list has room to grow in a way two tabs don't.
4. **The lesser actions and your account** at the foot.
5. **Notifications**, beside the product's name.
6. **The contents**, under the pages, on Files only.

This is the least work, because Files is already built this way and only the overview has to move in. It also costs no height. The weaknesses are the title and the actions. A 240px column gives the title 18px type on two or three lines, on the page where it used to be the headline. Subscribe, Close… and Copy end up as small links at the bottom of the screen, far from the status they change. And the column carries a lot: the product, notifications, the idea, the button, the pages, the files, the contents and the account, in 272px.

## Option C: one page, with the document always there

![Option C: the document, with activity in the panel](design-review/idea-option-c.png)

This removes the switch instead of smoothing it. An idea is its document, so the document is always the centre, and the overview becomes a tab of the right-hand panel.

1. **The bar from option A**, without the tab row: 56px.
2. **The document**, on every visit. A link from the inbox opens the idea already readable.
3. **The panel's tabs:** Activity, Comments, Review, Versions.
4. **The review in one line** above them, so its state shows whichever tab is open.
5. **The activity**, in the panel.

Nothing can shift, because there's one page. But it's the biggest change, and it has real costs. The activity is cramped at 351px: quoted text wraps onto two lines, and replies get about 280px. An idea with several files needs an answer to "which file opens first". The comments would then appear twice in one panel, once in Activity and once in Comments, which is the duplication the last round removed from the overview. I'd treat this as a direction to test after A, not a first step: A's bar and slots are what C is built from.

## The three side by side

| | A: bar across the top | B: column on every page | C: one page |
|---|---|---|---|---|
| What moves when you click Files | The three slots refill | The centre and right refill | There's no Files to click |
| Title | One line, 20px, full width | 18px, wraps in 240px | One line, 20px |
| Status, Subscribe, Sharing, Close… | In the bar, every page | Pill at the top, the rest at the foot | In the bar |
| Height the document loses | 91px | None | 57px |
| Site navigation | Gone; mark, team, notifications, account stay | Gone; the same four stay | Gone; the same four stay |
| Room for more pages (Versions, Sharing) | More tabs | More list items | More panel tabs |
| Work | Medium: a new frame, both pages move in | Small: the overview moves into the Files frame | Large: the overview is rebuilt as a panel |

I'd build A. It's the only one where the idea's title, status and actions are in full view on every page, and it's the layout people already know from pull requests. B is the fallback if the 91px matters more than the title does.

A sensible order for A, each step shippable:

1. Put the frame in `$place/idea/$number/route.tsx`: the bar and the tabs, drawn once, around the `<Outlet />`. Move `wide` to that route so every idea page drops the site navigation, and remove the tabs from `index.tsx` and `IdeaView.tsx`.
2. Move the status, version and actions into the bar, and take the review button out of `DocToolbar` and the review column.
3. Give both pages the same three slots (240px, the rest, 384px), with the overview's details in the left one.
4. Open Sharing as a dialog over whichever tab you're on, and Move the same way or inside the frame, so there's no third layout.
5. Set the browser tab's title from the idea.

## Notifications: an envelope and a count

![The envelope and its count, at five counts, and in the site navigation](design-review/idea-inbox-icon.png)

As you asked: no word, just an envelope with the count as a superscript, stopping at "99+". The details I'd hold it to:

- **The icon** is an envelope in the style of the existing set (`packages/ui/src/labels/Icon.tsx`: 16-unit grid, 1.5px stroke, the text's colour), drawn at 20px inside a 32px target. The set has no envelope yet. The figure uses `<rect x="1.75" y="3.25" width="12.5" height="9.5" rx="1.5"/>` and `<path d="M2.25 4.5 8 9l5.75-4.5"/>`.
- **The count** sits on the envelope's top right corner: a 16px-tall pill in the accent colour, 10px bold figures, with a 2px ring in the background's colour so it reads as separate from the envelope.
- **1 to 99 show as they are; 100 and over show "99+"; none shows no badge at all.** The pill is fixed by its left edge and grows to the right, so the envelope doesn't shift as the count gets wider.
- **Its name for screen readers and its tooltip** carry the word the icon dropped: "Notifications, 2 unread".
- **One place on every page.** In the idea's bar it's at the right end, beside your account. Everywhere else, I'd move it out of the navigation list to sit beside the product's name, as in the figure, so it's in the top corner of the left column whatever page you're on.
- **On the inbox itself**, the icon takes the navigation's current-page look (the lighter surface behind it).

One thing to fix along the way: the site navigation already stops at 99+ (`SideNav.tsx:68`), but the link on the Files page prints the raw number (`SiteLinks.tsx:19`). One component for both ends that.

## Smaller findings

### Arriving as the reviewer

![The overview of an idea you've been asked to review](design-review/idea-reviewer.png)

This is `/mobile/idea/4`, where Riley has been asked to review.

1. **One line is all of the idea you can read here.** The description is a sentence, and the document is behind the Files tab. For the person asked to review, reading it is the whole job. Under any of the options, the overview should offer it outright: the file as a link in the left slot (option A does this), or the document's first screen under the description with "Read the rest".
2. **"Give your review" is the least prominent button on the page**, a default button at the bottom of the right column, on the page of someone whose review is the one thing being waited for. On Files the same action is a filled green "Review". In the bar it would be filled, in one place.
3. **Unsubscribe, Sharing and Close… get the top right corner**, the strongest position on the page, for the three things a reviewer is least likely to do.
4. **Files is the page that matters and looks like the lesser tab.** A count on it helps; so would naming it for what it is when there's one file.

The same button also has two wordings: "Finish your review (1 pending)" in the review column (`ReviewPanel.tsx:364`) and "Finish your review (1)" in the toolbar (`DocToolbar.tsx:70`). One button in the bar leaves one wording.

### Editing

![The document with the editor open](design-review/idea-edit.png)

Editing is a mode of the whole idea, and it's shown in three unconnected places.

1. **That you're editing** is a small tag at the right of the file's toolbar.
2. **What to do about it** (Commit as v2, Preview, Close editor) is at the top of the right column, under two paragraphs of instructions, where the comment filters were a moment ago.
3. **The tabs and the file list stay live.** The only word on what leaving does to your changes is "Your changes stay in the draft.", in small type in the other column.
4. **Each block's controls** are 19px tall, at the far end of the line from where the pointer is.

With a bar, the mode belongs in it: while the editor is open the bar reads "Editing the draft, on v1" with Commit as v2, Preview and Close editor where Subscribe and Sharing were, and the tabs dimmed. The instructions can shrink to one line under the file's name. Comparing versions and reading an old version are the same kind of mode and could take the bar the same way.

### And these

- **A file with no headings gets a "Contents" heading over "No headings in this file."** (`Toc.tsx:26`). Leave the section out.
- **Comparing has two controls for one thing:** the "Changes v1 → v2 ×" chip in the toolbar and the "Show … compared with …" menus in the Versions panel. The chip could be the only one, with the menus inside it.
- **"Comment on the whole file" sits above a band of empty space** when the first anchored comment is far down the document (280px on the seed idea). A one-line "Comment on the whole file" that opens the box would let the column start with the comments.

## For later

The same test (does the page have side panels of its own?) may make the notifications page a sub-app too, since it has its own filter column beside the site's navigation. That, and where notifications, search and the account live on the pages that keep the site navigation, are left until the idea's pages are right.

## What I didn't check

Phones and tablets, by request. The dark and high-contrast themes on these pages. The source view and the comparison view beyond where their controls sit. The options' mockups are composed from the app's own markup and styles at 1440×900, so they show layout and proportion faithfully, but none of them has been built or tried at 1280px, with a long title, or with the editor open. The GitHub and GitLab comparisons are from memory, not from looking at them today.

I didn't change any code or data. I opened the editor on `mobile/idea/1` to capture it and closed nothing, so that idea may show an open draft with no changes in it.

## Every finding, ranked

| # | Finding | Impact | Effort | Status |
|---|---|---|---|---|
| 1 | Overview and Files use two frames: tabs, title, status, actions and both side columns move or vanish on the Files click | High | Medium (option A) | Done (frame) |
| 2 | The site navigation takes 256px of the overview and the idea's own column is missing from it | High | With 1 | Done (frame) |
| 3 | Subscribe, Sharing, Close…, the address and the status's words aren't on Files | High | With 1 | Done (frame) |
| 4 | Every link into an idea lands on a page where one line of it can be read | High | Small after 1 | Done (frame) |
| 5 | Notifications as an envelope with a superscript count, "99+" at 100, one place on every page | Medium | Small | Done (envelope) |
| 6 | The review button is in two places with two wordings, and weakest where the reviewer lands | Medium | With 1 | Done (frame) |
| 7 | Editing shows its state, its actions and its escape routes in three places | Medium | Medium | Done (modes) |
| 8 | Moving an idea is a third layout | Medium | Small | Done (move, title) |
| 9 | The browser tab's title never names the idea | Medium | Small | Done (move, title) |
| 10 | The right column is 320px on one tab and 384px on the other | Low | With 1 | Done (frame) |
| 11 | The Files link's count has no "99+" (the site navigation's has) | Low | Small, with 5 | Done (envelope) |
| 12 | "Contents" over "No headings in this file." | Low | Small | Done (small) |
| 13 | Comparing has a chip and two menus for the same choice | Low | Small | Done (modes) |
| 14 | An empty band under "Comment on the whole file" | Low | Small | Done (small) |
