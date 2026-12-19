// A brainstorm in the idea's actor (docs: Brainstorm mode, step 1): an idea with no version yet, its
// files made in its draft. Every draft path works on it as on any idea's draft, committing makes
// version 1, and from then on it's an idea like any other. IdeaService without Rivet, as
// service.test.ts runs it.
import { describe, expect, test } from 'bun:test'
import { inProcessCore } from '../core-pool/runner.ts'
import { MemoryFileStore } from '../files/memory.ts'
import { DEFAULT_LIMITS } from '../limits.ts'
import { bunSql } from '../sql/sql-bun.ts'
import { migrate } from './schema.ts'
import { type Caller, IdeaService, type WriteResult } from './service.ts'

const OWNER: Caller = { user: 'riley', bot: null, purpose: 'me' }
const MAYA: Caller = { user: 'maya', bot: null, purpose: 'me' }
const PLAN = '# Plan\n\nThe quick brown fox.\n'
const NOTES = 'Notes.\n'
const H = (c: string) => c.repeat(64)

async function service() {
  const sql = bunSql()
  await migrate(sql)
  let clock = 1_000
  const service = new IdeaService('idea-1', {
    sql,
    files: new MemoryFileStore(),
    core: inProcessCore(),
    limits: DEFAULT_LIMITS,
    now: () => (clock += 1_000),
  })
  let n = 0
  const write = async (write: unknown, caller: Caller = OWNER) =>
    (await service.write({ key: `k${++n}`, caller, write })).result
  return { service, write, wait: (minutes: number) => (clock += minutes * 60_000) }
}

/** A brainstorm started from two files. */
async function brainstorm() {
  const made = await service()
  value(
    await made.write({
      type: 'create',
      title: 'Plan',
      brainstorm: true,
      files: [
        { path: 'plan.md', content: PLAN },
        { path: 'notes.md', content: NOTES },
      ],
    }),
  )
  return made
}

const value = (r: WriteResult) => {
  if (!r.ok) {
    throw new Error(`expected ok: ${JSON.stringify(r.error)}`)
  }
  return r.value
}

/** The ID of the block whose text starts with `text`, in the draft. */
async function blockOf(s: IdeaService, text: string): Promise<string> {
  const draft = await s.draft()
  for (const file of draft.files) {
    const unit = file.units.find((u) => u.source.startsWith(text))
    if (unit) {
      return unit.id
    }
  }
  throw new Error(`no block starting "${text}"`)
}

describe('starting a brainstorm', () => {
  test('makes no version: its files are in the draft, each made there with its text', async () => {
    const made = await service()
    const created = await made.write({
      type: 'create',
      title: 'Plan',
      brainstorm: true,
      files: [
        { path: 'plan.md', content: PLAN },
        { path: 'notes.md', content: NOTES },
      ],
    })
    expect(value(created)).toEqual({ kind: 'created', version: 0 })
    const { service: s } = made
    expect(await s.summary()).toMatchObject({ latest: 0, status: 'draft', versions: [], uncommitted: true })
    const draft = await s.draft()
    expect(draft.version).toBe(0)
    expect(draft.files.map((f) => [f.file, f.path, f.content, f.made])).toEqual([
      ['f1', 'plan.md', PLAN, 'c-f1'],
      ['f2', 'notes.md', NOTES, 'c-f2'],
    ])
    expect(draft.changes.map((c) => [c.change.kind, c.by])).toEqual([
      ['create-file', OWNER],
      ['create-file', OWNER],
      ['insert', OWNER],
      ['insert', OWNER],
    ])
  })

  test('with no files, starts with one empty page named from its title', async () => {
    const { service: s, write } = await service()
    value(await write({ type: 'create', title: 'Offline maps', brainstorm: true, files: [] }))
    const draft = await s.draft()
    expect(draft.files.map((f) => [f.file, f.path, f.content])).toEqual([['f1', 'offline-maps.md', '']])
    // nothing typed yet
    expect(await s.uncommitted()).toBe(false)
  })

  test('reads as empty at its version, 0, rather than failing', async () => {
    const { service: s } = await brainstorm()
    expect(await s.files()).toEqual([])
    expect(await s.pull()).toEqual({ version: 0, files: [] })
    expect(await s.outline()).toEqual([])
    expect(await s.file(undefined, 'f1')).toBeNull()
    expect(await s.findFile('plan.md')).toBeNull()
    expect(await s.imageList(undefined)).toEqual({ version: 0, images: [] })
    expect(await s.imageList('draft')).toEqual({ version: 0, images: [] })
    expect((await s.reviews()).latest).toBe(0)
  })

  test('is refused out for review, and an idea that isn’t a brainstorm still needs a file', async () => {
    const { write } = await service()
    expect(
      await write({ type: 'create', title: 'Plan', brainstorm: true, status: 'requesting-review', files: [] }),
    ).toMatchObject({ ok: false, error: { code: 'invalid', message: expect.stringContaining('turn it into an idea') } })
    expect(await write({ type: 'create', title: 'Plan', files: [] })).toMatchObject({
      ok: false,
      error: { code: 'invalid', message: 'an idea needs at least one file' },
    })
  })

  test('is refused with a path an idea can’t have, and leaves nothing behind', async () => {
    const { service: s, write } = await service()
    expect(
      await write({ type: 'create', title: 'Plan', brainstorm: true, files: [{ path: 'plan.txt', content: '' }] }),
    ).toMatchObject({ ok: false, error: { code: 'invalid', message: expect.stringContaining('plan.txt') } })
    expect(await s.summary()).toBeNull()
  })
})

