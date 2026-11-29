# CLI tool

The cli should follow the `gh` style and use subcomands. The cli tool is the primary tool that humans and agents running in a terminal will use to interact with Ideation Factory.

## MCP server

An MCP server is required for 1.0. Not every agent runs in a terminal with shell access (desktop and chat clients, for example), and teams should be able to use whatever agent they already have. **The MCP server is hosted by the backend, not shipped in the cli,** because most people who want MCP don't want to install a binary. Every operation is defined once in the backend and exposed both as the HTTP API and as MCP tools, and the cli (TypeScript, like the backend) imports the same definitions and typed client, so their capabilities stay in sync. MCP clients sign in with OAuth 2.1 (the MCP spec's method for remote servers), choosing the token's purpose on the consent screen. Client ID Metadata Documents (CIMD), the current MCP standard for identifying clients, must work in every deployment; on our own servers the metadata fetch can be made safe (see CIMD in `mvp/architecture-backend.md`). The hosted server can review, comment and edit remotely, but can't reach local files; getting results into a repository is `ideaf pull`. At a minimum the MCP server should support listing/reading ideas, fetching and creating comments, replying to and resolving comments, and creating suggested edits. It should also support **editing with commands** (see Editing with commands in `architecture.md`): reading the structured view, a dry run, and applying a batch. For agents, that's the main way to change an idea. MCP tokens have the same purposes as the cli's ("bot", "bot associated with me", "me") so attribution works the same way. **Built** (step 9, part 5): see the hosted MCP server in `mvp/architecture-backend.md`.

Desired commands:


idea filter/sort =  "user" "userbot" "mybot" "allbots" "allusers" "alluserbots" "all"

```text
ideaf sync - syncs changes to Idea factory a POST action only works if idea in progress. Refuses with "pull first" if Ideation Factory has a newer version of a file than the one you edited from; `--force` uploads anyway, replacing it (see Base versions in `architecture.md`). While the idea's draft has changes (people editing it), your changes go into the draft instead, on top of theirs, block by block, each saying how it read when you pulled; no version is made. If someone changed the same text since you pulled, it's refused: `ideaf pull` merges the draft into your files (conflicts marked), and you sync again. `--overwrite-draft` makes a version over the draft instead, a force push: its changes in those blocks are overwritten for everyone in it, and they're told. Files added, moved (the same text at a new path) or removed go into the draft too, as files it makes, renames or deletes, and the server fixes the links to a moved file.
ideaf sync <file|dir> - by default sync looks from the git root dir (if it exits), this allows users to scope an upload to a specific directory

ideaf show --blocks - the structured view of the idea: each file's sections and blocks with their ids and text, and the open comments and what they're on. What a skill reads before building a batch of edit commands. `--json` for agents.

ideaf edit <batch.json> [-m message] [--dry-run] - edit the idea in Ideation Factory with commands (replace, insert, delete, move, rename-heading, set-section, rename/create/delete file; see Editing with commands in `architecture.md`). A batch makes one new version. `--dry-run` shows the diff and what happens to each comment. If the idea moved on since the batch was built, it's replayed onto the latest version, and refused with the conflicting commands listed if any no longer apply. Refuses if you have local edits that aren't synced, so they aren't stranded. Afterwards, `ideaf pull` brings the result into your files.

ideaf pull - bring the idea's latest version into your files: accepted suggestions and anything synced from another machine. While the idea's draft has changes, it brings the draft instead, so what you edit and sync next goes on top of everyone's: files the draft makes are written, ones it renames moved, and ones it deletes removed (an edited copy is kept, untracked). Merges with your local edits (3-way, using each file's base: what you last pulled or synced); conflicts are left for you to resolve, like git.

ideaf list - list ideas for this repo (filter by your ideas by defaut) display active one first with an indication that it is the active one

ideaf start - start an idea. Walk through required fields if not present in cli args. The team is optional: with no team (and no default team in config), the idea has no team and is private to you until it's moved into a team (`ideaf move --team <team>`). It never creates branches or worktrees: those are yours to manage, and the idea is tied to whatever branch you're on. It says where to read and discuss the idea on the web: its address, like `mobile/idea/9` (or `@riley/idea/3` for your own), and the link to it.

ideaf change - change the idea you are working on: by ID, by `--title`, or picked from a list at a terminal (yours by default). It never runs git: if the idea is on another branch, it prints the commands that get there and stops, and `--here` ties the idea to this branch instead. If that branch is checked out in another worktree, it says where.

ideaf --version (or `ideaf version`) - print the cli's version.

ideaf auth login | status | logout - sign in through the browser with OAuth (the code comes back on localhost, or you paste it where there's no browser), choosing what this sign-in may do: who acts with it (you, or a bot), read only or not, and which teams or ideas it reaches. One sign-in per server, kept in the OS keychain; the 15-minute access token is refreshed as needed. In CI, `IDEAF_TOKEN` (a personal token) wins over the sign-in (see `mvp/architecture-cli.md`).
```

