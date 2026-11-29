// An idea's images (images.ts), and the images a file's Markdown shows (links.ts's imagePaths).
import { describe, expect, test } from 'bun:test'
import {
  checkImage,
  draftImagePaths,
  imageBytes,
  imagePathFor,
  imagePathProblem,
  imageRenameProblem,
  imagesOf,
  imageTypeOfPath,
  readImage,
  renameStaged,
  type StagedImage,
  type VersionImage,
} from './images.ts'
import { imagePaths } from './links.ts'

const fixture = async (name: string) =>
  new Uint8Array(await Bun.file(new URL(`./fixtures/images/${name}`, import.meta.url)).arrayBuffer())

describe('what an image is, from its bytes', () => {
  test.each([
    ['3x2.png', 'image/png', 3, 2],
    ['5x4.jpg', 'image/jpeg', 5, 4],
    ['5x4-progressive.jpg', 'image/jpeg', 5, 4],
    ['7x6.gif', 'image/gif', 7, 6],
    ['9x8-lossy.webp', 'image/webp', 9, 8],
    ['10x3-lossless.webp', 'image/webp', 10, 3],
    ['11x5-alpha.webp', 'image/webp', 11, 5],
    ['40x30.svg', 'image/svg+xml', 40, 30],
    ['viewbox-120x60.svg', 'image/svg+xml', 120, 60],
  ])('%s is %s, %ix%i', async (name, type, width, height) => {
    expect(readImage(await fixture(name))).toEqual({ type: type as never, width, height })
  })

  test('an SVG with neither size nor viewBox has no pixel size', async () => {
    expect(readImage(await fixture('no-size.svg'))).toEqual({ type: 'image/svg+xml', width: null, height: null })
  })

  test('an SVG with one size keeps its viewBox’s proportions', () => {
    const svg = new TextEncoder().encode('<svg width="200" viewBox="0 0 100 50"></svg>')
    expect(readImage(svg)).toEqual({ type: 'image/svg+xml', width: 200, height: 100 })
  })

  test('anything else isn’t an image: text, HTML, a PDF, nothing', () => {
    for (const text of ['# Notes', '<html><svg></svg></html>', '%PDF-1.7', '']) {
      expect(readImage(new TextEncoder().encode(text))).toBeNull()
    }
  })
})

describe('an image checked for an idea', () => {
  test('its bytes must match its ending', async () => {
    expect(checkImage('images/flow.png', await fixture('3x2.png'))).toEqual({
      ok: true,
      info: { type: 'image/png', width: 3, height: 2 },
    })
    expect(checkImage('images/photo.JPEG', await fixture('5x4.jpg'))).toMatchObject({ ok: true })
    expect(checkImage('images/flow.png', await fixture('5x4.jpg'))).toEqual({
      ok: false,
      problem: 'is a JPEG image, but its name ends as a PNG one',
    })
    expect(checkImage('images/notes.png', new TextEncoder().encode('# Notes'))).toEqual({
      ok: false,
      problem: "isn't a PNG, JPEG, GIF, WebP or SVG image",
    })
  })

  test('its path: an image’s ending, and the rules every path has', () => {
    expect(imagePathProblem('docs/images/flow.png')).toBeNull()
    expect(imagePathProblem('photo.heic')).toMatch(/^only PNG, JPEG, GIF, WebP or SVG images/)
    expect(imagePathProblem('../flow.png')).toBe('path has an empty, "." or ".." part')
    expect(imagePathProblem('/flow.png')).toBe('path must be relative, with "/" between folders')
    expect([imageTypeOfPath('a.Svg'), imageTypeOfPath('png'), imageTypeOfPath('a.png/b')]).toEqual([
      'image/svg+xml',
      null,
      null,
    ])
  })
})