describe('a brainstorm’s draft', () => {
  test('takes changes, undoes them, and makes, renames and deletes files', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    const edited = value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'The quick red fox.', was: 'The quick brown fox.' }],
      }),
    ) as { keys: string[] }
    expect((await s.draft()).files[0]!.content).toBe('# Plan\n\nThe quick red fox.\n')

    // a new file takes the next ID after the brainstorm's own
    const costs = value(
      await write({ type: 'draft', changes: [{ kind: 'create-file', path: 'costs.md', markdown: 'A pound.' }] }),
    ) as { keys: string[] }
    const made = (await s.draft()).files.find((f) => f.path === 'costs.md')!
    expect(made.content).toBe('A pound.\n')
    expect(Number(made.file.slice(1))).toBeGreaterThan(2)

    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'rename-file', file: 'f2', path: 'research/notes.md', was: 'notes.md' }],
      }),
    )
    value(await write({ type: 'draft', changes: [{ kind: 'delete-file', file: made.file }] }))
    expect((await s.draft()).files.map((f) => f.path)).toEqual(['plan.md', 'research/notes.md'])

    expect(costs.keys).toHaveLength(1)
    // all of its text is new, so an edit to it is the insert of the page's text, as in a file any
    // draft makes: undone, the page is empty again
    expect((await s.draft()).changes.find((c) => c.key === edited.keys[0])!.change.kind).toBe('insert')
    value(await write({ type: 'undraft', key: edited.keys[0] }))
    expect((await s.draft()).files[0]!.content).toBe('')
  })

  test('keeps at least one page', async () => {
    const { service: s, write } = await service()
    value(await write({ type: 'create', title: 'Offline maps', brainstorm: true, files: [] }))
    expect(await write({ type: 'draft', changes: [{ kind: 'delete-file', file: 'f1' }] })).toMatchObject({
      ok: false,
    })
    expect((await s.draft()).files.map((f) => f.path)).toEqual(['offline-maps.md'])
  })

  test('is typed in, from an empty page', async () => {
    const { service: s, write } = await service()
    value(await write({ type: 'create', title: 'Offline maps', brainstorm: true, files: [] }))
    const { pageDocument, Transform } = await import('@ideaf/ui/editor/model')
    const { schema } = await pageDocument('', [])
    const opened = (await s.openDraftFile('f1'))!
    expect(opened.version).toBe(0)
    const doc = schema.nodeFromJSON(opened.doc)
    const tr = new Transform(doc).insert(1, schema.text('Maps that work offline.'))
    const sent = await s.typing({
      file: 'f1',
      version: opened.version,
      steps: tr.steps.map((step) => step.toJSON()),
      client: 'c1',
      caller: MAYA,
    })
    expect(sent.result).toMatchObject({ kind: 'taken' })
    const draft = await s.draft()
    expect(draft.files[0]!.content).toBe('Maps that work offline.\n')
    expect(draft.changes.map((c) => [c.change.kind, c.by.user])).toEqual([
      ['create-file', 'riley'],
      ['insert', 'maya'],
    ])
    expect(await s.uncommitted()).toBe(true)
  })

  test('stages images beside a page', async () => {
    const { service: s, write } = await brainstorm()
    const staged = value(
      await write({
        type: 'stageImage',
        page: 'f1',
        name: 'chart.png',
        hash: H('a'),
        bytes: 100,
        mime: 'image/png',
        width: 3,
        height: 2,
      }),
    )
    expect(staged).toEqual({ kind: 'image', path: 'images/chart.png', reused: false })
    expect((await s.imageList('draft')).images).toMatchObject([{ path: 'images/chart.png', staged: true }])
  })

  test('keeps restore points, and is brought back from one', async () => {
    const { service: s, write, wait } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'The quick red fox.', was: 'The quick brown fox.' }],
      }),
    )
    wait(10)
    const quiet = await s.quietPoint()
    expect(quiet.point).not.toBeNull()
    const [point] = await s.restorePoints()
    expect(point).toMatchObject({ version: 0, why: 'quiet' })

    const fox2 = await blockOf(s, 'The quick red')
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox2, source: 'The slow red fox.', was: 'The quick red fox.' }],
      }),
    )
    value(await write({ type: 'restore', point: point!.point }))
    expect((await s.draft()).files[0]!.content).toBe('# Plan\n\nThe quick red fox.\n')
  })

  test('can’t be discarded: it’s all the brainstorm has', async () => {
    const { service: s, write } = await brainstorm()
    expect(await write({ type: 'discard' })).toMatchObject({ ok: false, error: { code: 'invalid' } })
    expect((await s.draft()).files).toHaveLength(2)
  })
})