We also need team logic in the cli tooling.

Fetching and making comments is also needed. The taget audience for this subcommand is bots/skills


## Config

Support a config file in the git root dir if it is a git repo. Some example config is to disallow a subdir from being uploaded to ideation factory and the base url for converting relative code references. As well as the default branch is for the repo. Default team as well.

## Uploads

The upload process should support `ideaf change` accross machines where possible. So for example, if it is associated with a origin branch, that should be included in the metadata where possible.

### base versions and the state file

To track comments exactly and avoid overwriting newer versions, every sync sends each file's **base**: the hash of the content last uploaded or downloaded on this machine (see Base versions in `architecture.md`). The cli keeps these in a state file, **one per idea**, because a repository can hold several ideas, usually one per branch or worktree.

- **Where:** in git's shared directory (`$(git rev-parse --git-common-dir)/ideaf/<idea-id>.json`). It's shared by every worktree of the repository and never committed. Outside a git repository, it's `.ideaf/state/<idea-id>.json` in the synced root.
- **What:** the idea id, its branch or worktree, and for each file its path, base hash and version.
- **When it changes:** after every sync and pull. `ideaf change` and `ideaf start` set it up for the idea they switch to. On a new machine, a pull writes it (the files then match the latest version exactly).
- **One at a time:** `sync`, `pull` and `edit` hold a lock on the idea (`<idea-id>.lock` next to its state) for the whole command, so two `ideaf` processes can't upload from the same base or overwrite each other's state. A second one waits up to 5 seconds, then exits as busy (exit code 10), naming the process that has it. Ctrl-C (or a kill) releases the lock on the way out. A lock left by a process that's gone is taken over; one from another machine (a shared disk) after 10 minutes. `ideaf unlock` removes a lock by hand, like `rm .git/index.lock` for git, after saying who held it; it won't remove one held by an `ideaf` still running on this machine unless given `--force`.
- **Lost or missing state:** the base is unknown, so sync asks you to pull first, or `--force`.

This is separate from the repository config file (see Config), which is committed and shared.

### media

`ideaf sync` uploads the images the synced markdown references (`![alt](./img/flow.png)`), resolved relative to each file, so they render in Ideation Factory. Only referenced images are sent, never whole folders, and each exactly as it is on disk. For a version, the server is asked which the idea has no copy of yet (`missing_images`), only those are uploaded, and the sync names them all; while the draft has changes, new and changed images are staged in it at their own paths, with the text. `ideaf start` uploads them right after making the idea, as its second version. Images over the deployment's size limit (set by a site admin, 10 MB by default), not found, or of an unsupported type (or whose bytes don't match their ending) are named in the sync with why, show on the page as not uploaded and why, and sync lists them. One not found is named as that (`notFound`): it's no file, so the web app's Files tree has no row for it, where the others are rows in gray. `ideaf pull` writes the images the pulled Markdown refers to (the version's, or the draft's), and keeps one you've edited since it was pulled. One renamed or moved on the site (the same picture at a new path, its old one no longer referred to) is moved here too: the copy at its old path is removed, unless you've edited it since. **Built.** Other media (PDFs, video, archives, code) is never uploaded; links to it are rewritten to the code host like code references (see below). Not built yet: repo config to exclude paths or set a lower image size limit than the deployment's; images in raw HTML (`<img src>`).

### relative urls

#### code references (non md)

If the md file include links code support bidirectional transformation of the references. When it is uploaded they should be translated to, say github.com links. Then when it is downloaded it should support converting those back to relative urls.

####

When MD files refererneces another md file that is uploaded this should be relolvable in the app.
