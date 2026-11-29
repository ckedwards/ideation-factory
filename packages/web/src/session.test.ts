/// <reference types="bun" />
// Signed out while a page is open, and signed in again (session.ts): what this tab finds and says.
import { afterAll, beforeAll, expect, test } from 'bun:test'

// a browser's window and document, as far as session.ts uses them; the token endpoint answers `answer`
let answer: 'session' | 'none' = 'session'
let fetched = 0
const win = new EventTarget()
const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
const signedInEvents: number[] = []
win.addEventListener('ideaf:signed-in', () => signedInEvents.push(Date.now()))
const tokenFor = (seconds: number) => `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds }))}.s`

// the globals are put back afterwards: every package's tests run in one process, and the rest use the real fetch
const real = { window: Reflect.get(globalThis, 'window'), document: Reflect.get(globalThis, 'document'), fetch }
let session: typeof import('./session.ts')
beforeAll(async () => {
  Object.assign(globalThis, {
    window: win,
    document: doc,
    fetch: async () => {
      fetched++
      return answer === 'session'
        ? Response.json({ token: tokenFor(900) })
        : new Response('{"code":"unauthorized"}', { status: 401 })
    },
  })
  session = await import('./session.ts')
})
afterAll(() => {
  for (const [name, value] of Object.entries(real)) {
    if (value === undefined) {
      Reflect.deleteProperty(globalThis, name)
    } else {
      Reflect.set(globalThis, name, value)
    }
  }
})

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

test('a token is fetched once and kept, and nothing says signed out', async () => {
  const first = await session.accessToken()
  expect(await session.accessToken()).toBe(first)
  expect(fetched).toBe(1)
  expect(session.isSignedOut()).toBe(false)
})

test('a refused token that was only stale leaves the tab signed in', async () => {
  session.tokenRefused()
  await settled()
  expect(fetched).toBe(2)
  expect(session.isSignedOut()).toBe(false)
  expect(signedInEvents).toHaveLength(0)
})

test('a refused token with no session behind it marks the tab signed out, once', async () => {
  answer = 'none'
  let told = 0
  const stop = session.onSessionChange(() => told++)
  session.tokenRefused()
  await settled()
  expect(session.isSignedOut()).toBe(true)
  await expect(session.accessToken()).rejects.toBeInstanceOf(session.SignedOut)
  expect(told).toBe(1)
  stop()
})

test('looking at the tab again checks; still no session, it stays signed out', async () => {
  const before = fetched
  doc.dispatchEvent(new Event('visibilitychange'))
  await settled()
  expect(fetched).toBe(before + 1)
  expect(session.isSignedOut()).toBe(true)
})

test('signed in elsewhere, looking at the tab again brings it back and says so', async () => {
  answer = 'session'
  win.dispatchEvent(new Event('focus'))
  await settled()
  expect(session.isSignedOut()).toBe(false)
  expect(signedInEvents).toHaveLength(1)
})

test('signed in with a token still good, looking at the tab again asks for nothing', async () => {
  const before = fetched
  win.dispatchEvent(new Event('focus'))
  await settled()
  expect(fetched).toBe(before)
})

test('left until the token ran out, looking at the tab again finds the session gone', async () => {
  answer = 'none'
  const realNow = Date.now
  Date.now = () => realNow() + 16 * 60_000
  try {
    doc.dispatchEvent(new Event('visibilitychange'))
    await settled()
    expect(session.isSignedOut()).toBe(true)
  } finally {
    Date.now = realNow
  }
  answer = 'session'
  win.dispatchEvent(new Event('focus'))
  await settled()
  expect(session.isSignedOut()).toBe(false)
})

test('typing not saved is counted by editor', () => {
  session.markUnsaved('a', true)
  session.markUnsaved('b', true)
  session.markUnsaved('a', false)
  expect(session.anyUnsaved()).toBe(true)
  session.markUnsaved('b', false)
  expect(session.anyUnsaved()).toBe(false)
})

test('signed out in another tab, this one says so at once', async () => {
  const otherTab = new BroadcastChannel('ideaf-session')
  otherTab.postMessage('signed-out')
  await new Promise((resolve) => setTimeout(resolve, 50))
  otherTab.close()
  expect(session.isSignedOut()).toBe(true)
})
