// An idea's images through the cli (docs: Image uploads, step 4), against the real server, in temporary
// git repositories: start and sync upload the images the Markdown refers to, as they are on disk;
// one that can't go is named with why; into the draft, they're staged at their own paths; pull writes
// them beside the Markdown, keeping one edited here.
import { beforeAll, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { api, repo, server } from './harness.ts'

beforeAll(() => server(), 60_000)

const fixture = async (name: string) =>
  new Uint8Array(await Bun.file(new URL(`../../core/src/fixtures/images/${name}`, import.meta.url)).arrayBuffer())
const PLAN = '# Plan\n\n![Flow](images/flow.png)\n\nAnd ![a missing one](images/missing.png).\n'

const stored = (images: Array<{ path: string; hash?: string; reason?: string }>) =>
  Object.fromEntries(images.map((i) => [i.path, i.hash ? 'stored' : i.reason]))

describe('images through the cli', () => {
  test('start uploads them as they are; sync sends a changed one; pull writes them on another machine', async () => {
    const r = await repo({ 'docs/plan.md': PLAN })
    await Bun.write(join(r.dir, 'docs/images/flow.png'), await fixture('3x2.png'))
    const started = await r.ideaf('start', 'docs', '--title', 'Pictures', '--json')
    expect(started.exit).toBe(0)
    const { idea, version, images } = started.json()
    // the idea first, then its images as the next version
    expect([version, images]).toEqual([2, ['docs/images/flow.png']])
    expect(stored((await api().listImages({ idea })).images)).toEqual({
      'docs/images/flow.png': 'stored',
      'docs/images/missing.png': 'not found',
    })
    // one the Markdown names that isn't in the repository is marked so: it's no file of the idea's
    expect((await api().listImages({ idea })).images.find((i) => i.path === 'docs/images/missing.png')).toEqual({
      path: 'docs/images/missing.png',
      reason: 'not found',
      notFound: true,
    })
    // nothing changed: nothing to send
    expect((await r.ideaf('sync')).out).toContain('Nothing to sync.')

    // a new picture under the same name
    await Bun.write(join(r.dir, 'docs/images/flow.png'), await fixture('4x4.png'))
    const synced = await r.ideaf('sync')
    expect(synced.exit).toBe(0)
    expect(synced.out).toContain('Synced 0 files and 1 image as v3.')
    const v3 = (await api().listImages({ idea })).images.find((i) => i.path === 'docs/images/flow.png')!
    expect(v3).toMatchObject({ width: 4, height: 4 })

    // another machine: pull writes the Markdown and the images it shows, byte for byte
    const other = await repo({})
    expect((await other.ideaf('pull', '--idea', idea)).exit).toBe(0)
    expect(new Uint8Array(await Bun.file(join(other.dir, 'docs/images/flow.png')).arrayBuffer())).toEqual(
      await fixture('4x4.png'),
    )
  })

  test('one that isn’t an image we take is named with why, and the rest still go', async () => {
    const r = await repo({ 'plan.md': '# Plan\n\n![a](a.png) ![b](b.png)\n' })
    await Bun.write(join(r.dir, 'a.png'), await fixture('3x2.png'))
    await Bun.write(join(r.dir, 'b.png'), await fixture('5x4.jpg'))
    const started = await r.ideaf('start', '--title', 'Mixed', '--json')
    expect(started.json().images).toEqual(['a.png'])
    const { idea } = started.json()
    expect(stored((await api().listImages({ idea })).images)).toEqual({
      'a.png': 'stored',
      'b.png': 'is a JPEG image, but its name ends as a PNG one',
    })
  })

  test('into the draft: a new image staged at its own path, with the text that shows it', async () => {
    const r = await repo({ 'a.md': '# A\n', 'b.md': '# B\n' })
    const { idea } = (await r.ideaf('start', '--title', 'Draft images', '--json')).json()
    // someone's editing the draft
    const b = (await api().showBlocks({ idea })).files.find((f) => f.path === 'b.md')!.entries[0]!
    await api().changeDraft({ idea, changes: [{ kind: 'edit', id: b.id, source: '# B, edited', was: b.source }] })
    expect((await r.ideaf('pull')).exit).toBe(0)

    await Bun.write(join(r.dir, 'pics/chart.png'), await fixture('3x2.png'))
    await r.write('a.md', '# A\n\n![Chart](pics/chart.png)\n')
    const synced = await r.ideaf('sync')
    expect(synced.exit).toBe(0)
    // no version made: the image waits in the draft, where the text shows it
    expect((await api().getIdea({ idea })).latest).toBe(1)
    const draft = await api().listImages({ idea, draft: true })
    expect(draft.images).toContainEqual(expect.objectContaining({ path: 'pics/chart.png', staged: true }))
    await api().commitDraft({ idea })
    expect(stored((await api().listImages({ idea })).images)).toEqual({ 'pics/chart.png': 'stored' })
  })

  test('pull writes an image unchanged here, and keeps one edited here since it was pulled', async () => {
    const r = await repo({ 'plan.md': '# Plan\n\n![a](a.png)\n' })
    await Bun.write(join(r.dir, 'a.png'), await fixture('3x2.png'))
    const { idea } = (await r.ideaf('start', '--title', 'Kept', '--json')).json()
    // the image changes elsewhere
    const elsewhere = await repo({})
    expect((await elsewhere.ideaf('pull', '--idea', idea)).exit).toBe(0)
    await Bun.write(join(elsewhere.dir, 'a.png'), await fixture('4x4.png'))
    expect((await elsewhere.ideaf('sync')).exit).toBe(0)
    // unchanged here since it was synced: replaced by the server's
    expect((await r.ideaf('pull')).out).toContain('written   a.png')
    expect(new Uint8Array(await Bun.file(join(r.dir, 'a.png')).arrayBuffer())).toEqual(await fixture('4x4.png'))

    // changed elsewhere again, and edited here meanwhile: kept
    await Bun.write(join(elsewhere.dir, 'a.png'), await fixture('3x2.png'))
    expect((await elsewhere.ideaf('sync')).exit).toBe(0)
    const mine = new Uint8Array([...(await fixture('4x4.png')), 0])
    await Bun.write(join(r.dir, 'a.png'), mine)
    expect((await r.ideaf('pull')).out).toContain('kept      a.png')
    expect(new Uint8Array(await Bun.file(join(r.dir, 'a.png')).arrayBuffer())).toEqual(mine)
  })

  test('an image renamed on the site is moved here by pull, from the draft or a version', async () => {
    const r = await repo({ 'plan.md': '# Plan\n\n![a](pics/a.png)\n' })
    await Bun.write(join(r.dir, 'pics/a.png'), await fixture('3x2.png'))
    const { idea } = (await r.ideaf('start', '--title', 'Renamed', '--json')).json()
    // another machine has it as it was
    const other = await repo({})
    expect((await other.ideaf('pull', '--idea', idea)).exit).toBe(0)

    // renamed in the draft: its link is fixed with it
    await api().changeDraft({ idea, changes: [{ kind: 'rename-image', path: 'pics/flow.png', was: 'pics/a.png' }] })
    const pulled = await r.ideaf('pull')
    expect(pulled.exit).toBe(0)
    expect(pulled.out).toContain('pics/a.png → pics/flow.png')
    expect(await Bun.file(join(r.dir, 'pics/a.png')).exists()).toBe(false)
    expect(new Uint8Array(await Bun.file(join(r.dir, 'pics/flow.png')).arrayBuffer())).toEqual(await fixture('3x2.png'))
    expect(await Bun.file(join(r.dir, 'plan.md')).text()).toContain('![a](pics/flow.png)')

    // committed: the other machine, which never saw the draft, moves it too; an edited copy would be kept
    await api().commitDraft({ idea })
    expect(stored((await api().listImages({ idea })).images)).toEqual({ 'pics/flow.png': 'stored' })
    const later = await other.ideaf('pull')
    expect(later.out).toContain('pics/a.png → pics/flow.png')
    expect(await Bun.file(join(other.dir, 'pics/a.png')).exists()).toBe(false)
    expect(await Bun.file(join(other.dir, 'pics/flow.png')).exists()).toBe(true)
  })

  test('renamed only in its case, pull renames the file here, never removes it', async () => {
    const r = await repo({ 'plan.md': '# Plan\n\n![a](pics/a.png)\n' })
    await Bun.write(join(r.dir, 'pics/a.png'), await fixture('3x2.png'))
    const { idea } = (await r.ideaf('start', '--title', 'Case', '--json')).json()
    await api().changeDraft({ idea, changes: [{ kind: 'rename-image', path: 'pics/A.png', was: 'pics/a.png' }] })
    const pulled = await r.ideaf('pull')
    expect(pulled.exit).toBe(0)
    expect(pulled.out).toContain('pics/a.png → pics/A.png')
    // on a disk that ignores case these are one file: it's renamed, so the picture is still there
    const names = [...new Bun.Glob('pics/*').scanSync(r.dir)]
    expect(names).toEqual(['pics/A.png'])
    expect(new Uint8Array(await Bun.file(join(r.dir, 'pics/A.png')).arrayBuffer())).toEqual(await fixture('3x2.png'))
  })
})
