// Signed out while a page is open (session.ts): said across the top of the page, which stays as it was,
// typing that isn't saved included. Sign in opens the sign-in page in a new tab, so nothing here is left
// or lost; once signed in there, this tab carries on (it hears of it, or checks when it's looked at).
import { Button } from '@ideaf/ui'
import { useSyncExternalStore } from 'react'
import { anyUnsaved, isSignedOut, onSessionChange, signInHref } from '../session.ts'
import './SignedOutBar.css'

export function SignedOutBar() {
  const signedOut = useSyncExternalStore(onSessionChange, isSignedOut)
  const unsaved = useSyncExternalStore(onSessionChange, anyUnsaved)
  return signedOut ? (
    <SignedOutNotice unsaved={unsaved} onSignIn={() => window.open(signInHref(), '_blank', 'noopener')} />
  ) : null
}

/** The bar itself, for the page and its stories. */
export function SignedOutNotice({ unsaved, onSignIn }: { unsaved: boolean; onSignIn: () => void }) {
  return (
    <div className="signed-out-bar" role="alert">
      <svg className="signed-out-icon" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
        <path d="M8 2 14.5 13.5h-13z" />
        <path d="M8 6.5v3.5M8 11.75v.01" />
      </svg>
      <p>
        <strong>You’ve been signed out.</strong>{' '}
        {unsaved
          ? 'What you typed and hasn’t saved is still here, and saves once you sign in again.'
          : 'This page stays as it was; it carries on once you sign in again.'}
      </p>
      <Button size="sm" variant="primary" onClick={onSignIn}>
        Sign in <span aria-hidden="true">↗</span>
        <span className="visually-hidden"> (opens a new tab)</span>
      </Button>
    </div>
  )
}
