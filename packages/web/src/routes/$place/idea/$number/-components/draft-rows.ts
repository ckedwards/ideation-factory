// The draft's changes as the list of changes shows them (docs: Files in the browser, In the draft's
// dialogs): one row each, except a folder renamed or deleted, which is a rename or delete of each of its
// files underneath and one row here, "Renamed research to findings (4 files)", with one Undo. An image
// the draft renames is a row too, and one of its folder's when it moved with it: the draft keeps those
// beside its changes (renamedImages), so they're put among them here.
import type { DraftChange, ImageRename } from '@ideaf/core'

/** A change as the draft read has it, or an image it renames, made into one. */
export interface DraftChangeEntry {
  key: string
  change: DraftChange | ImageRename
  by: { user: string; bot: string | null }
  at: number
}

/** An image the draft renames, as its read lists it. */
export interface RenamedImage {
  key: string
  path: string
  was: string
  by: { user: string; bot: string | null }
  at: number
}

const isRename = (change: DraftChangeEntry['change']) => change.kind === 'rename-file' || change.kind === 'rename-image'

/**
 * The draft's changes with the images it renames among them (`entry` makes each one a change): beside
 * the renames made with it, when a folder was renamed, else after the rest.
 */
export function withImageRenames<T extends DraftChangeEntry, I extends RenamedImage, U extends DraftChangeEntry>(
  entries: readonly T[],
  images: readonly I[],
  entry: (image: I) => U,
): Array<T | U> {
  const out: Array<T | U> = [...entries]
  for (const image of images) {
    const made = entry(image)
    let at = -1
    out.forEach((e, i) => {
      if (isRename(e.change) && together(e, made)) {
        at = i
      }
    })
    out.splice(at < 0 ? out.length : at + 1, 0, made)
  }
  return out
}

/** A row of the list: the changes it stands for (Undo takes them all back) and what it says. */
export interface DraftRow<T extends DraftChangeEntry> {
  /** Its first change's key: the row's own. */
  key: string
  keys: string[]
  entries: T[]
  /** For a folder renamed or deleted: what to call it; null for a row of one change. */
  folder: { label: string } | null
}

/**
 * The rows: renames, or deletes, made together (one request, by one caller) of every file in a
 * folder are one row; everything else, a row each. `deletedPath` names a file the draft deletes;
 * `livePaths`, the draft's files, to tell a folder deleted whole from some of its files.
 */
export function rowsOf<T extends DraftChangeEntry>(
  entries: readonly T[],
  deletedPath: (file: string) => string | null,
  livePaths: readonly string[],
): Array<DraftRow<T>> {
  const rows: Array<DraftRow<T>> = []
  let i = 0
  while (i < entries.length) {
    const first = entries[i]!
    const kind = first.change.kind
    let j = i + 1
    if (isRename(first.change) || kind === 'delete-file') {
      while (j < entries.length && together(first, entries[j]!)) {
        j++
      }
    }
    const run = entries.slice(i, j)
    const folder =
      run.length < 2
        ? null
        : isRename(first.change)
          ? renamedFolder(run.map((e) => e.change as { was: string; path: string }))
          : deletedFolder(
              run.map((e) => deletedPath((e.change as Extract<DraftChange, { kind: 'delete-file' }>).file)),
              livePaths,
            )
    if (folder) {
      rows.push({ key: first.key, keys: run.map((e) => e.key), entries: run, folder: { label: folder } })
    } else {
      for (const e of run) {
        rows.push({ key: e.key, keys: [e.key], entries: [e], folder: null })
      }
    }
    i = j
  }
  return rows
}

/**
 * Made in the same go: the same kind of file change (a page or an image renamed is the same kind), at
 * the same moment, by the same caller.
 */
function together(a: DraftChangeEntry, b: DraftChangeEntry): boolean {
  const same = a.change.kind === b.change.kind || (isRename(a.change) && isRename(b.change))
  return same && a.at === b.at && a.by.user === b.by.user && a.by.bot === b.by.bot
}

/** "Renamed research to findings (4 files)", if the renames move one folder's files together. */
function renamedFolder(renames: Array<{ was: string; path: string }>): string | null {
  const first = renames[0]!
  // from the deepest folder of the first file's path up, the first that maps every file the same way
  for (let at = first.was.lastIndexOf('/'); at > 0; at = first.was.lastIndexOf('/', at - 1)) {
    const from = first.was.slice(0, at)
    const rest = first.was.slice(at + 1)
    if (!first.path.endsWith(`/${rest}`)) {
      continue
    }
    const to = first.path.slice(0, first.path.length - rest.length - 1)
    const all = renames.every((r) => r.was.startsWith(`${from}/`) && r.path === `${to}/${r.was.slice(from.length + 1)}`)
    if (all) {
      return `Renamed ${from} to ${to} (${renames.length} files)`
    }
  }
  return null
}

/** "Deleted research (4 files)", if the deletes leave a folder with nothing in it. */
function deletedFolder(paths: Array<string | null>, livePaths: readonly string[]): string | null {
  if (paths.some((p) => p === null)) {
    return null
  }
  const folders = (paths as string[]).map((p) => p.split('/').slice(0, -1))
  const common: string[] = []
  for (let i = 0; folders.every((f) => i < f.length && f[i] === folders[0]![i]); i++) {
    common.push(folders[0]![i]!)
  }
  const folder = common.join('/')
  if (!folder || livePaths.some((p) => p.startsWith(`${folder}/`))) {
    return null
  }
  return `Deleted ${folder} (${paths.length} files)`
}

/**
 * How many files the draft changes: their text, their path, made or deleted. `latest` is the latest
 * version's text of each file, by ID.
 */
export function filesChanged(
  files: ReadonlyArray<{ file: string; content: string; made: string | null; was: string | null }>,
  deleted: number,
  latest: ReadonlyMap<string, string>,
): number {
  return files.filter((f) => f.made !== null || f.was !== null || latest.get(f.file) !== f.content).length + deleted
}
