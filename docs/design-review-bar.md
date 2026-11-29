# Mockup: one bar on every page

> **Superseded.** This approach (page titles in the bar) was turned down. The design to build is in [design-app-bar.md](design-app-bar.md).

**Date:** 17 November 2026. **Based on:** the web app on `build/seed-medium` (d52e8cd), running as the test-ui Compose, signed in as Riley Chen, at 1440×900 in the light theme. This follows [the idea's review](design-review-idea.md): the idea now has a bar of its own, and this shows what the other pages look like if they get the same one.

These are mockups, not builds. Each is the live page with its own parts moved into the idea's frame (`idea-frame`, `idea-bar`, `idea-frame-tabs`), so the type, spacing and components are the app's real ones. Menus aren't wired up, and nothing was tried at 1280px, with a long team name, or on a phone.

![Home, notifications, a team, its settings, and the idea's two pages, all with the same bar](design-review/bar-all.png)

The bottom row is the idea as it is today, unchanged. The four above it are the mockups.

## The rules the mockups follow

1. **The bar is the same 49px strip on every page.** The mark on the left goes Home. Then where you are: a crumb if the page belongs to something (Platform / Settings), then the page's title in the same 18px serif the idea's title uses.
2. **Actions sit in the bar, before the divider.** The team's notification choice and Settings link go where the idea has Subscribe and Sharing.
3. **Notifications and your account are at the right end, always.** They leave the left column, so they stop changing corners when you open an idea.
4. **Tabs get the row under the bar**, as the idea's do. Pages without tabs don't have the row.
5. **The left slot is 240px on every page**, the idea's width. It holds the site's navigation and nothing else: no product name, no envelope, no account row.
6. **The page's headline goes.** What was under it stays as the first line of the page only where it says something.

## Home

![Home now, and with the bar](design-review/bar-home.png)

1. **The bar's title is the product's name here**, not "Home". It's the one page where the name appears; everywhere else it's the mark alone, as on the idea.
2. **The navigation starts under the bar**, with Home marked. The account row at the foot is gone.
3. **The line of links stays**, as the page's first line. It was the subtitle, and it's the most useful thing on the page.
4. **The envelope and the account**, where they are on an idea.

Home gains nothing in height: its first heading is 129px down, where it was 125px. The headline is replaced by the bar, one for one.

## Notifications

![Notifications now, with the bar, and with its filters in the left slot](design-review/bar-inbox.png)

The middle picture is the bar alone.

1. **The bar.** The subtitle ("What's happened to the ideas you hear about, one row each.") is dropped; it describes the page to someone already looking at it.
2. **There are still two columns of navigation side by side**, the site's and the inbox's filters. This is the case you raised.
3. **The list starts 44px higher**, 81px down where it was 125px.

The bottom picture applies your side-panel rule: the page has a panel of its own, so that panel takes the left slot.

1. **The same bar.**
2. **The filters are the left slot.** One column of navigation, and it's the one that's about this page.
3. **The mark is the only way out**, as on an idea. Going from the inbox to Teams becomes two clicks.
4. **The list is 1136px wide where it was 880px.** Most of the comment previews that were cut off ("Which calendar? Mobile u…") now fit.

I think the bottom one is the better page. The inbox is somewhere you leave by opening an idea, which already has no site navigation, so losing it here costs little.

## A team

![A team's page now, and with the bar](design-review/bar-team.png)

1. **The team's name is the title**, with "platform · team · 6 members" beside it in the small grey the idea uses for its version.
2. **Its actions are in the bar:** what to notify you about, your role and Settings.
3. **The description is the page's first line.** Everything below it starts 44px higher.

## A team's settings

![A team's settings now, and with the bar](design-review/bar-settings.png)

1. **"← Platform" above a headline becomes a crumb**, Platform / Settings, the same shape as Mobile / an idea's title.
2. **The six tabs take the row under the bar.** This page and the idea now have the same top 84px.
3. **The members table starts 36px higher.**

## What it costs

- **The serif headlines.** Titles go from 32px to 18px. On Home and Notifications nothing is lost. A team's name is the closer call: at 18px, "Platform" has less presence on its own page than each idea's title has in the list below it.
- **The product's name.** It shows only on Home. If that's too little, the bar could carry it on every page outside an idea, between the mark and the title, at the cost of the idea's bar being the odd one out.
- **An empty-looking bar on plain pages.** Home and Notifications have a title and two icons in 1440px. That's the space a search box would take if search comes back.
- **Home doesn't get taller.** The other pages gain 36 to 44px; Home swaps its headline for the bar.
- **Every page's header changes.** The page header's title, crumbs and actions would feed the bar instead of drawing themselves.

## If you build it

1. Lift the idea's bar into a shared one that the app's shell draws on every page, with slots for the crumb, title, a small note, and actions. The idea keeps filling it as it does now.
2. Point each page's header at those slots, and drop the headline from the page.
3. Take the product's name, the envelope and the account row out of the left column, and set it to 240px.
4. Move tabs into the frame's tab row on the pages that have them.
5. Separately, and only if you like the bottom inbox picture: put the inbox's filters in the left slot.

Steps 1 to 3 are one change in effect, since a bar with nothing moved into it is the empty strip. Step 5 stands alone.
