// ideaf sync: upload the Markdown that changed since it was last synced or
// pulled, each with its base, so the server can follow comments and refuse
// with "pull first" if the idea moved on.
//
// While the idea's draft has changes (people editing it), what you changed
// goes into the draft instead, on top of theirs: the difference between the
// draft as you pulled it and your files, block by block, each block saying
// how it read when you pulled. If someone changed the same block since, it's
// refused: pull (which merges the draft into your files, conflicts marked) and
// sync again. Files added, moved (the same text at a new path) or removed go
// into the draft too, as files it makes, renames or deletes; the server fixes
// links to a moved file. --overwrite-draft makes a version over the draft
// instead, as a force push: everyone in the draft loses those changes, and is
// told. A brainstorm (an idea with no version yet) has only its draft, so
// what's synced always goes into it.
//
// The images the Markdown refers to go too (images.ts): with a version, those
// the server lacks uploaded and every one named; into the draft, each new or
// changed one staged at its own path. One that can't go is named with why.
import { ApiError } from '@ideaf/api'
import { blocksOfSource, contentHash, type DraftChange, draftChanges, type Idea } from '@ideaf/core'
import { CliError, type Context } from '../context.ts'
import { EXIT } from '../context.ts'
import { gitHint, type IdeaState, readText, scanMarkdown, scopeFrom, writeState } from '../workspace.ts'
import { confirmingDraft } from './draft.ts'
import { describeOutcomes } from './output.ts'
import { imagesChanged, imagesForVersion, imagesIntoDraft, localImages, trackedImages } from '../images.ts'
import { pullInto } from './pull.ts'

export function sync(
  ctx: Context,
  flags: { idea?: string; force?: boolean; overwriteDraft?: boolean },
  path: string | undefined,
): Promise<number> {
  return ctx.locked(flags.idea, ({ id, state }) => run(ctx, id, state, flags, path))
}

async function run(
  ctx: Context,
  id: string,
  state: IdeaState,
  flags: { force?: boolean; overwriteDraft?: boolean },
  path: string | undefined,
): Promise<number> {
  const scope = scopeFrom(ctx.ws, ctx.io.cwd, path)
  const inScope = (p: string) => !scope || p === scope || p.startsWith(`${scope}/`)
  const local = new Map<string, { content: string; hash: string }>()
  for (const p of await scanMarkdown(ctx.ws, scope)) {
    const content = (await readText(ctx.ws, p))!
    local.set(p, { content, hash: await contentHash(content) })
  }

  const files: Array<{ file?: string; path: string; content: string; base?: string }> = []
  const gone = Object.entries(state.files).filter(([p]) => inScope(p) && !local.has(p))
  // a file pulled from the draft was its text there
  const pulledHash = new Map<string, string>()
  for (const [p, f] of gone) {
    if (f.draft) {
      pulledHash.set(p, await contentHash(f.draft.content))
    }
  }
  const renamedFrom = new Set<string>()
  for (const [p, { content, hash }] of local) {
    const tracked = state.files[p]
    if (tracked) {
      // changed since it was pulled: from the draft's text, if it came from the draft
      if (hash !== (tracked.draft ? await contentHash(tracked.draft.content) : tracked.base)) {
        files.push({ file: tracked.file, path: p, content, base: tracked.base })
      }
      continue
    }
    // a file that disappeared with exactly this content (as it was pulled) was moved here: a rename
    const moved = gone.find(([old, f]) => (pulledHash.get(old) ?? f.base) === hash && !renamedFrom.has(old))
    if (moved) {
      renamedFrom.add(moved[0])
      files.push({ file: moved[1].file, path: p, content, base: moved[1].base })
    } else {
      files.push({ path: p, content })
    }
  }
  const deleted = gone.filter(([p]) => !renamedFrom.has(p)).map(([, f]) => f.file)
  // the images the Markdown here refers to
  const images = await localImages(
    ctx,
    [...local].map(([p, f]) => ({ path: p, content: f.content })),
  )
  const newImages = imagesChanged(images, state.images)

  if (files.length === 0 && deleted.length === 0 && !newImages) {
    ctx.say('Nothing to sync.')
    ctx.result({ idea: id, version: state.version, uploaded: [], deleted: [] })
    return EXIT.ok
  }

  if (flags.overwriteDraft && state.version === 0) {
    throw new CliError(
      "a brainstorm has only its draft, so there's no version to overwrite it with: sync without --overwrite-draft",
      EXIT.usage,
      'usage',
    )
  }
  // the draft has changes, or is all a brainstorm has: yours go into it, on top of everyone's, unless
  // you're overwriting it
  if (!flags.overwriteDraft) {
    const draft = await ctx.api.getDraft({ idea: id }).catch(() => null)
    if (draft && (draft.changes.length > 0 || draft.version === 0)) {
      return intoDraft(ctx, id, state, files, deleted, images)
    }
  }

  const named = await imagesForVersion(ctx, id, images)
  const hint = gitHint(ctx.ws)
  const result = await confirmingDraft(ctx, flags.overwriteDraft === true, (overwriteDraft) =>
    ctx.api.sync({
      idea: id,
      files,
      ...(deleted.length ? { deleted } : {}),
      ...(flags.force ? { force: true } : {}),
      // the server remembers where it was last synced from, for other machines
      ...(hint ? { gitHint: hint } : {}),
      ...(overwriteDraft ? { overwriteDraft } : {}),
      ...(named.length > 0 ? { images: named } : {}),
    }),
  )
  if (!result) {
    return EXIT.ok
  }
  const pulled = await ctx.api.pull({ idea: id, version: result.version })
  const hashes = new Map([...local].map(([p, f]) => [p, f.hash]))
  const next = {
    ...state,
    version: result.version,
    branch: hint?.branch ?? state.branch,
    files: { ...state.files },
    images: trackedImages(images, named),
  }
  for (const p of Object.keys(next.files)) {
    if (inScope(p) && !local.has(p)) {
      delete next.files[p]
    }
  }
  for (const f of pulled.files) {
    if (hashes.get(f.path) === f.hash) {
      next.files[f.path] = { file: f.file, base: f.hash, version: result.version }
    }
  }
  await writeState(ctx.ws, next)

  const sentImages = Object.keys(next.images).filter((p) => state.images?.[p] !== next.images[p]).length
  ctx.say(
    `Synced ${files.length} file${files.length === 1 ? '' : 's'}${deleted.length ? ` and deleted ${deleted.length}` : ''}${sentImages ? `${deleted.length ? ',' : ' and'} ${sentImages} image${sentImages === 1 ? '' : 's'}` : ''} as v${result.version}.`,
  )
  for (const line of describeOutcomes(result.comments)) {
    ctx.say(line)
  }
  ctx.result({
    idea: id,
    ...result,
    uploaded: files.map((f) => f.path),
    deleted,
    images: named.map((n) => ('hash' in n ? { path: n.path, hash: n.hash } : n)),
  })
  return EXIT.ok
}

