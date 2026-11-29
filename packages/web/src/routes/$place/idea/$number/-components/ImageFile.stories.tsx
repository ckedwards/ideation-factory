import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { ImageFile } from './ImageFile.tsx'

const picture =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="300"><rect width="720" height="300" fill="#e6efe8"/><rect x="40" y="110" width="160" height="80" rx="12" fill="#2f7d4f"/><rect x="280" y="110" width="160" height="80" rx="12" fill="#a85a07"/><rect x="520" y="110" width="160" height="80" rx="12" fill="#336699"/></svg>',
  )

const meta = {
  title: 'Ideas/ImageFile',
  component: ImageFile,
  args: {
    image: {
      path: 'docs/images/sync-flow.png',
      hash: 'a'.repeat(64),
      bytes: 19011,
      type: 'image/png',
      width: 720,
      height: 300,
      address: picture,
    },
    usedBy: [{ path: 'docs/offline.md', href: '#docs/offline.md' }],
  },
} satisfies Meta<typeof ImageFile>

export default meta
type Story = StoryObj<typeof meta>

/** An image opened from the Files tree: the picture, what it is, and the page that shows it. */
export const Shown: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText('19 KB · 720 × 300 px')).toBeVisible()
    await expect(canvas.getByRole('link', { name: 'docs/offline.md' })).toBeVisible()
  },
}

/** Uploaded into the draft, shown on two pages. */
export const InTheDraft: Story = {
  args: {
    staged: true,
    usedBy: [
      { path: 'docs/offline.md', href: '#a' },
      { path: 'notes.md', href: '#b' },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Shown on 2 pages:')).toBeVisible()
  },
}

/** One the repository has that wasn't uploaded: why, where the picture would be, and the pages that use it. */
export const NotUploaded: Story = {
  args: {
    image: {
      path: 'docs/images/walkthrough.png',
      reason: 'walkthrough.png is 14.2 MB. This site takes images up to 10 MB.',
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('This image wasn’t uploaded')).toBeVisible()
    await expect(canvas.getByText('walkthrough.png is 14.2 MB. This site takes images up to 10 MB.')).toBeVisible()
    await expect(canvas.queryByRole('img')).toBeNull()
    await expect(canvas.getByRole('link', { name: 'docs/offline.md' })).toBeVisible()
  },
}

/** No page shows it any more. */
export const Unused: Story = {
  args: { usedBy: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('No page shows it.')).toBeVisible()
  },
}
