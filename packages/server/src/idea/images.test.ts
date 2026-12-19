// An idea's images in its actor (docs: Image uploads, step 2): staged in the draft at a path chosen
// beside the page, committed when the text shows them, dropped when it doesn't, carried from version
// to version, and kept by restore points. IdeaService without Rivet, as service.test.ts runs it.
import { describe, expect, test } from 'bun:test'
import { inProcessCore } from '../core-pool/runner.ts'
import { MemoryFileStore } from '../files/memory.ts'
import { DEFAULT_LIMITS, type Limits } from '../limits.ts'
import { bunSql } from '../sql/sql-bun.ts'
import { migrate } from './schema.ts'
import { type Caller, IdeaService, type WriteResult } from './service.ts'

const OWNER: Caller = { user: 'riley', bot: null, purpose: 'me' }
// f1 docs/offline.md: s2, b3; f4 notes.md: b5; next ID 6
const OFFLINE = '# Offline\n\nIt syncs later.\n'
const NOTES = 'Notes, with ![a chart](images/chart.png).\n'

async function created(limits: Limits = DEFAULT_LIMITS) {
  const sql = bunSql()
  await migrate(sql)
  let clock = 1_000
  const service = new IdeaService('idea-1', {
    sql,
    files: new MemoryFileStore(),
    core: inProcessCore(),
    limits,
    now: () => clock++,
  })
  let n = 0
  const write = async (write: unknown, caller: Caller = OWNER) =>
    (await service.write({ key: `k${++n}`, caller, write })).result
  value(
    await write({
      type: 'create',
      title: 'Offline',
      files: [
        { path: 'docs/offline.md', content: OFFLINE },
        { path: 'notes.md', content: NOTES },
      ],
    }),
  )
  return { service, write }
}

const value = (r: WriteResult) => {
  if (!r.ok) {
    throw new Error(`expected ok: ${JSON.stringify(r.error)}`)
  }
  return r.value
}

const stage = (page: string, name: string | null, hash: string, bytes = 100) => ({
  type: 'stageImage',
  page,
  name,
  hash,
  bytes,
  mime: 'image/png',
  width: 3,
  height: 2,
})
const H = (c: string) => c.repeat(64)
const image = (path: string, hash: string, bytes = 100) => ({
  path,
  hash,
  bytes,
  type: 'image/png' as const,
  width: 3,
  height: 2,
})
/** Puts a link to an image at the top of docs/offline.md. */
const link = (to: string) => ({
  type: 'draft',
  changes: [{ kind: 'insert', at: { start: 'f1' }, markdown: `![](${to})` }],
})

describe('an image put in the draft', () => {
  test('goes in images/ beside its page, under its own name or the page’s', async () => {
    const { service, write } = await created()
    expect(value(await write(stage('f1', 'Flow Chart.PNG', H('a'))))).toEqual({
      kind: 'image',
      path: 'docs/images/flow-chart.png',
      reused: false,
    })
    expect(value(await write(stage('f1', null, H('b'))))).toMatchObject({ path: 'docs/images/offline-1.png' })
    expect(value(await write(stage('f1', null, H('c'))))).toMatchObject({ path: 'docs/images/offline-2.png' })
    // the same picture again: the file that's there, nothing staged twice
    expect(value(await write(stage('f1', 'flow chart.png', H('a'))))).toMatchObject({ reused: true })
    expect((await service.images('draft')).map((i) => i.path)).toEqual([
      'docs/images/flow-chart.png',
      'docs/images/offline-1.png',
      'docs/images/offline-2.png',
    ])
  })

  test('for a page the draft doesn’t have, refused', async () => {
    const { write } = await created()
    expect(await write(stage('f99', 'a.png', H('a')))).toMatchObject({ ok: false, error: { code: 'not_found' } })
  })

  test('past limits.max_idea_image_bytes, refused, saying the limit', async () => {
    const { write } = await created({ ...DEFAULT_LIMITS, maxIdeaImageBytes: 250 })
    value(await write(stage('f1', 'a.png', H('a'), 200)))
    expect(await write(stage('f1', 'b.png', H('b'), 100))).toMatchObject({
      ok: false,
      error: { code: 'too_large', message: expect.stringMatching(/^This idea’s images would pass/) },
    })
  })
})

