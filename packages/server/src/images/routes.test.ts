// An idea's images over HTTP (routes.ts), end to end: signed in for real, against idea actors on
// RivetKit's local engine. Uploading checks access, size and type before storing anything; fetching
// needs a signature made for that idea and hash, and gives out only what the idea refers to.
import { beforeAll, describe, expect, test } from 'bun:test'
import { createApiClient, uploadImagePath } from '@ideaf/api'
import { createApp } from '../app.ts'
import { signIn, startTestActors, TEST_URL, testAuth } from '../testing.ts'
import { imageAddress } from './sign.ts'

let app: (request: Request) => Promise<Response>

beforeAll(async () => {
  app = createApp({ actors: await startTestActors(), auth: testAuth, validateOutput: true })
}, 60_000)

const run = crypto.randomUUID().slice(0, 6)
const handle = (name: string) => `${name}-img-${run}`
const as = (name: string) =>
  createApiClient({
    baseUrl: TEST_URL,
    token: async () => (await signIn(app, handle(name))).jwt,
    fetch: (r) => app(r),
    validateOutput: true,
  })
const fixture = async (name: string) =>
  new Uint8Array(await Bun.file(new URL(`../../../core/src/fixtures/images/${name}`, import.meta.url)).arrayBuffer())

const upload = async (who: string, idea: string, page: string, name: string | undefined, body: Uint8Array) =>
  app(
    new Request(`${TEST_URL}${uploadImagePath({ idea, page, name })}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${(await signIn(app, handle(who))).jwt}` },
      body: new Blob([body as Uint8Array<ArrayBuffer>]),
    }),
  )
const get = (address: string) => app(new Request(`${TEST_URL}${address}`))