describe('the images a file shows', () => {
  test('relative ones, resolved against its folder, each once, in order', () => {
    const source = [
      '# Offline',
      '',
      '![Flow](images/flow.png) and ![again](./images/flow.png)',
      '',
      '![up](../shared/logo.svg "Logo") ![spaced](<images/a b.png>) ![escaped](images/c%20d.png)',
      '',
      '![by reference][chart]',
      '',
      '[chart]: images/chart.webp',
      '[page]: notes.md',
    ].join('\n')
    expect(imagePaths('docs/offline.md', source)).toEqual([
      'docs/images/flow.png',
      'shared/logo.svg',
      'docs/images/a b.png',
      'docs/images/c d.png',
      'docs/images/chart.webp',
    ])
  })

  test('not links, not other sites’ images, not data, not above the idea’s top', () => {
    const source = [
      '[a link](images/not-shown.png)',
      '![web](https://example.com/a.png) ![data](data:image/png;base64,AAAA) ![root](/a.png)',
      '![above](../../a.png) ![here](#top)',
    ].join('\n\n')
    expect(imagePaths('docs/offline.md', source)).toEqual([])
  })
})

describe('where an uploaded image goes', () => {
  const at = (page: string, name: string | null, taken: Array<[string, string | null]> = [], hash = 'h1') =>
    imagePathFor({
      page,
      name,
      type: name?.toLowerCase().endsWith('.jpg') ? 'image/jpeg' : 'image/png',
      hash,
      taken: new Map(taken),
    })

  test('in images/ beside the page, its own name tidied for a repository', () => {
    expect(at('docs/offline.md', 'Flow Chart.PNG')).toEqual({ path: 'docs/images/flow-chart.png', reused: false })
    expect(at('offline.md', 'Café menu (v2).jpg')).toEqual({ path: 'images/cafe-menu-v2.jpg', reused: false })
    expect(at('offline.md', 'C:\\Users\\me\\shot.png').path).toBe('images/shot.png')
  })

  test('pasted, with no name: the page’s, numbered', () => {
    expect(at('docs/offline.md', null).path).toBe('docs/images/offline-1.png')
    expect(at('docs/offline.md', null, [['docs/images/offline-1.png', 'other']]).path).toBe('docs/images/offline-2.png')
  })

  test('a name taken: the same picture uses it again, a different one takes the next number', () => {
    const taken: Array<[string, string | null]> = [['docs/images/flow-chart.png', 'h1']]
    expect(at('docs/offline.md', 'flow chart.png', taken)).toEqual({ path: 'docs/images/flow-chart.png', reused: true })
    expect(at('docs/offline.md', 'Flow-Chart.png', taken, 'h2')).toEqual({
      path: 'docs/images/flow-chart-2.png',
      reused: false,
    })
    // a page's path is taken too, whatever its case
    expect(at('a.md', 'Notes.png', [['images/notes.png', null]]).path).toBe('images/notes-2.png')
  })

  test('an ending that isn’t its type’s gets the type’s', () => {
    expect(at('a.md', 'diagram', []).path).toBe('images/diagram.png')
  })
})

describe('a version’s images', () => {
  const image = (path: string, hash: string, bytes = 10): VersionImage => ({
    path,
    hash,
    bytes,
    type: 'image/png',
    width: 1,
    height: 1,
  })
  const files = [
    { path: 'docs/offline.md', source: '![a](images/a.png) ![b](images/b.png)' },
    { path: 'notes.md', source: '![a again](docs/images/a.png) ![c](images/c.png)' },
  ]

  test('those the Markdown refers to, once each, from the first source that has them', () => {
    const staged = [image('docs/images/a.png', 'new'), image('docs/images/unused.png', 'x')]
    const before = [image('docs/images/a.png', 'old'), image('docs/images/b.png', 'b')]
    expect(imagesOf(files, [staged, before], imagePaths)).toEqual([
      image('docs/images/a.png', 'new'),
      image('docs/images/b.png', 'b'),
      { path: 'images/c.png', reason: 'not uploaded', notFound: true },
    ])
  })

  test('a skipped image keeps why; their bytes count only what’s stored', () => {
    const images = imagesOf(
      files,
      [[{ path: 'images/c.png', reason: 'too big' }, image('docs/images/a.png', 'a', 5)]],
      imagePaths,
    )
    expect(images).toContainEqual({ path: 'images/c.png', reason: 'too big' })
    expect(imageBytes(images)).toBe(5)
  })
})

