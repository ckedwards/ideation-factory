// ideaf start: start an idea from Markdown files, and make it this working
// tree's idea. Branches are the user's to make: the idea is on whichever one
// is checked out. With --brainstorm it starts with no version: the files and
// their images go into its draft, where people write it together, and
// committing the draft makes version 1.
import { ideaPath } from '@ideaf/api'
import { contentHash } from '@ideaf/core'
import { CliError, type Context, EXIT } from '../context.ts'
import { imagesForVersion, imagesIntoDraft, localImages, trackedImages } from '../images.ts'
import { gitHint, readText, scanMarkdown, scopeFrom, setActiveIdea, writeState, writeText } from '../workspace.ts'

export async function start(
  ctx: Context,
  flags: { title?: string; description?: string; team?: string; brainstorm?: boolean },
  path: string | undefined,
): Promise<number> {
  const scope = scopeFrom(ctx.ws, ctx.io.cwd, path)
  const paths = await scanMarkdown(ctx.ws, scope)
  // a brainstorm can start from nothing: one empty page
  if (paths.length === 0 && !flags.brainstorm) {
    throw new CliError(`no Markdown files in ${scope || 'this folder'}`, EXIT.usage, 'no_files')
  }

  let title = flags.title?.trim()
  if (!title && ctx.io.interactive && !ctx.json) {
    title = (await ctx.io.ask('Title'))?.trim()
  }
  if (!title) {
    throw new CliError('an idea needs a title: pass --title "…"', EXIT.usage, 'no_title')
  }

  const files = await Promise.all(paths.map(async (p) => ({ path: p, content: (await readText(ctx.ws, p))! })))
  const hint = gitHint(ctx.ws)
  if (flags.brainstorm) {
    return startBrainstorm(ctx, { ...flags, title }, files)
  }
  const created = await ctx.api.createIdea({
    title,
    ...(flags.description ? { description: flags.description } : {}),
    ...(flags.team ? { team: flags.team } : {}),
    files,
    ...(hint ? { gitHint: hint } : {}),
  })
  // the images the Markdown refers to go up next: an idea can't take them before it exists, so they
  // make its second version, with nothing else changed
  const images = await localImages(ctx, files)
  let version = created.version
  let tracked: Record<string, string> = {}
  if (images.some((i) => 'hash' in i)) {
    const named = await imagesForVersion(ctx, created.idea, images)
    if (named.some((n) => 'hash' in n)) {
      version = (await ctx.api.sync({ idea: created.idea, files: [], images: named })).version
      tracked = trackedImages(images, named)
    }
  }
  const pulled = await ctx.api.pull({ idea: created.idea, version })

  const local = new Map(await Promise.all(files.map(async (f) => [f.path, await contentHash(f.content)] as const)))
  await writeState(ctx.ws, {
    idea: created.idea,
    server: ctx.server,
    version,
    branch: ctx.ws.git?.branch ?? null,
    files: Object.fromEntries(
      pulled.files
        .filter((f) => local.get(f.path) === f.hash)
        .map((f) => [f.path, { file: f.file, base: f.hash, version }]),
    ),
    images: tracked,
  })
  await setActiveIdea(ctx.ws, created.idea)

  // where people read and discuss it: mobile/idea/9 on the server
  const url = `${ctx.server}${ideaPath(created.place, created.number)}`
  ctx.say(
    `Started "${title}" as ${created.place}/idea/${created.number}, v${version} with ${paths.length} file${paths.length === 1 ? '' : 's'}${Object.keys(tracked).length ? ` and ${Object.keys(tracked).length} image${Object.keys(tracked).length === 1 ? '' : 's'}` : ''}:`,
  )
  for (const f of pulled.files) {
    ctx.say(`  ${f.file}  ${f.path}`)
  }
  ctx.say(`Read it, and comment, at ${url}`)
  ctx.result({
    idea: created.idea,
    place: created.place,
    number: created.number,
    url,
    version,
    files: pulled.files.map((f) => ({ file: f.file, path: f.path })),
    images: Object.keys(tracked),
  })
  return EXIT.ok
}

/**
 * A brainstorm: the idea made with no version, its files in its draft, then the images they show staged
 * there. What's here is tracked as the draft has it, so the next sync sends only what changes into it.
 */
async function startBrainstorm(
  ctx: Context,
  flags: { title: string; description?: string; team?: string },
  files: Array<{ path: string; content: string }>,
): Promise<number> {
  const hint = gitHint(ctx.ws)
  const created = await ctx.api.createIdea({
    title: flags.title,
    brainstorm: true,
    ...(flags.description ? { description: flags.description } : {}),
    ...(flags.team ? { team: flags.team } : {}),
    files,
    ...(hint ? { gitHint: hint } : {}),
  })
  const images = await localImages(ctx, files)
  const staged = new Set(await imagesIntoDraft(ctx, created.idea, images, undefined))
  const draft = await ctx.api.getDraft({ idea: created.idea })
  // the page the server started it with, when it was given none
  const here = new Set(files.map((f) => f.path))
  for (const f of draft.files) {
    if (!here.has(f.path)) {
      await writeText(ctx.ws, f.path, f.content)
    }
  }
  const tracked = Object.fromEntries(
    images.flatMap((i) => ('hash' in i && staged.has(i.path) ? [[i.path, i.hash]] : [])),
  )
  await writeState(ctx.ws, {
    idea: created.idea,
    server: ctx.server,
    version: 0,
    branch: ctx.ws.git?.branch ?? null,
    files: Object.fromEntries(
      draft.files.map((f) => [
        f.path,
        {
          file: f.file,
          // a page made in the draft has no version to be based on
          base: '',
          version: 0,
          draft: { content: f.content, units: f.units.map((u) => ({ id: u.id, source: u.source, kind: u.kind })) },
        },
      ]),
    ),
    images: tracked,
  })
  await setActiveIdea(ctx.ws, created.idea)

  const url = `${ctx.server}${ideaPath(created.place, created.number)}`
  const pages = draft.files.length
  const pictures = Object.keys(tracked).length
  ctx.say(
    `Started "${flags.title}" as ${created.place}/idea/${created.number}, a brainstorm with ${pages} page${pages === 1 ? '' : 's'}${pictures ? ` and ${pictures} image${pictures === 1 ? '' : 's'}` : ''}:`,
  )
  for (const f of draft.files) {
    ctx.say(`  ${f.file}  ${f.path}`)
  }
  ctx.say(`Write it together at ${url}; \`ideaf sync\` sends your edits into it.`)
  ctx.say('Turn it into an idea there, or with `ideaf draft commit`, which makes version 1.')
  ctx.result({
    idea: created.idea,
    place: created.place,
    number: created.number,
    url,
    version: 0,
    brainstorm: true,
    files: draft.files.map((f) => ({ file: f.file, path: f.path })),
    images: Object.keys(tracked),
  })
  return EXIT.ok
}
