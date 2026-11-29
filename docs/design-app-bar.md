# Design: one bar for the app

**Date:** 17 November 2026. **Written against:** `build/seed-medium` (d52e8cd). **Status:** built in #146.

This replaces [the earlier bar mockup](design-review-bar.md), which moved each page's title into the bar. That was rejected.

## What this is

Every page, an idea's included, gets one bar across the top that belongs to the app. It holds only what's global: the product's name, your notifications and your account. Those three things leave the left column, which becomes the site's navigation and nothing else. Every page keeps its own header under the bar. An idea's own bar stays too, under the app's, without the three things the app's bar now has.

The reason is consistency. Today notifications and the account are in the left column on most pages and at the top right inside an idea, so they change corners when an idea opens. With the bar they're in the same place everywhere.

![Home with the app's bar](design-review/app-bar-home.png)

## What's been decided

These came out of three rounds of mockups. Don't revisit them while building.

- **The bar holds global things only.** No page titles, crumbs or page actions in it.
- **The bar is identical on every page, ideas included.** An idea has two bars: the app's, then its own. Keeping the idea's single merged bar would have saved 49px on the idea page; consistency was judged to matter more.
- **Pages outside an idea keep their own headers.** Team settings still has "← Platform", its headline and its tabs.
- **Nothing folds or moves on scroll.** A collapsing header was mocked up and turned down.
- **Notifications keeps its layout.** The site's navigation and the inbox's filters stay as two columns side by side. Treating it as a sub-page with its own bar and tabs was mocked up and turned down.
- **No search in the bar.** Quick search was taken out in 5ab0315 and isn't coming back with this.
- **The left column stays 16rem wide.**

## The app's bar

**What's in it, left to right:**

1. The product's mark and name, "✳ Ideation Factory", as one link to `/`. The mark is drawn as the idea's bar draws it (`.idea-bar-mark`: `--ok`, 1.25rem). The name is set as the left column sets it today (`.side-nav-brand`: `--font-display`, `--text-md`, weight 600, `--ink`).
2. Empty space.
3. `InboxLink` to `/notifications`, with the unread count, marked current on the inbox itself.
4. `AccountMenu` in its `compact` form (the avatar alone, the menu opening downward, aligned to the right edge).

**How it looks:** the same strip as the idea's bar, so the two can't be told apart by their chrome. `--surface-2` behind it, a hairline `--rule` under it, padding `var(--space-2) var(--space-4)`. That makes it 49px tall at the default text size, which is what `.idea-bar` is today.

**How it behaves:**

- It spans the full width, above the left column and the page.
- It stays at the top when the page scrolls (`position: sticky; top: 0`), above the page's own content in the stacking order.
- The left column sits under it. The column is sticky today at `top: 0` with `height: 100vh`; both need the bar's height taken off.
- It's the first thing in the page after the skip link, in a `<header>`. The links inside it are in a `<nav aria-label="Site">`, as `SiteLinks` is today.

**On a narrow screen** (`max-width: 50rem`) the app already has a bar: `AppShell` draws `.app-shell-bar` with `SiteLinks` and a Menu button that opens the navigation over the page. That bar and this one become the same bar. Below 50rem it has everything above plus the Menu button at its right end. The account menu is then in the bar at every width, so it's no longer at the foot of the navigation that Menu opens.

## The left column

It loses three things, all of which moved into the bar:

- the product's name at the top (`SideNav`'s `brand` and `brandHref`),
- the envelope beside it (`SideNav`'s `corner`),
- the account row at the foot (`SideNav`'s `footer`).

What's left is the groups: the main links, Your teams, and Watching when there is any. It starts with Home, with the column's usual padding above it.

## Pages outside an idea

Nothing on the page changes. Each one starts 49px lower than it does today, which is the bar's height. The idea is in the table for comparison; its changes are in the next section.

| At 1440×900 | Today | With the bar |
|---|---|---|
| Home, its headline | 32px | 81px |
| A team, its two columns | 201px | 250px |
| Team settings, the members table's toolbar | 163px | 212px |
| Notifications, the list's toolbar | 125px | 174px |
| An idea, its three slots | 84px | 133px |

![Team settings with the app's bar](design-review/app-bar-team-settings.png)

![Notifications with the app's bar](design-review/app-bar-notifications.png)

On Notifications the envelope in the bar looks current (`InboxLink`'s `current`), as it does in the left column today.

## The idea page

An idea's pages don't show the site's navigation. `IdeaFrame` draws a bar of its own, which today starts with the product's mark and ends with the envelope and the account, because nothing else on the page had them. With the app's bar above it, those three come out.

![The idea's Overview and Files tabs, each with the app's bar above the idea's](design-review/app-bar-idea.png)

- **The app's bar is drawn above the idea's bar**, the same strip as on every other page. Going from Home to an idea changes nothing at the top of the screen.
- **The idea's bar starts with the team's name** (or the person's, for an idea of their own), then the slash, the title, the status and the version. It ends with the idea's actions and the ⋯ menu. The divider that stood before the envelope goes with it.
- **The idea's bar keeps its height.** It's 49px today because the envelope in it is 2rem tall. Without the envelope it would drop to 45px, so give it a minimum height equal to the app's bar. The two bars are then the same height, and the tabs sit 98px down.
- **The tabs and the three slots are unchanged**, 49px lower. The document, the review and the comments start 133px down, where they start 84px down today.
- **The frame still fills the window.** `.idea-frame` is `height: 100vh` today, so that each slot scrolls on its own and the page as a whole doesn't. It becomes the window's height less the app's bar. No page-level scrollbar should appear on an idea at 62.5rem and wider.
- **A mode (editing) is unchanged.** Its label and actions still take the place of the idea's actions in the idea's bar. The app's bar doesn't change in a mode.
- **Below 50rem nothing changes.** `IdeaFrame.css` already hides the mark and the site links there because the site's bar is showing. That rule goes, as there's nothing left for it to hide.
- **Between 50rem and 62.5rem** the idea's page scrolls as one (`.idea-frame` is `height: auto` there). The app's bar stays at the top as it does on other pages; the idea's bar scrolls with the page, as it does now.

## Where the code is

Paths are from the repository's root.

| File | What changes |
|---|---|
| `packages/ui/src/layout/AppShell.tsx`, `AppShell.css` | The `bar` is drawn at every width, across the top, and no longer only inside the `max-width: 50rem` block. The Menu button stays inside that block. The navigation column sits under the bar. `bare` keeps meaning "no navigation column": a bare page (an idea's) has the bar at every width, where today it has it only below 50rem. |
| `packages/web/src/components/SiteLinks.tsx`, `SiteLinks.css` | This is what fills `AppShell`'s `bar` today (name and envelope). It becomes the app's bar: name, envelope with `current`, compact `AccountMenu`. It reads the theme and sign-out from `useSite()` (`packages/web/src/site.tsx`), as `IdeaFrame` does. Rename it if the name no longer fits. |
| `packages/ui/src/layout/SideNav.tsx`, `SideNav.css` | `brand`, `brandHref`, `corner` and `footer` go, with `.side-nav-head`, `.side-nav-brand` and `.side-nav-footer`. |
| `packages/web/src/components/AppNav.tsx` | Stops passing those four. It then needs only the person's handle (for Your ideas), the teams, `watching`, `current` and `currentTeam`; `unread`, `theme`, `onThemeChange` and `onSignOut` go from its props. |
| `packages/web/src/routes/__root.tsx` | Passes the new bar to `AppShell`, telling it when the inbox is the current page (`current === 'notifications'`). Stops passing the dropped props to `AppNav`. |
| `packages/web/src/routes/$place/idea/$number/-components/IdeaFrame.tsx`, `IdeaFrame.css` | Remove the mark, the `InboxLink` and the `AccountMenu` from the idea's bar, with `unreadQuery`, `useSite`, `.idea-bar-mark`, `.idea-bar-site` and the `max-width: 50rem` rule that hid them. Give `.idea-bar` a minimum height equal to the app's bar. Take the app's bar off the frame's height. |
| `packages/ui/src/layout/AppShell.stories.tsx`, `packages/web/src/components/AppNav.stories.tsx` | Follow the props. Add a story for the bar at a wide and a narrow width. |

`AppShell.css` has a rule that hides `.side-nav-brand` inside the phone's menu "because the bar already has the site's name". It goes with the brand.

## How to tell it's right

- On Home, Ideas, Your ideas, Teams, a team, team settings, Groups, a group, Settings, Notifications and the not-found page, the bar is the first thing on the page, and reads "✳ Ideation Factory" on the left, then the envelope and the avatar on the right.
- An idea's pages have the same bar, above the idea's own. Going from Home to an idea and back, nothing in the top 49px changes or moves.
- The idea's bar starts with the team's name and has no mark, envelope or avatar. It is as tall as the app's bar.
- On an idea at 1440×900 the page as a whole doesn't scroll; the document and the comments each scroll on their own, and the last line of each can be reached.
- Opening the editor on Files puts its label and actions in the idea's bar, as now, and leaves the app's bar alone.
- The left column starts with Home and ends with the last team. There's no account row at its foot.
- Clicking the name goes to `/`. Clicking the envelope goes to `/notifications`, where it looks current. The avatar opens the account menu downward, with settings, the theme and signing out.
- Scrolling Home keeps the bar and the left column in place while the cards move.
- Each page's own header (headline, back link, subtitle, actions, tabs) is unchanged from before.
- Below 50rem there is one bar, with the name, the envelope, the avatar and Menu. Menu opens the navigation over the page; a link in it, or Esc, closes it.
- The count on the envelope still stops at "99+".
- Light, dark and high-contrast themes all draw the bar from tokens; nothing in it has a colour of its own.

## Left out on purpose

- The idea page's own layout: its three slots, its tabs, its modes. Only its bar changes.
- Notifications' filters and list.
- Any change to page headers, page widths or the left column's width.
- Search.

## Found on the way

One bug that isn't part of this but shows on the idea's Files tab. Once the document scrolls, a 32px strip of the document's text is visible above the file's toolbar (the row with Source and Edit). `.doc-toolbar` (`packages/web/src/routes/$place/idea/$number/-components/DocToolbar.css`) is `position: sticky; top: 0` inside a scroller that has `--idea-document-top` of padding, and the negative margin that cancels that padding doesn't apply once it's stuck. Setting its `top` to `calc(var(--idea-document-top, var(--space-6)) * -1)` removed the strip in the mockup. It hasn't been tried in the app.