describe('what needs a version', () => {
  test('is refused in a brainstorm: status, reviews, pending comments, edits and uploads', async () => {
    const { write } = await brainstorm()
    const refused = { ok: false, error: { code: 'invalid', message: expect.stringContaining('turn it into an idea') } }
    expect(await write({ type: 'status', status: 'requesting-review' })).toMatchObject(refused)
    expect(await write({ type: 'review', version: 1, verdict: 'approve' }, MAYA)).toMatchObject(refused)
    expect(
      await write({ type: 'comment', version: 0, anchor: { kind: 'idea' }, body: 'Looks good.', pending: true }, MAYA),
    ).toMatchObject(refused)
    expect(
      await write({
        type: 'edit',
        batch: { base: 1, steps: [{ command: 'insert', at: { end: 'f1' }, markdown: 'More.' }] },
      }),
    ).toMatchObject(refused)
    expect(await write({ type: 'upload', files: [{ path: 'plan.md', content: PLAN }] })).toMatchObject(refused)
  })

  test('closing and reopening work', async () => {
    const { service: s, write } = await brainstorm()
    value(await write({ type: 'close', reason: 'rejected' }))
    expect((await s.summary())!.status).toBe('closed-rejected')
    value(await write({ type: 'reopen' }))
    expect((await s.summary())!.status).toBe('draft')
  })
})

describe('turning a brainstorm into an idea', () => {
  test('commits its draft as version 1, made as "created", with its images', async () => {
    const { service: s, write } = await brainstorm()
    value(
      await write({
        type: 'stageImage',
        page: 'f1',
        name: 'chart.png',
        hash: H('a'),
        bytes: 100,
        mime: 'image/png',
        width: 3,
        height: 2,
      }),
    )
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'insert', at: { end: 'f1' }, markdown: '![](images/chart.png)' }],
      }),
    )
    const committed = await s.write({ key: 'commit', caller: MAYA, write: { type: 'commit' } })
    expect(committed.result).toMatchObject({ ok: true, value: { kind: 'version', version: 1 } })
    expect(committed.events).toContainEqual({
      name: 'version',
      payload: { version: 1, how: 'created', by: MAYA, committed: true, overwrote: 0 },
    })
    const summary = (await s.summary())!
    expect(summary.latest).toBe(1)
    expect(summary.versions).toMatchObject([{ number: 1, parent: null, how: 'created' }])
    expect((await s.files(1)).map((f) => [f.file, f.path])).toEqual([
      ['f1', 'plan.md'],
      ['f2', 'notes.md'],
    ])
    expect((await s.file(1, 'f1'))!.content).toBe(`${PLAN}\n![](images/chart.png)\n`)
    expect((await s.imageList(1)).images).toMatchObject([{ path: 'images/chart.png', hash: H('a') }])
    const draft = await s.draft()
    expect(draft.version).toBe(1)
    expect(draft.changes).toEqual([])
  })

  test('an empty page with nothing typed is still the draft’s: committing it makes version 1', async () => {
    const { service: s, write } = await service()
    value(await write({ type: 'create', title: 'Offline maps', brainstorm: true, files: [] }))
    expect(value(await write({ type: 'commit' }))).toMatchObject({ version: 1 })
    expect((await s.files(1)).map((f) => f.path)).toEqual(['offline-maps.md'])
  })

  test('then it’s an idea like any other: the draft, edits, comments and reviews work', async () => {
    const { service: s, write } = await brainstorm()
    value(await write({ type: 'commit' }))
    const fox = await blockOf(s, 'The quick')
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'The quick red fox.', was: 'The quick brown fox.' }],
      }),
    )
    expect(value(await write({ type: 'commit' }))).toMatchObject({ version: 2 })
    expect((await s.summary())!.versions).toMatchObject([
      { number: 1, parent: null, how: 'created' },
      { number: 2, parent: 1, how: 'commands' },
    ])
    expect(
      value(
        await write({
          type: 'edit',
          batch: { base: 2, steps: [{ command: 'insert', at: { end: 'f2' }, markdown: 'More.' }] },
        }),
      ),
    ).toMatchObject({ version: 3 })
    expect(
      value(await write({ type: 'comment', version: 3, anchor: { kind: 'idea' }, body: 'Looks good.' }, MAYA)),
    ).toMatchObject({ kind: 'comment' })
    value(await write({ type: 'status', status: 'requesting-review' }))
    expect(value(await write({ type: 'review', version: 3, verdict: 'approve' }, MAYA))).toMatchObject({
      kind: 'review',
    })
  })
})

