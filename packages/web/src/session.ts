// Signing in, as the browser does it. Sign-in (the server's /login page, for
// now) leaves a session cookie; the API takes a 15-minute token, which the
// session gives on request. It's fetched once, kept until a minute before it
// runs out, and shared by every call made meanwhile.
//
// Signed out while a page is open (the session ended, or the site's data was
// reset), the page says so where it is, rather than leaving for the sign-in
// page: what's on it stays, typing that isn't saved included (SignedOutBar).
// Signing in again, in another tab, brings it back: the tab checks again when
// it's looked at, and every tab of the site hears of a sign-in (or a sign-out)
// at once. Signed out elsewhere, a tab finds out when it next needs a token:
// at once when told, otherwise once the one it has runs out.

/** Thrown when there's no session: the person needs to sign in. */
export class SignedOut extends Error {
  constructor() {
    super('not signed in')
    this.name = 'SignedOut'
  }
}

let current: { token: string; expires: number } | null = null
let pending: Promise<string> | null = null

/** Whether this tab has found the session ended, and what's listening for that changing. */
let signedOut = false
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((listener) => listener())

/** Every tab of the site, told when one finds a session ('signed-in') or signs out ('signed-out'). */
const tabs = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('ideaf-session')

/** A current token for the API, from the session. */
export function accessToken(): Promise<string> {
  if (current && current.expires - 60_000 > Date.now()) {
    return Promise.resolve(current.token)
  }
  pending ??= (async () => {
    try {
      const response = await fetch('/api/auth/token', { credentials: 'same-origin' })
      if (response.status === 401) {
        markSignedOut()
        throw new SignedOut()
      }
      if (!response.ok) {
        throw new Error(`couldn't get a token for the API (${response.status})`)
      }
      const { token } = (await response.json()) as { token: string }
      current = { token, expires: expiryOf(token) }
      markSignedIn()
      // a session here: a tab that found itself signed out checks again (signed in in this tab, say)
      tabs?.postMessage('signed-in')
      return token
    } finally {
      pending = null
    }
  })()
  return pending
}

/** Whether this tab has found itself signed out, for useSyncExternalStore. */
export const isSignedOut = () => signedOut

/** Told when this tab finds itself signed out, or signed in again. */
export function onSessionChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The session's gone (the token endpoint said so, or the API refused the token and then it did). */
export function markSignedOut(): void {
  current = null
  if (!signedOut) {
    signedOut = true
    changed()
  }
}

/** Signed in again: the bar goes, and live connections and the page's data take it up (`ideaf:signed-in`). */
function markSignedIn(): void {
  if (!signedOut) {
    return
  }
  signedOut = false
  changed()
  window.dispatchEvent(new Event('ideaf:signed-in'))
}

/**
 * The API refused the token: the session may have ended, or the token may only be stale (its keys
 * rotated). A new one is asked for; if there's no session, that marks this tab signed out.
 */
export function tokenRefused(): void {
  current = null
  void accessToken().catch(() => {
    // signed out (marked) or unreachable: nothing more to do here
  })
}

/**
 * When the tab's looked at again, or another tab found a session: whether there's one. Signed out,
 * whether it's back; signed in with a token that's run out (left overnight), whether it's gone, so the
 * page says so straight away rather than at the first click. A token still good asks nothing.
 */
function checkAgain() {
  if (signedOut || !current || current.expires - 60_000 <= Date.now()) {
    void accessToken().catch(() => {
      // signed out (marked), or the server's unreachable for now
    })
  }
}
if (typeof window !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkAgain())
  window.addEventListener('focus', checkAgain)
  if (tabs) {
    // signed out in another tab: this one's token would still work for a while, but the session's gone
    tabs.onmessage = ({ data }) => (data === 'signed-out' ? markSignedOut() : checkAgain())
  }
}

/** Typing not saved yet, by editor: what the signed-out bar says it keeps. */
const unsaved = new Set<string>()
export function markUnsaved(editor: string, now: boolean): void {
  if (unsaved.has(editor) === now) {
    return
  }
  if (now) {
    unsaved.add(editor)
  } else {
    unsaved.delete(editor)
  }
  changed()
}
export const anyUnsaved = () => unsaved.size > 0

/** The sign-in page, which comes back to this page once signed in. */
export function signInHref(): string {
  return `/login?next=${encodeURIComponent(location.pathname + location.search)}`
}

/** Ends the session, then to the sign-in page. */
export async function signOut(): Promise<void> {
  await fetch('/api/auth/sign-out', { method: 'POST', credentials: 'same-origin' })
  current = null
  tabs?.postMessage('signed-out')
  window.location.assign('/login')
}

/** When a token runs out: its `exp`, in milliseconds. */
function expiryOf(token: string): number {
  const payload = token.split('.')[1] ?? ''
  const { exp } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number }
  return (exp ?? 0) * 1000
}
