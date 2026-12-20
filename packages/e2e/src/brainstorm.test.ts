// A brainstorm through the cli (brainstorm mode, step 4), against the real server, in temporary git
// repositories: ideaf start --brainstorm puts the files and their images in the draft of an idea with no
// version; sync always sends edits into it; pull on another machine writes it, images too; and
// committing the draft turns it into an idea, version 1 with the image.
import { beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { api, repo, server } from './harness.ts'

beforeAll(() => server(), 60_000)

const fixture = async (name: string) =>
  new Uint8Array(await Bun.file(new URL(`../../core/src/fixtures/images/${name}`, import.meta.url)).arrayBuffer())
const PLAN = '# Plan\n\n![Flow](images/flow.png)\n\nThe quick brown fox.\n'

describe('a brainstorm through the cli', () => {
  test('starts from a folder with an image, syncs into its draft, pulls elsewhere, and becomes version 1', async () => {
    const r = await repo({ 'docs/plan.md': PLAN })
    await Bun.write(join(r.dir, 'docs/images/flow.png'), await fixture('3x2.png'))
    const started = await r.ideaf('start', 'docs', '--title', 'Field maps', '--brainstorm', '--json')
    expect(started.exit).toBe(0)
    const { idea, version, brainstorm, images, files } = started.json()
    expect([version, brainstorm, images]).toEqual([0, true, ['docs/images/flow.png']])
    expect(files).toEqual([{ file: 'f1', path: 'docs/plan.md' }])
    // no version: the files and the image are in its draft
    expect((await api().getIdea({ idea })).latest).toBe(0)
    expect((await api().getDraft({ idea })).files[0]!.content).toBe(PLAN)
    expect((await api().listImages({ idea, draft: true })).images).toContainEqual(
      expect.objectContaining({ path: 'docs/images/flow.png', staged: true }),
    )
    expect((await r.ideaf('sync')).out).toContain('Nothing to sync.')

    // an edit goes into the draft, with no version made
    await r.write('docs/plan.md', PLAN.replace('brown fox.', 'brown fox.\n\nTiles first.'))
    const synced = await r.ideaf('sync')
    expect(synced.exit).toBe(0)
    expect(synced.out).toContain("Sent 1 change to the draft, on top of everyone's.")
    expect(synced.out).toContain('Turn it into an idea in the web app, or with `ideaf draft commit`')
    expect((await api().getIdea({ idea })).latest).toBe(0)
    expect((await api().getDraft({ idea })).files[0]!.content).toContain('Tiles first.')
    // and overwriting the draft with a version is no option
    await r.write('docs/plan.md', PLAN)
    const overwrite = await r.ideaf('sync', '--overwrite-draft')
    expect(overwrite.exit).not.toBe(0)
    expect(overwrite.err).toContain('a brainstorm has only its draft')
    await r.write('docs/plan.md', PLAN.replace('brown fox.', 'brown fox.\n\nTiles first.'))

    // another machine: pull writes the brainstorm and its image
    const other = await repo({})
    const pulled = await other.ideaf('pull', '--idea', idea)
    expect(pulled.exit).toBe(0)
    expect(pulled.out).toContain('Pulled the brainstorm:')
    expect(await other.read('docs/plan.md')).toContain('Tiles first.')
    expect(new Uint8Array(await Bun.file(join(other.dir, 'docs/images/flow.png')).arrayBuffer())).toEqual(
      await fixture('3x2.png'),
    )
    // which writes there too, and the first machine merges it in
    await other.write('docs/plan.md', (await other.read('docs/plan.md')).replace('The quick', 'So the quick'))
    expect((await other.ideaf('sync')).exit).toBe(0)
    expect((await r.ideaf('pull')).exit).toBe(0)
    expect(await r.read('docs/plan.md')).toContain('So the quick brown fox.')

    // the commands say what it is
    expect((await r.ideaf('list')).out).toContain('brainstorm')
    expect((await r.ideaf('list', '--server', '--brainstorms')).out).toContain(idea)
    expect((await r.ideaf('list', '--server')).out).not.toContain(idea)
    expect((await r.ideaf('draft', 'show')).out).toContain(`${idea} is a brainstorm, with no version yet`)
    const blocks = await r.ideaf('show', '--blocks')
    expect(blocks.out).toContain(`${idea}, a brainstorm with no version yet: its draft`)
    expect(blocks.out).toContain('So the quick brown fox.')

    // turned into an idea: version 1, with the image
    const committed = await r.ideaf('draft', 'commit')
    expect(committed.exit).toBe(0)
    expect(committed.out).toContain('Turned the brainstorm into an idea: v1')
    expect((await api().getIdea({ idea })).latest).toBe(1)
    expect((await api().listImages({ idea })).images).toContainEqual(
      expect.objectContaining({ path: 'docs/images/flow.png', width: 3, height: 2 }),
    )
    expect((await r.ideaf('pull')).exit).toBe(0)
    expect(await r.read('docs/plan.md')).toBe(
      PLAN.replace('The quick brown fox.', 'So the quick brown fox.\n\nTiles first.'),
    )
    // and from here it's an idea like any other: a sync makes version 2
    await r.write('docs/plan.md', (await r.read('docs/plan.md')).replace('Tiles first.', 'Tiles, then roads.'))
    const v2 = await r.ideaf('sync')
    expect(v2.exit).toBe(0)
    expect(v2.out).toContain('as v2.')
  })

  test('starts from nothing with one empty page, written here', async () => {
    const r = await repo({})
    const started = await r.ideaf('start', '--title', 'Offline maps', '--brainstorm', '--json')
    expect(started.exit).toBe(0)
    expect(started.json().files).toEqual([{ file: 'f1', path: 'offline-maps.md' }])
    expect(await r.read('offline-maps.md')).toBe('')
    // what's typed here goes in
    await r.write('offline-maps.md', '# Offline maps\n\nStart with the tiles.\n')
    expect((await r.ideaf('sync')).exit).toBe(0)
    expect((await api().getDraft({ idea: started.json().idea })).files[0]!.content).toBe(
      '# Offline maps\n\nStart with the tiles.\n',
    )
  })
})
