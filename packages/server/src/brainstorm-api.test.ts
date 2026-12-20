// Brainstorms through the API (brainstorm mode, step 3): an idea with no version made by create_idea,
// opened and listed, its draft read by someone with view access, and who hears about it, with real
// idea actors and the directory's queue between them.
import { beforeAll, describe, expect, test } from 'bun:test'
import { createApiClient } from '@ideaf/api'
import { createApp } from './app.ts'
import { signIn, startTestActors, TEST_URL, testAuth } from './testing.ts'

let app: (request: Request) => Promise<Response>
beforeAll(async () => {
  app = createApp({ actors: await startTestActors(), auth: testAuth, validateOutput: true })
}, 60_000)

const run = crypto.randomUUID().slice(0, 6)
const handle = (name: string) => `${name}-${run}`
const as = (name: string) =>
  createApiClient({
    baseUrl: TEST_URL,
    token: async () => (await signIn(app, handle(name))).jwt,
    fetch: (r) => app(r),
    validateOutput: true,
  })

async function eventually<T>(fn: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  let value = await fn()
  for (let i = 0; i < 100 && !done(value); i++) {
    await new Promise((r) => setTimeout(r, 50))
    value = await fn()
  }
  return value
}

type Api = ReturnType<typeof as>
const inbox = async (api: Api) => (await api.listNotifications({})).items.flatMap((n) => (n.kind === 'idea' ? [n] : []))