describe('a version’s images', () => {
  test('a new idea’s: those its Markdown shows, not uploaded yet', async () => {
    const { service } = await created()
    expect(await service.images(1)).toEqual([{ path: 'images/chart.png', reason: 'not uploaded', notFound: true }])
  })

  test('a sync’s images it couldn’t send keep why, and whether a file’s there at all', async () => {
    const { service, write } = await created()
    const both = 'Notes, with ![a chart](images/chart.png) and ![a photo](images/photo.jpg).\n'
    value(
      await write({
        type: 'upload',
        files: [{ file: 'f4', path: 'notes.md', content: both }],
        force: true,
        images: [
          { path: 'images/chart.png', reason: 'is 14.2 MB, over this site’s 10 MB' },
          { path: 'images/photo.jpg', reason: 'not found', notFound: true },
        ],
      }),
    )
    // too big is a file of the repository's; not found is no file
    expect(await service.images(2)).toEqual([
      { path: 'images/chart.png', reason: 'is 14.2 MB, over this site’s 10 MB' },
      { path: 'images/photo.jpg', reason: 'not found', notFound: true },
    ])
    // and so they stay, carried to the next version with the links
    value(await write({ type: 'draft', changes: [{ kind: 'insert', at: { start: 'f1' }, markdown: 'More.' }] }))
    value(await write({ type: 'commit' }))
    expect(await service.images(3)).toEqual(await service.images(2))
  })

  test('committing takes those the text shows; one it doesn’t is left out', async () => {
    const { service, write } = await created()
    const shown = value(await write(stage('f1', 'shown.png', H('a')))) as { path: string }
    value(await write(stage('f1', 'dropped.png', H('b'))))
    value(await write(link('images/shown.png')))
    expect(shown.path).toBe('docs/images/shown.png')
    expect(value(await write({ type: 'commit' }))).toMatchObject({ version: 2 })
    expect(await service.images(2)).toEqual([
      image('docs/images/shown.png', H('a')),
      { path: 'images/chart.png', reason: 'not uploaded', notFound: true },
    ])
    // the draft starts again with none staged
    expect(await service.images('draft')).toEqual([])
    expect(await service.image(H('a'))).toEqual({ type: 'image/png' })
    expect(await service.image(H('b'))).toBeNull()
  })

  test('carried to the next version while the text still shows them; taken out with the last link', async () => {
    const { service, write } = await created()
    value(await write(stage('f1', 'a.png', H('a'))))
    value(await write(link('images/a.png')))
    value(await write({ type: 'commit' }))
    // a version made by commands, with the link still there
    value(await write({ type: 'draft', changes: [{ kind: 'insert', at: { start: 'f4' }, markdown: 'More.' }] }))
    value(await write({ type: 'commit' }))
    expect((await service.images(3)).map((i) => i.path)).toContain('docs/images/a.png')
    // the link taken out: the next version hasn't the image; v3 keeps it
    const draft = await service.draft()
    const block = draft.files.find((f) => f.file === 'f1')!.units.find((u) => u.source.includes('a.png'))!
    value(await write({ type: 'draft', changes: [{ kind: 'delete', id: block.id, was: block.source }] }))
    value(await write({ type: 'commit' }))
    expect((await service.images(4)).map((i) => i.path)).not.toContain('docs/images/a.png')
    expect((await service.images(3)).map((i) => i.path)).toContain('docs/images/a.png')
    expect(await service.image(H('a'))).toEqual({ type: 'image/png' })
  })
})