describe('an image renamed in the draft', () => {
  const image = (path: string, hash: string): VersionImage => ({
    path,
    hash,
    bytes: 10,
    type: 'image/png',
    width: 1,
    height: 1,
  })
  const staged = (path: string, hash: string, was: string | null = null): StagedImage => ({
    ...image(path, hash),
    was,
  })
  const version = [image('images/flow.png', 'flow'), image('images/chart.png', 'chart')]

  test('one of the version’s is staged at its new path by its content, remembering where it was', () => {
    expect(renameStaged([], version, { was: 'images/flow.png', path: 'images/states.png' })).toEqual([
      staged('images/states.png', 'flow', 'images/flow.png'),
    ])
  })

  test('renamed again, it’s still one rename from the version’s path; renamed back, none is left', () => {
    const once = renameStaged([], version, { was: 'images/flow.png', path: 'images/states.png' })!
    const twice = renameStaged(once, version, { was: 'images/states.png', path: 'pictures/states.png' })!
    expect(twice).toEqual([staged('pictures/states.png', 'flow', 'images/flow.png')])
    expect(renameStaged(twice, version, { was: 'pictures/states.png', path: 'images/flow.png' })).toEqual([])
  })

  test('one uploaded into the draft just moves: there’s no path in the version to remember', () => {
    expect(
      renameStaged([staged('images/new.png', 'new')], version, { was: 'images/new.png', path: 'images/newer.png' }),
    ).toEqual([staged('images/newer.png', 'new')])
  })

  test('a new picture over the version’s goes with the rename, and home again is only a new picture', () => {
    const over = [staged('images/flow.png', 'flow-2')]
    const moved = renameStaged(over, version, { was: 'images/flow.png', path: 'images/states.png' })!
    expect(moved).toEqual([staged('images/states.png', 'flow-2', 'images/flow.png')])
    expect(renameStaged(moved, version, { was: 'images/states.png', path: 'images/flow.png' })).toEqual(over)
  })

  test('others staged are left as they are, in path order; no image there is null', () => {
    const others = [staged('images/z.png', 'z'), staged('images/a.png', 'a')]
    expect(
      renameStaged(others, version, { was: 'images/chart.png', path: 'images/m.png' })!.map((i) => i.path),
    ).toEqual(['images/a.png', 'images/m.png', 'images/z.png'])
    expect(renameStaged(others, version, { was: 'images/none.png', path: 'images/m.png' })).toBeNull()
  })

  test('refused: not an image’s path, another type’s ending, or a path another file has', () => {
    const taken = ['docs/plan.md', 'images/chart.png', 'images/flow.png']
    const problem = (path: string) => imageRenameProblem('images/flow.png', path, taken)
    expect(problem('images/states.png')).toBeNull()
    expect(problem('images/states.md')).toMatch(/images/)
    expect(problem('images/states.jpg')).toBe('it’s a PNG image, so its name keeps a PNG’s ending')
    expect(problem('images/Chart.png')).toBe('There’s already a file called images/Chart.png')
    // its own path in other letters is its own to take
    expect(problem('images/Flow.png')).toBeNull()
  })

  test('the draft’s image paths: staged, and the version’s it hasn’t renamed away; never one with no file', () => {
    const paths = draftImagePaths(
      [staged('images/states.png', 'flow', 'images/flow.png'), staged('images/new.png', 'new')],
      [
        ...version,
        { path: 'images/big.png', reason: 'too big' },
        { path: 'images/typo.png', reason: 'not found', notFound: true },
      ],
    )
    expect(paths.sort()).toEqual(['images/big.png', 'images/chart.png', 'images/new.png', 'images/states.png'])
  })
})