describe('comments in a brainstorm', () => {
  const say = (anchor: unknown, body = 'Is this right?') => ({ type: 'comment', version: 0, anchor, body })

  test('are made on its words, by their paragraph and quote, and read where the draft has them', async () => {
    const { service: s } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    const made = await s.write({ key: 'c', caller: MAYA, write: say({ kind: 'words', block: fox, quote: 'brown' }) })
    expect(made.result).toEqual({ ok: true, value: { kind: 'comment', comment: 'c1' } })
    const shown = { kind: 'text', file: 'f1', start: 15, end: 20, quote: 'brown' } as const
    expect(made.events).toMatchObject([
      { name: 'comment', payload: { thread: { id: 'c1', version: 0, state: 'exact', anchor: shown } } },
    ])
    expect(await s.comments()).toMatchObject([{ id: 'c1', version: 0, state: 'exact', anchor: shown }])
    expect((await s.draft()).comments).toEqual([{ id: 'c1', state: 'exact', anchor: shown }])
  })

  test('on the brainstorm as a whole, a page, a section or a paragraph', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    const heading = await blockOf(s, '# Plan')
    value(await write(say({ kind: 'idea' }), MAYA))
    value(await write(say({ kind: 'file', file: 'f2' }), MAYA))
    value(await write(say({ kind: 'section', section: heading }), MAYA))
    value(await write(say({ kind: 'block', block: fox }), MAYA))
    expect((await s.comments()).map((c) => [c.state, c.anchor!.kind])).toEqual([
      ['exact', 'idea'],
      ['exact', 'file'],
      ['exact', 'section'],
      ['exact', 'block'],
    ])
  })

  test('words that have changed since are refused, and so is a range of the page’s text', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    expect(await write(say({ kind: 'words', block: fox, quote: 'purple' }), MAYA)).toEqual({
      ok: false,
      error: { code: 'invalid', message: 'That text has changed. Select it again.' },
    })
    expect(await write(say({ kind: 'text', file: 'f1', start: 15, end: 20 }), MAYA)).toMatchObject({
      ok: false,
      error: { code: 'invalid' },
    })
    expect(await write({ ...say({ kind: 'idea' }), version: 1 }, MAYA)).toMatchObject({
      ok: false,
      error: { code: 'stale_version' },
    })
  })

  test('stay on their words as people type around them, and are outdated when they’re rewritten', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    value(await write(say({ kind: 'words', block: fox, quote: 'brown' }), MAYA))
    const typed = value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'Then the quick brown fox ran off.', was: 'The quick brown fox.' }],
      }),
    ) as { keys: string[] }
    expect((await s.comments())[0]).toMatchObject({ state: 'exact', anchor: { quote: 'brown', start: 20 } })

    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'A slow red dog.', was: 'Then the quick brown fox ran off.' }],
      }),
    )
    expect((await s.comments())[0]).toMatchObject({ state: 'outdated', anchor: null })
    expect(typed.keys).toHaveLength(1)
  })

  test('a suggested edit reads what it replaces from the draft, and accepting it changes the draft at once', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    const suggested = await s.write({
      key: 'sg',
      caller: MAYA,
      write: {
        type: 'suggest',
        version: 0,
        anchor: { kind: 'words', block: fox, quote: 'brown' },
        new: 'red',
        body: '',
      },
    })
    expect(suggested.result).toEqual({ ok: true, value: { kind: 'suggestion', comment: 'c1', old: 'brown' } })

    const accepted = await s.write({ key: 'ac', caller: OWNER, write: { type: 'accept', suggestions: ['c1'] } })
    expect(accepted.result).toEqual({ ok: true, value: { kind: 'drafted', accepted: ['c1'], skipped: [] } })
    expect(accepted.events).toContainEqual({
      name: 'decided',
      payload: {
        comment: 'c1',
        decision: { kind: 'accepted', by: OWNER, at: expect.any(Number), version: null },
        by: OWNER,
      },
    })
    expect((await s.draft()).files[0]!.content).toBe('# Plan\n\nThe quick red fox.\n')
    const [thread] = await s.comments()
    expect(thread).toMatchObject({ resolved: true, suggestion: { decision: { kind: 'accepted', version: null } } })
    // accepted already
    expect(value(await write({ type: 'accept', suggestions: ['c1'] }))).toEqual({
      kind: 'drafted',
      accepted: [],
      skipped: [{ id: 'c1', message: 'it was accepted in the brainstorm' }],
    })
  })

  test('a suggested edit can be rejected', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    value(
      await write(
        { type: 'suggest', version: 0, anchor: { kind: 'words', block: fox, quote: 'brown' }, new: 'red', body: '' },
        MAYA,
      ),
    )
    value(await write({ type: 'reject', suggestion: 'c1' }))
    expect((await s.draft()).files[0]!.content).toBe(PLAN)
    expect((await s.comments())[0]).toMatchObject({ suggestion: { decision: { kind: 'rejected' } } })
  })

  test('follow their text through other people’s typing, into version 1, and on to version 2', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    value(await write(say({ kind: 'words', block: fox, quote: 'brown' }), MAYA))
    value(
      await write(
        {
          type: 'suggest',
          version: 0,
          anchor: { kind: 'words', block: fox, quote: 'fox' },
          new: 'hare',
          body: 'Faster.',
        },
        MAYA,
      ),
    )
    // someone else types around them
    value(
      await write({
        type: 'draft',
        changes: [{ kind: 'edit', id: fox, source: 'So the quick brown fox.', was: 'The quick brown fox.' }],
      }),
    )
    value(await write({ type: 'commit' }))
    const v1 = await s.comments(1)
    expect(v1.map((c) => [c.id, c.version, c.state, c.anchor])).toEqual([
      ['c1', 0, 'exact', { kind: 'text', file: 'f1', start: 18, end: 23, quote: 'brown' }],
      ['c2', 0, 'exact', { kind: 'text', file: 'f1', start: 24, end: 27, quote: 'fox' }],
    ])
    // an open suggested edit stays open, and is accepted as in any idea
    expect(v1[1]!.suggestion).toMatchObject({ old: 'fox', new: 'hare', decision: null })
    expect(value(await write({ type: 'accept', suggestions: ['c2'] }))).toMatchObject({ accepted: ['c2'] })
    expect(value(await write({ type: 'commit' }))).toMatchObject({ version: 2 })
    expect((await s.file(2, 'f1'))!.content).toBe('# Plan\n\nSo the quick brown hare.\n')
    expect((await s.comments(2)).map((c) => [c.id, c.state, c.anchor?.kind ?? null])).toEqual([
      ['c1', 'exact', 'text'],
      ['c2', expect.any(String), expect.anything()],
    ])
    expect((await s.comments(2))[1]!.suggestion).toMatchObject({ decision: { kind: 'accepted', version: 2 } })
  })

  test('turning it into an idea can drop them: they’re resolved, not deleted', async () => {
    const { service: s, write } = await brainstorm()
    value(await write(say({ kind: 'idea' }), MAYA))
    value(await write(say({ kind: 'file', file: 'f1' }), MAYA))
    value(await write({ type: 'resolve', comment: 'c2', resolved: true }))
    const committed = await s.write({ key: 'commit', caller: OWNER, write: { type: 'commit', dropComments: true } })
    expect(committed.result).toMatchObject({ ok: true, value: { version: 1 } })
    expect(committed.events).toContainEqual({ name: 'resolved', payload: { comment: 'c1', resolved: true, by: OWNER } })
    expect((await s.comments(1)).map((c) => [c.id, c.resolved])).toEqual([
      ['c1', true],
      ['c2', true],
    ])
    // and only a brainstorm's
    expect(await write({ type: 'commit', dropComments: true })).toMatchObject({
      ok: false,
      error: { code: 'invalid', message: expect.stringContaining('only as a brainstorm') },
    })
  })
})