describe('a brainstorm through the API', () => {
  test('starts with no version and one empty page, opens and reads at 0, and is listed only when asked for', async () => {
    const riley = as('riley')
    const made = await riley.createIdea({ title: 'Offline maps', brainstorm: true })
    expect(made.version).toBe(0)
    const { idea } = made
    expect(await riley.getIdea({ idea })).toMatchObject({ latest: 0, versions: [] })

    // the page and the structured view read the latest, which has nothing in it yet
    const page = await riley.openIdea({ idea })
    expect(page.files).toEqual({ version: 0, files: [] })
    expect(page.outline).toEqual({ version: 0, files: [], comments: [] })
    expect(await riley.showBlocks({ idea })).toEqual({ version: 0, files: [], comments: [] })
    // its text is in the draft
    expect((await riley.getDraft({ idea })).files.map((f) => f.path)).toEqual(['offline-maps.md'])

    // left out of lists and counts unless asked for
    const ids = async (filter: Parameters<Api['listIdeas']>[0]) =>
      (await riley.listIdeas(filter)).items.map((i) => i.id)
    expect(await ids({})).not.toContain(idea)
    expect(await ids({ brainstorms: 'only' })).toEqual([idea])
    expect(await ids({ brainstorms: 'with' })).toContain(idea)
    expect((await riley.listIdeas({ brainstorms: 'only' })).items[0]).toMatchObject({ latest: 0 })
    expect(await riley.countIdeas({ brainstorms: 'only' })).toEqual({ open: 1, closed: 0 })

    // version 1: an idea, listed with the rest
    expect((await riley.commitDraft({ idea })).version).toBe(1)
    expect(
      await eventually(
        () => ids({}),
        (found) => found.includes(idea),
      ),
    ).toContain(idea)
    expect(await ids({ brainstorms: 'only' })).toEqual([])
  })

  test('starts from the files given, and needs files unless it is a brainstorm', async () => {
    const riley = as('riley')
    const { idea } = await riley.createIdea({
      title: 'Two pages',
      brainstorm: true,
      files: [
        { path: 'a.md', content: '# A\n' },
        { path: 'b.md', content: '# B\n' },
      ],
    })
    expect((await riley.getDraft({ idea })).files.map((f) => f.path)).toEqual(['a.md', 'b.md'])
    await expect(riley.createIdea({ title: 'Nothing' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(
      riley.createIdea({ title: 'Too soon', brainstorm: true, status: 'requesting-review' }),
    ).rejects.toMatchObject({ code: 'invalid' })
  })

  test('a comment and a suggested edit follow their words through typing, into version 1 and on to version 2', async () => {
    const riley = as('riley')
    const sam = as('sam')
    await sam.me({})
    const { idea } = await riley.createIdea({
      title: 'Fox plan',
      brainstorm: true,
      files: [{ path: 'plan.md', content: '# Plan\n\nThe quick brown fox.\n' }],
    })
    await riley.setAccess({ idea, subject: { kind: 'user', id: handle('sam') }, access: { edit: true, share: false } })
    const fox = (await riley.getDraft({ idea })).files[0]!.units.find((u) => u.source.startsWith('The quick'))!.id

    // sam comments on some words and suggests a change to others, by their paragraph and quote
    const { comment } = await sam.addComment({
      idea,
      version: 0,
      anchor: { kind: 'words', block: fox, quote: 'brown' },
      body: 'Which brown?',
    })
    const hare = await sam.suggestEdit({
      idea,
      version: 0,
      anchor: { kind: 'words', block: fox, quote: 'fox' },
      new: 'hare',
      body: 'Faster.',
    })
    const slow = await sam.suggestEdit({
      idea,
      version: 0,
      anchor: { kind: 'words', block: fox, quote: 'quick' },
      new: 'slow',
      body: '',
    })
    expect(hare.old).toBe('fox')

    // riley types around them, and accepts one suggestion: it's in the draft at once
    await riley.changeDraft({
      idea,
      changes: [{ kind: 'edit', id: fox, source: 'So the quick brown fox.', was: 'The quick brown fox.' }],
    })
    expect(await riley.acceptSuggestions({ idea, suggestions: [slow.comment] })).toEqual({
      accepted: [slow.comment],
      skipped: [],
    })
    expect((await riley.getDraft({ idea })).files[0]!.content).toBe('# Plan\n\nSo the slow brown fox.\n')
    const placed = await riley.listComments({ idea })
    expect(placed.find((c) => c.id === comment)!.anchor).toMatchObject({ quote: 'brown' })

    // version 1: both still on their words, the open suggestion still open
    expect((await riley.commitDraft({ idea })).version).toBe(1)
    const v1 = await riley.listComments({ idea })
    expect(v1.filter((c) => !c.suggestion?.decision).map((c) => [c.id, c.state, c.anchor])).toEqual([
      [comment, 'exact', { kind: 'text', file: 'f1', start: 17, end: 22, quote: 'brown' }],
      [hare.comment, 'exact', { kind: 'text', file: 'f1', start: 23, end: 26, quote: 'fox' }],
    ])

    // and on to version 2, as in any idea
    await riley.acceptSuggestions({ idea, suggestions: [hare.comment] })
    expect((await riley.commitDraft({ idea })).version).toBe(2)
    expect((await riley.pull({ idea })).files[0]!.content).toBe('# Plan\n\nSo the slow brown hare.\n')
    expect((await riley.listComments({ idea })).find((c) => c.id === comment)).toMatchObject({
      state: 'exact',
      anchor: { quote: 'brown' },
    })
  })

  test('someone with view access reads its draft and images while it has no version, and not after', async () => {
    const riley = as('riley')
    const maya = as('maya')
    await maya.me({})
    const { idea } = await riley.createIdea({ title: 'Shared brainstorm', brainstorm: true })
    await riley.setAccess({
      idea,
      subject: { kind: 'user', id: handle('maya') },
      access: { edit: false, share: false },
    })

    expect((await maya.getDraft({ idea })).files.map((f) => f.path)).toEqual(['shared-brainstorm.md'])
    expect(await maya.listImages({ idea, draft: true })).toMatchObject({ version: 0, images: [] })
    // reading isn't writing
    await expect(
      maya.changeDraft({ idea, changes: [{ kind: 'insert', at: { end: 'f1' }, markdown: 'Mine.' }] }),
    ).rejects.toMatchObject({ code: 'forbidden' })

    // an idea's draft is for those who can edit it
    await riley.commitDraft({ idea })
    await expect(maya.getDraft({ idea })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(maya.listImages({ idea, draft: true })).rejects.toMatchObject({ code: 'forbidden' })
    expect(await maya.listImages({ idea })).toMatchObject({ version: 1 })
  })

  test("typing in it makes you one of those taking part; its team's watchers hear only from version 1", async () => {
    const riley = as('riley')
    const sam = as('sam')
    const maya = as('maya')
    await sam.me({})
    await maya.me({})
    const team = await riley.createTeam({ handle: handle('maps'), name: 'Maps' })
    await riley.updateTeam({ team: team.handle, defaults: { members: 'edit', public: false, groups: [] } })
    await riley.addTeamMember({ team: team.handle, user: handle('sam') })
    await riley.addTeamMember({ team: team.handle, user: handle('maya') })
    await maya.setTeamWatch({ team: team.handle, level: 'all' })
    const { idea } = await riley.createIdea({ title: 'Team brainstorm', team: team.handle, brainstorm: true })

    // sam types: subscribed, though nobody hears of it
    await sam.changeDraft({ idea, changes: [{ kind: 'insert', at: { end: 'f1' }, markdown: 'Tiles first.' }] })
    expect(
      await eventually(
        () => sam.getSubscription({ idea }),
        (s) => s.subscribed,
      ),
    ).toEqual({ subscribed: true, reason: 'participating' })
    // maya watches the team at all, and isn't subscribed to a brainstorm
    expect(await maya.getSubscription({ idea })).toEqual({ subscribed: false, reason: null })

    // riley comments: sam hears of it, maya doesn't
    await riley.addComment({ idea, version: 0, anchor: { kind: 'idea' }, body: 'Who has the tile server?' })
    const sams = await eventually(
      () => inbox(sam),
      (items) => items.some((n) => n.idea.id === idea),
    )
    expect(sams.find((n) => n.idea.id === idea)).toMatchObject({ reason: 'participating', latest: { kind: 'comment' } })
    expect((await inbox(maya)).some((n) => n.idea.id === idea)).toBe(false)

    // version 1: maya hears of that, and only of that
    await riley.commitDraft({ idea })
    const mayas = await eventually(
      () => inbox(maya),
      (items) => items.some((n) => n.idea.id === idea),
    )
    expect(mayas.find((n) => n.idea.id === idea)).toMatchObject({
      reason: 'watching',
      newCount: 1,
      latest: { kind: 'version', detail: { version: 1, how: 'created' } },
    })
    // once the directory's row has version 1, which comes by its own queue
    expect(
      await eventually(
        () => maya.getSubscription({ idea }),
        (s) => s.subscribed,
      ),
    ).toEqual({ subscribed: true, reason: 'watching' })
  })
})
