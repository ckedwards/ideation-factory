import type { Meta, StoryObj } from '@storybook/react-vite'
import { AppShell, Page, PageHeader } from '@ideaf/ui'
import { riley } from '@ideaf/ui/fixtures'
import { expect, fn, userEvent, within } from 'storybook/test'
import { AppBar } from './AppBar.tsx'
import { AppNav } from './AppNav.tsx'
import { SignedOutNotice } from './SignedOutBar.tsx'

// as the app draws it: under the app's bar, across the top of the page, the page as it was under it
function Shell(props: { unsaved: boolean; onSignIn: () => void }) {
  return (
    <AppShell
      bar={<AppBar me={riley} unread={4} theme="auto" onThemeChange={() => {}} onSignOut={() => {}} />}
      nav={<AppNav me={riley} teams={[{ handle: 'mobile', name: 'Mobile' }]} current="home" />}
    >
      <SignedOutNotice {...props} />
      <Page>
        <PageHeader title="Offline sync" />
        <p>The page stays as it was under the bar.</p>
      </Page>
    </AppShell>
  )
}

const meta = {
  title: 'App/SignedOutBar',
  component: Shell,
  args: { unsaved: false, onSignIn: fn() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Shell>
export default meta
type Story = StoryObj<typeof meta>

export const SignedOut: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('You’ve been signed out.')
    await expect(canvas.getByRole('alert')).toHaveTextContent('This page stays as it was')
    await userEvent.click(canvas.getByRole('button', { name: 'Sign in (opens a new tab)' }))
    await expect(args.onSignIn).toHaveBeenCalled()
  },
}

// typing that isn't saved: the bar says it's kept, and saved once signed in again
export const WithUnsavedTyping: Story = {
  args: { unsaved: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent(
      'What you typed and hasn’t saved is still here',
    )
  },
}