describe('a brainstorm’s paragraphs keep their IDs, so comments stay on them', () => {
  const say = (anchor: unknown) => ({ type: 'comment', version: 0, anchor, body: 'Hm.' })

  test('when a paragraph is added on an earlier page through the API', async () => {
    const { service: s, write } = await brainstorm()
    const notes = await blockOf(s, 'Notes.')
    const fox = await blockOf(s, 'The quick')
    value(await write(say({ kind: 'block', block: notes }), MAYA))
    value(
      await write({ type: 'draft', changes: [{ kind: 'insert', at: { after: fox }, markdown: 'A new paragraph.' }] }),
    )
    expect(await blockOf(s, 'Notes.')).toBe(notes)
    expect((await s.comments())[0]).toMatchObject({
      state: 'exact',
      anchor: { kind: 'block', file: 'f2', block: notes },
    })
  })

  test('when a paragraph before it is deleted: a comment on that one is outdated, not moved', async () => {
    const { service: s, write } = await brainstorm()
    const notes = await blockOf(s, 'Notes.')
    const fox = await blockOf(s, 'The quick')
    value(await write(say({ kind: 'block', block: fox }), MAYA))
    value(await write(say({ kind: 'block', block: notes }), MAYA))
    value(await write({ type: 'draft', changes: [{ kind: 'delete', id: fox, was: 'The quick brown fox.' }] }))
    expect(
      (await s.comments()).map((c) => [c.id, c.state, c.anchor && 'block' in c.anchor ? c.anchor.block : null]),
    ).toEqual([
      ['c1', 'outdated', null],
      ['c2', 'exact', notes],
    ])
  })

  test('when a paragraph is typed before it in the editor', async () => {
    const { service: s, write } = await brainstorm()
    const fox = await blockOf(s, 'The quick')
    value(await write(say({ kind: 'words', block: fox, quote: 'brown' }), MAYA))
    const { pageDocument, Transform } = await import('@ideaf/ui/editor/model')
    const { schema } = await pageDocument(PLAN, [])
    const opened = (await s.openDraftFile('f1'))!
    const doc = schema.nodeFromJSON(opened.doc)
    // a new paragraph after the heading, before the fox
    const tr = new Transform(doc).insert(
      doc.child(0).nodeSize,
      schema.nodes.paragraph!.create(null, schema.text('First.')),
    )
    const sent = await s.typing({
      file: 'f1',
      version: opened.version,
      steps: tr.steps.map((step) => step.toJSON()),
      client: 'c1',
      caller: OWNER,
    })
    expect(sent.result).toMatchObject({ kind: 'taken' })
    expect((await s.draft()).files[0]!.content).toBe('# Plan\n\nFirst.\n\nThe quick brown fox.\n')
    expect(await blockOf(s, 'The quick')).toBe(fox)
    expect((await s.comments())[0]).toMatchObject({ state: 'exact', anchor: { quote: 'brown', start: 22 } })
  })

  test('a comment outdated when it becomes an idea lists as outdated in version 1, with nowhere it was', async () => {
    const { service: s, write } = await brainstorm()
    const notes = await blockOf(s, 'Notes.')
    value(await write(say({ kind: 'block', block: notes }), MAYA))
    value(await write(say({ kind: 'words', block: notes, quote: 'Notes' }), MAYA))
    value(await write({ type: 'draft', changes: [{ kind: 'delete', id: notes, was: 'Notes.' }] }))
    value(await write({ type: 'commit' }))
    expect((await s.comments(1)).map((c) => [c.id, c.state, c.anchor, c.lastVersion, c.lastAnchor])).toEqual([
      ['c1', 'outdated', null, null, null],
      ['c2', 'outdated', null, null, null],
    ])
    expect(await s.comments()).toHaveLength(2)
  })

  test('new text can’t be given IDs by a client', async () => {
    const { write } = await brainstorm()
    expect(
      await write({ type: 'draft', changes: [{ kind: 'insert', at: { end: 'f1' }, markdown: 'More.', ids: ['b90'] }] }),
    ).toMatchObject({ ok: false, error: { code: 'invalid' } })
  })
})
