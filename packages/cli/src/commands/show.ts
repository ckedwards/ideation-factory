// ideaf show --blocks: the structured view an agent reads before building a
// batch: each file's sections and blocks with their IDs, and the open comments.
// A brainstorm has no version yet: its blocks are its draft's, which is what
// a comment on its words names.
import { CliError, type Context, EXIT } from '../context.ts'
import { excerpt, truncate } from './output.ts'
import { markSeen } from './pull.ts'

export async function show(
  ctx: Context,
  flags: { idea?: string; blocks?: boolean; version?: string },
): Promise<number> {
  if (!flags.blocks) {
    throw new CliError('use `ideaf show --blocks` (the only view so far)', EXIT.usage, 'usage')
  }
  const { id } = await ctx.idea(flags.idea)
  const version = flags.version ? Number(flags.version) : undefined
  const view = await ctx.api.showBlocks({ idea: id, ...(version ? { version } : {}) })
  const brainstorm = view.version === 0
  const files = brainstorm
    ? (await ctx.api.getDraft({ idea: id })).files.map((f) => ({
        id: f.file,
        path: f.path,
        entries: f.units.map((u) => ({ id: u.id, source: u.source, depth: 0 })),
      }))
    : view.files.map((f) => ({
        id: f.id,
        path: f.path,
        entries: f.entries.map((e) => ({
          id: e.id,
          source: e.source,
          depth: Math.max(0, e.path.length - (e.kind === 'heading' ? 1 : 0)),
        })),
      }))
  ctx.result(brainstorm ? { ...view, brainstorm: true, draft: files } : view)
  if (!brainstorm) {
    await markSeen(ctx, id, view.version)
  }
  if (ctx.json) {
    return EXIT.ok
  }

  ctx.say(brainstorm ? `${id}, a brainstorm with no version yet: its draft` : `${id} v${view.version}`)
  const onIdea = view.comments.filter((c) => c.anchor?.kind === 'idea')
  if (onIdea.length) {
    ctx.say('\ncomments on the idea:')
  }
  for (const c of onIdea) {
    ctx.say(`  ${c.id.padEnd(4)} ${excerpt(c.body, 90)}${replies(c.replies.length)}`)
  }
  for (const file of files) {
    ctx.say(`\n${file.id}  ${file.path}`)
    for (const { id: entry, source, depth } of file.entries) {
      ctx.say(`  ${entry.padEnd(5)} ${'  '.repeat(depth)}${truncate(source, 100 - depth * 2)}`)
    }
    const comments = view.comments.filter((c) => c.anchor && 'file' in c.anchor && c.anchor.file === file.id)
    if (comments.length) {
      ctx.say('  comments:')
    }
    for (const c of comments) {
      const on =
        c.anchor?.kind === 'text'
          ? `on "${truncate(c.anchor.quote, 40)}"`
          : c.anchor?.kind === 'section'
            ? `on section ${c.anchor.section}`
            : c.anchor?.kind === 'block'
              ? `on block ${c.anchor.block}`
              : 'on the file'
      ctx.say(`    ${c.id.padEnd(4)} ${on}: ${excerpt(c.body, 70)}${replies(c.replies.length)}`)
    }
  }
  return EXIT.ok
}

const replies = (n: number) => (n ? ` (${n} repl${n === 1 ? 'y' : 'ies'})` : '')