describe('the draft’s images', () => {
  test('go when it’s discarded, and come back with its restore point', async () => {
    const { service, write } = await created()
    value(await write(stage('f1', 'a.png', H('a'))))
    value(await write(link('images/a.png')))
    const discarded = value(await write({ type: 'discard' })) as { point: number }
    expect(await service.images('draft')).toEqual([])
    value(await write({ type: 'restore', point: discarded.point }))
    expect(await service.images('draft')).toEqual([image('docs/images/a.png', H('a'))])
    value(await write({ type: 'commit' }))
    expect((await service.images(2)).map((i) => i.path)).toContain('docs/images/a.png')
  })
})

describe('an image its text links to already', () => {
  test('uploaded at last, is a change of its own: committing makes a version with it', async () => {
    const { service, write } = await created()
    expect(await write({ type: 'commit' })).toMatchObject({ ok: false, error: { message: 'the draft is empty' } })
    // notes.md shows images/chart.png, which wasn't uploaded
    value(await write(stage('f4', 'chart.png', H('c'))))
    expect(value(await write({ type: 'commit' }))).toMatchObject({ version: 2 })
    expect(await service.images(2)).toEqual([image('images/chart.png', H('c'))])
  })
})

describe('an image renamed in the draft', () => {
  /** v2 with docs/images/a.png shown on docs/offline.md, and from notes.md too. */
  async function shown() {
    const made = await created()
    const { service, write } = made
    value(await write(stage('f1', 'a.png', H('a'))))
    value(await write(link('images/a.png')))
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'insert', at: { end: 'f4' }, markdown: '![](docs/images/a.png)' }],
      }),
    )
    value(await write({ type: 'commit' }))
    expect((await service.images(2)).map((i) => i.path)).toContain('docs/images/a.png')
    return made
  }
  const rename = (was: string, path: string) => ({ type: 'draft', changes: [{ kind: 'rename-image', path, was }] })
  const sourceOf = async (service: IdeaService, file: string) =>
    (await service.draft()).files.find((f) => f.file === file)!.content

  test('is staged at its new path with the same bytes, and every link to it is fixed', async () => {
    const { service, write } = await shown()
    expect(value(await write(rename('docs/images/a.png', 'docs/images/flow.png')))).toEqual({
      kind: 'draft',
      keys: ['image:docs/images/flow.png'],
    })
    expect(await service.imageList('draft')).toMatchObject({
      images: expect.arrayContaining([
        { ...image('docs/images/flow.png', H('a')), staged: true, was: 'docs/images/a.png' },
      ]),
    })
    expect(await sourceOf(service, 'f1')).toContain('![](images/flow.png)')
    expect(await sourceOf(service, 'f4')).toContain('![](docs/images/flow.png)')
    // the draft says so beside its changes, which are the link fixes
    const draft = await service.draft()
    expect(draft.renamedImages).toEqual([
      {
        key: 'image:docs/images/flow.png',
        path: 'docs/images/flow.png',
        was: 'docs/images/a.png',
        by: OWNER,
        at: expect.any(Number),
      },
    ])
    expect(draft.changes.map((c) => c.change.kind)).toEqual(['edit', 'edit'])
    // committed: the version has it at its new path only, and the one before keeps the old
    value(await write({ type: 'commit' }))
    const paths = (await service.images(3)).map((i) => i.path)
    expect(paths).toContain('docs/images/flow.png')
    expect(paths).not.toContain('docs/images/a.png')
    expect((await service.images(2)).map((i) => i.path)).toContain('docs/images/a.png')
    expect(await service.images('draft')).toEqual([])
  })

  test('undone by its key, or renamed back: nothing’s left in the draft', async () => {
    const { service, write } = await shown()
    value(await write(rename('docs/images/a.png', 'shared/flow.png')))
    expect(await sourceOf(service, 'f1')).toContain('![](../shared/flow.png)')
    value(await write({ type: 'undraft', key: 'image:shared/flow.png' }))
    expect(await service.images('draft')).toEqual([])
    expect(await sourceOf(service, 'f1')).toContain('![](images/a.png)')
    expect((await service.draft()).changes).toEqual([])
    // renamed twice is one rename from where the version has it
    value(await write(rename('docs/images/a.png', 'docs/images/b.png')))
    value(await write(rename('docs/images/b.png', 'docs/images/c.png')))
    expect(await service.imageList('draft')).toMatchObject({
      images: expect.arrayContaining([
        expect.objectContaining({ path: 'docs/images/c.png', was: 'docs/images/a.png' }),
      ]),
    })
    value(await write(rename('docs/images/c.png', 'docs/images/a.png')))
    expect(await service.images('draft')).toEqual([])
  })

  test('undone by its key however long its path is', async () => {
    const { service, write } = await shown()
    const far = `research/${'interviews/'.repeat(8)}images/2026-11-customer-session-whiteboard.png`
    expect(`image:${far}`.length).toBeGreaterThan(64)
    value(await write(rename('docs/images/a.png', far)))
    value(await write({ type: 'undraft', key: `image:${far}` }))
    expect(await service.images('draft')).toEqual([])
    expect((await service.draft()).changes).toEqual([])
  })

  test('the version’s path of one the draft has moved already is refused: it’s renamed where it is now', async () => {
    const { service, write } = await shown()
    value(await write(rename('docs/images/a.png', 'docs/images/b.png')))
    // as the tree shows it with the draft closed: the version's path
    expect(await write(rename('docs/images/a.png', 'docs/images/c.png'))).toMatchObject({
      ok: false,
      error: {
        code: 'conflict',
        message: 'docs/images/a.png is renamed in the draft already, to docs/images/b.png: rename that one',
      },
    })
    expect((await service.draft()).renamedImages.map((r) => r.path)).toEqual(['docs/images/b.png'])
  })

  test('one no page of the draft shows is refused, and isn’t listed once its links go: it leaves with the commit', async () => {
    const { service, write } = await shown()
    /** Takes out of the draft every block that shows `name`. */
    const unlink = async (name: string) => {
      const draft = await service.draft()
      const blocks = draft.files.flatMap((f) => f.units.filter((u) => u.source.includes(name)))
      value(
        await write({
          type: 'draft',
          changes: blocks.map((b) => ({ kind: 'delete', id: b.id, was: b.source })),
        }),
      )
    }
    // its links taken out first: renaming it would be a change to nothing
    await unlink('a.png')
    expect(await write(rename('docs/images/a.png', 'docs/images/flow.png'))).toMatchObject({
      ok: false,
      error: {
        code: 'conflict',
        message: 'docs/images/a.png: no page in the draft shows it, so it leaves when the draft is committed',
      },
    })
    expect(await service.images('draft')).toEqual([])
    expect((await service.draft()).renamedImages).toEqual([])

    // renamed first, then its links taken out: no longer listed, and still undone by its key
    const again = await shown()
    value(await again.write(rename('docs/images/a.png', 'docs/images/flow.png')))
    const draft = await again.service.draft()
    const blocks = draft.files.flatMap((f) => f.units.filter((u) => u.source.includes('flow.png')))
    value(
      await again.write({
        type: 'draft',
        changes: blocks.map((b) => ({ kind: 'delete', id: b.id, was: b.source })),
      }),
    )
    expect((await again.service.draft()).renamedImages).toEqual([])
    value(await again.write({ type: 'undraft', key: 'image:docs/images/flow.png' }))
    expect(await again.service.images('draft')).toEqual([])
  })

  test('with its folder’s pages, in one write: the page’s own link stays, and others follow', async () => {
    const { service, write } = await shown()
    const before = await sourceOf(service, 'f1')
    value(
      await write({
        type: 'draft',
        changes: [
          { kind: 'rename-file', file: 'f1', path: 'handbook/offline.md', was: 'docs/offline.md' },
          { kind: 'rename-image', path: 'handbook/images/a.png', was: 'docs/images/a.png' },
        ],
      }),
    )
    expect(await sourceOf(service, 'f1')).toBe(before)
    expect(await sourceOf(service, 'f4')).toContain('![](handbook/images/a.png)')
    // made at the same moment, so they read as one change: a folder renamed
    const draft = await service.draft()
    const rename = draft.changes.find((c) => c.change.kind === 'rename-file')!
    expect(draft.renamedImages.map((i) => [i.path, i.at])).toEqual([['handbook/images/a.png', rename.at]])
    value(await write({ type: 'commit' }))
    expect((await service.images(3)).map((i) => i.path)).toEqual(expect.arrayContaining(['handbook/images/a.png']))
  })

  test('a folder’s rename undone, its image then its page, leaves the draft with no changes', async () => {
    const { service, write } = await shown()
    const before = [await sourceOf(service, 'f1'), await sourceOf(service, 'f4')]
    const done = value(
      await write({
        type: 'draft',
        changes: [
          { kind: 'rename-file', file: 'f1', path: 'handbook/offline.md', was: 'docs/offline.md' },
          { kind: 'rename-image', path: 'handbook/images/a.png', was: 'docs/images/a.png' },
        ],
      }),
    ) as { keys: string[] }
    // as the list of changes undoes a row: its changes, the last first
    for (const key of [...done.keys].reverse()) {
      value(await write({ type: 'undraft', key }))
    }
    const draft = await service.draft()
    expect([draft.changes, draft.renamedImages]).toEqual([[], []])
    expect([await sourceOf(service, 'f1'), await sourceOf(service, 'f4')]).toEqual(before)
    expect(await service.images('draft')).toEqual([])
  })

  test('refused: no image there, one that wasn’t uploaded, another type’s ending, a path that’s taken', async () => {
    const { write } = await shown()
    value(await write(stage('f1', 'b.png', H('b'))))
    const refused = async (was: string, path: string) => {
      const r = await write(rename(was, path))
      return r.ok ? 'ok' : r.error.code
    }
    expect(await refused('docs/images/none.png', 'docs/images/x.png')).toBe('not_found')
    // notes.md's images/chart.png was never uploaded: nothing's stored to move
    expect(await refused('images/chart.png', 'images/graph.png')).toBe('not_found')
    expect(await refused('docs/images/a.png', 'docs/images/a.jpg')).toBe('invalid')
    expect(await refused('docs/images/a.png', 'docs/plan.md')).toBe('invalid')
    expect(await refused('docs/images/a.png', 'docs/images/b.png')).toBe('exists')
  })

  test('one uploaded into the draft just moves; a new picture at a renamed path stays renamed', async () => {
    const { service, write } = await shown()
    value(await write(stage('f1', 'new.png', H('c'))))
    value(await write(link('images/new.png')))
    value(await write(rename('docs/images/new.png', 'docs/images/newer.png')))
    expect(await service.images('draft')).toEqual([image('docs/images/newer.png', H('c'))])
    expect(await sourceOf(service, 'f1')).toContain('![](images/newer.png)')
    // the version's, renamed, then a new picture synced to its new path
    value(await write(rename('docs/images/a.png', 'docs/images/flow.png')))
    value(await write({ ...stage('f1', null, H('f')), path: 'docs/images/flow.png' }))
    expect(await service.imageList('draft')).toMatchObject({
      images: expect.arrayContaining([
        { ...image('docs/images/flow.png', H('f')), staged: true, was: 'docs/images/a.png' },
      ]),
    })
  })

  test('comes back with a restore point, renamed as it was', async () => {
    const { service, write } = await shown()
    value(await write(rename('docs/images/a.png', 'docs/images/flow.png')))
    const discarded = value(await write({ type: 'discard' })) as { point: number }
    expect(await service.images('draft')).toEqual([])
    value(await write({ type: 'restore', point: discarded.point }))
    expect(await service.imageList('draft')).toMatchObject({
      images: expect.arrayContaining([
        expect.objectContaining({ path: 'docs/images/flow.png', was: 'docs/images/a.png' }),
      ]),
    })
    expect(await sourceOf(service, 'f1')).toContain('![](images/flow.png)')
  })
})