describe('uploading an image', () => {
  test('stages it beside the page, and gives an address that shows it', async () => {
    const riley = as('riley')
    const { idea } = await riley.createIdea({
      title: 'Offline',
      files: [{ path: 'docs/offline.md', content: '# Offline\n' }],
    })
    const response = await upload('riley', idea, 'f1', 'Sync Flow.png', await fixture('3x2.png'))
    expect(response.status).toBe(200)
    const uploaded = (await response.json()) as { path: string; link: string; type: string; address: string }
    expect(uploaded).toMatchObject({
      path: 'docs/images/sync-flow.png',
      link: 'images/sync-flow.png',
      type: 'image/png',
      width: 3,
      height: 2,
      reused: false,
    })
    const shown = await get(uploaded.address)
    expect(shown.status).toBe(200)
    expect(shown.headers.get('content-type')).toBe('image/png')
    expect(shown.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(await fixture('3x2.png'))
  })

  test('refused: no access, view only, too big, not an image, bytes that don’t match the name', async () => {
    const riley = as('riley')
    await as('maya').me({})
    const { idea } = await riley.createIdea({ title: 'Plan', files: [{ path: 'plan.md', content: '# Plan\n' }] })
    const png = await fixture('3x2.png')
    expect((await upload('maya', idea, 'f1', 'a.png', png)).status).toBe(404)
    await riley.setAccess({
      idea,
      subject: { kind: 'user', id: handle('maya') },
      access: { edit: false, share: false },
    })
    expect((await upload('maya', idea, 'f1', 'a.png', png)).status).toBe(403)

    const big = new Uint8Array(11 * 1024 * 1024)
    big.set(png)
    const tooBig = await upload('riley', idea, 'f1', 'flow.png', big)
    expect(tooBig.status).toBe(413)
    expect(await tooBig.json()).toMatchObject({
      error: { code: 'too_large', message: 'flow.png is 11 MB. This site takes images up to 10 MB.' },
    })

    const text = await upload('riley', idea, 'f1', 'notes.png', new TextEncoder().encode('# Notes'))
    expect(text.status).toBe(400)
    expect(await text.json()).toMatchObject({
      error: { message: "notes.png isn't a PNG, JPEG, GIF, WebP or SVG image." },
    })
    const heic = await upload('riley', idea, 'f1', 'photo.heic', new TextEncoder().encode('....ftypheic'))
    expect(await heic.json()).toMatchObject({
      error: { message: "photo.heic isn't a PNG, JPEG, GIF, WebP or SVG image." },
    })

    const named = await upload('riley', idea, 'f1', 'flow.png', await fixture('5x4.jpg'))
    expect(await named.json()).toMatchObject({
      error: { message: 'flow.png is a JPEG image, but its name ends as a PNG one.' },
    })
    expect((await upload('riley', idea, 'f9', 'a.png', png)).status).toBe(404)
  })
})

describe('fetching an image', () => {
  test('only with a signature made for that idea and hash, while it lasts', async () => {
    const riley = as('riley')
    const { idea } = await riley.createIdea({ title: 'One', files: [{ path: 'a.md', content: '# A\n' }] })
    const { idea: other } = await riley.createIdea({ title: 'Two', files: [{ path: 'b.md', content: '# B\n' }] })
    const uploaded = (await (await upload('riley', idea, 'f1', 'a.png', await fixture('3x2.png'))).json()) as {
      hash: string
      address: string
    }
    // a hash this idea doesn't refer to, signed for it: nothing
    expect((await get(imageAddress(testAuth.secret, idea, 'f'.repeat(64), Date.now()))).status).toBe(404)
    // another idea's address for the same picture: that idea doesn't refer to it
    expect((await get(imageAddress(testAuth.secret, other, uploaded.hash, Date.now()))).status).toBe(404)
    // signed for another idea, sent for this one: the signature doesn't fit
    const forOther = new URL(imageAddress(testAuth.secret, other, uploaded.hash, Date.now()), TEST_URL)
    expect((await get(`/images/${idea}/${uploaded.hash}${forOther.search}`)).status).toBe(403)
    // run out
    expect((await get(imageAddress(testAuth.secret, idea, uploaded.hash, Date.now() - 2 * 3600_000))).status).toBe(403)
    expect((await get(`/images/${idea}/${uploaded.hash}`)).status).toBe(403)
  })

  test('an SVG is served as itself, forbidden to run anything if opened on its own', async () => {
    const riley = as('riley')
    const { idea } = await riley.createIdea({ title: 'Diagram', files: [{ path: 'a.md', content: '# A\n' }] })
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>alert(1)</script></svg>',
    )
    const uploaded = (await (await upload('riley', idea, 'f1', 'd.svg', svg)).json()) as { address: string }
    const shown = await get(uploaded.address)
    expect(shown.headers.get('content-type')).toBe('image/svg+xml')
    expect(shown.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(shown.headers.get('content-security-policy')).toContain('sandbox')
    // stored as it is: the bytes match the repository's
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(svg)
  })
})

describe('listing an idea’s images', () => {
  test('the draft’s, staged first, then a committed version’s, each with an address that shows it', async () => {
    const riley = as('riley')
    const { idea } = await riley.createIdea({
      title: 'Listed',
      files: [{ path: 'docs/a.md', content: '# A\n\n![missing](images/gone.png)\n' }],
    })
    await upload('riley', idea, 'f1', 'flow.png', await fixture('3x2.png'))
    const draft = await riley.listImages({ idea, draft: true })
    expect(draft).toMatchObject({
      version: 1,
      externalImages: 'click',
      images: [
        { path: 'docs/images/flow.png', staged: true, width: 3, height: 2 },
        { path: 'docs/images/gone.png', reason: 'not uploaded', notFound: true },
      ],
    })
    await riley.changeDraft({
      idea,
      changes: [{ kind: 'insert', at: { start: 'f1' }, markdown: '![](images/flow.png)' }],
    })
    await riley.commitDraft({ idea })
    const v2 = await riley.listImages({ idea })
    expect(v2.version).toBe(2)
    const flow = v2.images.find((i) => i.path === 'docs/images/flow.png') as { address: string }
    expect((await get(flow.address)).status).toBe(200)
    // the draft's list needs edit access; a version's, view
    await as('maya').me({})
    await riley.setAccess({
      idea,
      subject: { kind: 'user', id: handle('maya') },
      access: { edit: false, share: false },
    })
    await expect(as('maya').listImages({ idea, draft: true })).rejects.toMatchObject({ code: 'forbidden' })
    expect((await as('maya').listImages({ idea })).images).toHaveLength(2)
  })
})