/**
 * Sends what changed here into the idea's draft: the difference between the draft as it was pulled
 * and these files, as the draft's own changes, each block saying how it read then. Then pulls the
 * draft back, now with these changes and anyone else's, so what's edited next goes on top of it.
 */
async function intoDraft(
  ctx: Context,
  id: string,
  state: IdeaState,
  files: Array<{ file?: string; path: string; content: string }>,
  deleted: string[],
  images: Awaited<ReturnType<typeof localImages>>,
): Promise<number> {
  // edited where they were; the rest are files made, or moved (the same text at a new path)
  const edited = files.filter((f) => f.file && state.files[f.path]?.file === f.file)
  const pathOf = new Map(Object.entries(state.files).map(([p, f]) => [f.file, p]))
  const fileChanges: DraftChange[] = files.flatMap((f): DraftChange[] => {
    if (!f.file) {
      return [{ kind: 'create-file', path: f.path, markdown: f.content }]
    }
    const was = pathOf.get(f.file)
    return was !== undefined && was !== f.path ? [{ kind: 'rename-file', file: f.file, path: f.path, was }] : []
  })
  const deletes: DraftChange[] = deleted.map((file) => ({ kind: 'delete-file', file }))
  if (edited.some((f) => !state.files[f.path]!.draft)) {
    throw new CliError(
      "the idea's draft has changes your files don't have: run `ideaf pull` to bring them in (merging your edits), then sync again",
      EXIT.pullFirst,
      'pull_first',
    )
  }
  // the draft as it was pulled, and these files' blocks known as its blocks where they can be told
  const pulled = Object.entries(state.files).flatMap(([path, f]) => (f.draft ? [{ path, ...f, draft: f.draft }] : []))
  const numbers = pulled.flatMap((f) => [f.file, ...f.draft.units.map((u) => u.id)]).map((i) => Number(i.slice(1)))
  const base: Idea = {
    files: pulled.map((f) => ({
      id: f.file,
      path: f.path,
      source: f.draft.content,
      unitIds: f.draft.units.map((u) => u.id),
    })),
    nextId: 1 + Math.max(0, ...numbers.filter(Number.isFinite)),
  }
  const blocks = Object.fromEntries(
    edited.map((f) => {
      const was = state.files[f.path]!.draft!.units as Parameters<typeof blocksOfSource>[0]
      return [state.files[f.path]!.file, blocksOfSource(was, f.content)]
    }),
  )
  const made = draftChanges(base, blocks)
  if (!made.ok) {
    throw new CliError(
      `your changes don't apply to the draft as you pulled it: ${made.message}`,
      EXIT.conflict,
      'conflict',
    )
  }
  const changes = [...fileChanges, ...made.changes, ...deletes]
  // new and changed images first, so the text that shows them finds them there
  const staged = await imagesIntoDraft(ctx, id, images, state.images)
  if (changes.length === 0 && staged.length > 0) {
    const n = staged.length
    ctx.say(`Sent ${n} image${n === 1 ? '' : 's'} to the draft.`)
    const back = await pullInto(ctx, id)
    ctx.result({ idea: id, draft: true, changes: [], images: staged, pulled: back.changes })
    return back.exit
  }
  if (changes.length === 0) {
    ctx.say('Nothing to sync.')
    ctx.result({ idea: id, draft: true, changes: [] })
    return EXIT.ok
  }
  try {
    await ctx.api.changeDraft({ idea: id, changes })
  } catch (error) {
    if (error instanceof ApiError && error.code === 'conflict') {
      throw new CliError(
        'someone changed some of the same text in the draft since you pulled: run `ideaf pull` to merge it into your files (conflicts marked), then sync again',
        EXIT.pullFirst,
        'pull_first',
        error.details,
      )
    }
    throw error
  }
  const n = changes.length
  ctx.say(`Sent ${n} change${n === 1 ? '' : 's'} to the draft, on top of everyone's.`)
  const back = await pullInto(ctx, id)
  ctx.say(
    back.version === 0
      ? 'Turn it into an idea in the web app, or with `ideaf draft commit`, when it’s ready.'
      : 'Commit the draft in the web app, or with `ideaf draft commit`.',
  )
  ctx.result({ idea: id, draft: true, changes, pulled: back.changes })
  return back.exit
}
