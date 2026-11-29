import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, fn, screen, within } from 'storybook/test'
import { FileTree, type FileTreeActions, type FileTreeFile, type FileTreeProps, type NameBox } from './FileTree.tsx'

const file = (id: string, path: string, more: Partial<FileTreeFile> = {}): FileTreeFile => ({
  id,
  path,
  href: `#${path}`,
  ...more,
})

const plain = [file('f1', 'offline.md', { comments: 2 }), file('f2', 'sync-states.md'), file('f3', 'rollout.md')]

const tree = [
  file('f1', 'offline.md', { comments: 1 }),
  file('f2', 'sync-states.md'),
  file('f3', 'research/interviews.md'),
  file('f4', 'research/open-questions.md'),
  file('f5', 'research/competitors/notion.md', { comments: 3 }),
  file('f6', 'research/competitors/linear.md'),
  file('f7', 'decisions/queue.md', { comments: 2 }),
  file('f8', 'decisions/conflicts.md'),
]

// what the draft does: a file made, one renamed, one renamed and changed, one changed, one deleted,
// and a folder deleted
const inTheDraft = [
  file('f1', 'offline.md', { state: 'changed' }),
  file('f6', 'research/costs.md', { state: 'changed', was: 'costs.md' }),
  file('f2', 'states.md', { state: 'renamed', was: 'sync-states.md' }),
  file('f3', 'sync-queue.md', { state: 'deleted' }),
  file('f9', 'research/interviews.md', { state: 'new' }),
  file('f4', 'research/open-questions.md'),
  file('f5', 'notes/standup.md', { comments: 2, state: 'changed' }),
  file('f7', 'decisions/queue.md', { state: 'deleted' }),
]

// a repository's Markdown, sparse and deep, and an image beside a page
const deep = [
  file('f1', 'README.md'),
  file('f2', 'packages/server/docs/storage.md'),
  file('f3', 'packages/server/docs/sync.md', { comments: 1 }),
  file('f4', 'packages/web/docs/routing.md'),
  file('f5', 'docs/adr/0001-rivet.md'),
  file('f6', 'docs/adr/0002-bun.md'),
  file('f7', 'docs/images/architecture.png'),
]

// a long tree: 60 files over 12 folders
const long = Array.from({ length: 60 }, (_, i) =>
  file(
    `f${i + 1}`,
    `area-${String(Math.floor(i / 5) + 1).padStart(2, '0')}/note-${(i % 5) + 1}.md`,
    i % 7 === 0 ? { comments: 1 } : {},
  ),
)

const pathProblem = (path: string) => {
  if (path.length > 512) {
    return 'A path can be 512 characters at most'
  }
  if (path.includes('\\') || path.split('/').some((p) => p === '' || p === '.' || p === '..')) {
    return 'Use / between folders'
  }
  return null
}

const actions = (): FileTreeActions => ({
  onCreate: fn(),
  onRename: fn(),
  onDelete: fn(),
  onRestore: fn(),
  onRenameFolder: fn(),
  onDeleteFolder: fn(),
  onRestoreFolder: fn(),
  pathProblem,
})

/** The tree with the folders it closes kept, as the page keeps them. */
function Tree(props: Omit<FileTreeProps, 'onClosedChange'> & { editable?: boolean }) {
  const [closed, setClosed] = useState(props.closed)
  const { editable = true, ...rest } = props
  return (
    <div style={{ width: '15rem' }}>
      <FileTree {...rest} closed={closed} onClosedChange={setClosed} {...(editable ? { actions: actions() } : {})} />
    </div>
  )
}

const meta = {
  title: 'Ideas/FileTree',
  component: Tree,
  args: { files: tree, current: 'offline.md', closed: ['decisions'] },
} satisfies Meta<typeof Tree>

export default meta
type Story = StoryObj<typeof meta>

/** With no folders, the list it always was. */
export const Plain: Story = { args: { files: plain, closed: [] } }

/** Folders above files; a closed folder shows the open comments inside it. */
export const Folders: Story = {}

/** Without edit access: no `+`, no ⋯. */
export const ReadOnly: Story = { args: { editable: false } }

/**
 * The draft's file changes, in the names' color: new green, changed amber (renamed and changed too),
 * deleted struck through, a folder deleted, and a closed folder with a change inside amber. A rename
 * alone isn't marked; pointing at a name says what the draft does to it.
 */
export const InTheDraft: Story = {
  args: { files: inTheDraft, closed: ['notes'] },
  play: async ({ canvas }) => {
    const name = (text: string) => canvas.getByText(text, { selector: '.file-tree-name, .file-tree-name *' })
    // a rename alone: no mark, but pointing says where it was
    await expect(canvas.getByRole('treeitem', { name: /^states\.md/ })).not.toHaveClass('is-renamed')
    await expect(name('states.md').closest('a')).toHaveAttribute('title', 'Renamed in the draft, from sync-states.md')
    // new and changed: the color, and the words for a screen reader
    await expect(canvas.getByRole('treeitem', { name: /^interviews\.md ?, new/ })).toHaveClass('is-new')
    await expect(canvas.getByRole('treeitem', { name: /^costs\.md ?, changed/ })).toHaveClass('is-changed')
    await expect(name('costs.md').closest('a')).toHaveAttribute('title', 'Changed in the draft, renamed from costs.md')
    await expect(canvas.getByRole('treeitem', { name: /^sync-queue\.md ?, deleted/ })).toHaveClass('is-deleted')
    // a closed folder with a change inside says so
    await expect(canvas.getByRole('treeitem', { name: /^notes ?, changed inside/ })).toHaveClass('is-changed')
  },
}

/** A file's menu. */
export const FileMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'offline.md: actions' }))
    await expect(await screen.findByRole('menuitem', { name: /Rename/ })).toBeVisible()
    await expect(screen.getByRole('menuitem', { name: /Delete/ })).toBeVisible()
  },
}

/** A deleted file's menu restores it. */
export const DeletedFileMenu: Story = {
  args: { files: inTheDraft, closed: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'sync-queue.md: actions' }))
    await expect(await screen.findByRole('menuitem', { name: 'Restore' })).toBeVisible()
  },
}

/** A folder's menu. */
export const FolderMenu: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'research: actions' }))
    await expect(await screen.findByRole('menuitem', { name: 'New file here' })).toBeVisible()
    await expect(screen.getByRole('menuitem', { name: /Rename folder/ })).toBeVisible()
    await expect(await screen.findByRole('menuitem', { name: 'Delete folder' })).toBeVisible()
  },
}

/** An idea keeps at least one file: its last can't be deleted, and says why. */
export const LastFile: Story = {
  args: { files: [file('f1', 'plan.md')], current: 'plan.md', closed: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'plan.md: actions' }))
    const del = await screen.findByRole('menuitem', { name: /Delete/ })
    await expect(del).toHaveAttribute('data-disabled')
    await expect(del).toHaveTextContent('An idea keeps at least one file.')
  },
}

/** `+` opens a name box at the end, with .md fixed after it. */
export const Making: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'New file' }))
    const box = canvas.getByRole('textbox', { name: 'New file name' })
    await expect(box).toHaveFocus()
    await userEvent.type(box, 'research/costs')
    await expect(canvas.getByRole('status')).toHaveTextContent('In research')
    await userEvent.keyboard('{Enter}')
  },
}

const named = (box: NameBox): Partial<FileTreeProps> => ({ defaultNameBox: box })

/** Making a file in a folder that doesn't exist yet makes the folder. */
export const MakingAFolder: Story = { args: named({ kind: 'create', folder: '', value: 'reserch/costs' }) }

/** New file here: the name box inside the folder. */
export const MakingInAFolder: Story = { args: named({ kind: 'create', folder: 'research', value: 'costs' }) }

/** A name another file has. */
export const NameTaken: Story = {
  args: named({ kind: 'create', folder: '', value: 'offline' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('There’s already a file called offline.md')
    await expect(canvas.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true')
  },
}

/** No name: said once Enter is pressed. */
export const NameEmpty: Story = {
  args: named({ kind: 'create', folder: '' }),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('status')).toBeEmptyDOMElement()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByRole('status')).toHaveTextContent('A name can’t be empty')
  },
}

/** A path the idea's rules don't take. */
export const NameNotAPath: Story = {
  args: named({ kind: 'create', folder: '', value: 'research//costs' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Use / between folders')
  },
}

/** Renaming: the whole path, the name selected. */
export const Renaming: Story = {
  args: named({ kind: 'rename', file: 'f2' }),
  play: async ({ canvas }) => {
    const box = canvas.getByRole<HTMLInputElement>('textbox', { name: 'Rename sync-states.md' })
    await expect(box).toHaveValue('sync-states')
    await expect(box.selectionStart).toBe(0)
  },
}

/** Moving a file is changing the folders in front of its name; a typo makes a new folder, and says so. */
export const Moving: Story = {
  args: named({ kind: 'rename', file: 'f4', value: 'reserch/open-questions' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Makes a new folder, reserch')
  },
}

/** Renaming a folder moves its files. */
export const RenamingAFolder: Story = {
  args: named({ kind: 'rename-folder', folder: 'research', value: 'findings' }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('status')).toHaveTextContent('Its 4 files move with it. Links to them are updated.')
  },
}

/** A folder holding only a folder shares its row; an image is a file like any other. */
export const SparseAndDeep: Story = { args: { files: deep, current: 'README.md', closed: [] } }

/** Many files: folders closed but the one being read. */
export const Long: Story = {
  args: {
    files: long,
    current: 'area-04/note-2.md',
    closed: Array.from({ length: 12 }, (_, i) => `area-${String(i + 1).padStart(2, '0')}`),
  },
}

/** Up and Down move, Right opens a folder and goes in, Left closes it or goes up. */
export const Keys: Story = {
  play: async ({ canvas, userEvent }) => {
    const rows = () => canvas.getAllByRole('treeitem')
    rows()[0]!.focus()
    // decisions, closed
    await userEvent.keyboard('{ArrowRight}')
    await expect(rows()[0]).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{ArrowRight}')
    await expect(rows()[1]).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    await expect(rows()[0]).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    await expect(rows()[0]).toHaveAttribute('aria-expanded', 'false')
    await userEvent.keyboard('{ArrowDown}')
    await expect(rows()[1]).toHaveFocus()
    // F2 renames the folder in focus
    await userEvent.keyboard('{F2}')
    await expect(canvas.getByRole('textbox', { name: 'Rename folder research' })).toHaveFocus()
    await userEvent.keyboard('{Escape}')
  },
}

/**
 * An idea's images, each a row in its folder with a picture's icon, so the tree matches what sync
 * pushed. An image's ⋯ renames or moves it, with its ending fixed in the name box; it has no Delete,
 * as it leaves when no page shows it. A folder of images only can take a file or be renamed, not
 * deleted. One the repository has that wasn't uploaded (too big, say) is a row in gray, saying why,
 * with nothing to do to it.
 */
export const WithImages: Story = {
  args: {
    files: [
      file('f1', 'docs/offline.md'),
      file('i1', 'docs/images/sync-flow.png', { image: true }),
      file('i2', 'docs/images/costs.png', { image: true, state: 'new' }),
      file('i3', 'docs/images/walkthrough.png', {
        image: true,
        fixed: true,
        notUploaded: 'walkthrough.png is 14.2 MB. This site takes images up to 10 MB.',
      }),
      // one no page shows any more: it goes with the commit, and there's nothing to restore
      file('i4', 'docs/images/old.png', { image: true, fixed: true, state: 'deleted' }),
      file('i5', 'screens/one.png', { image: true }),
      file('f2', 'notes.md'),
    ],
    current: 'notes.md',
    closed: [],
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('treeitem', { name: /^costs\.png ?, new/ })).toBeVisible()
    // an image's menu: Rename, and nothing else
    await userEvent.click(canvas.getByRole('button', { name: 'docs/images/sync-flow.png: actions' }))
    await expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual(['RenameF2'])
    await userEvent.click(screen.getByRole('menuitem', { name: /Rename/ }))
    // the name box: its whole path, with the ending fixed after it
    const box = canvas.getByRole('textbox', { name: 'Rename docs/images/sync-flow.png' })
    await expect(box).toHaveValue('docs/images/sync-flow')
    await expect(canvas.getByText('.png', { selector: '.file-tree-extension' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    // a folder of images only: a file can be made in it and it can be renamed, not deleted
    await userEvent.click(canvas.getByRole('button', { name: 'screens: actions' }))
    await expect((await screen.findAllByRole('menuitem')).map((item) => item.textContent)).toEqual([
      'New file here',
      'Rename folderF2',
    ])
    await userEvent.keyboard('{Escape}')
    // with a page in it, deleting it deletes the page
    await userEvent.click(canvas.getByRole('button', { name: 'docs: actions' }))
    await expect(await screen.findByRole('menuitem', { name: 'Delete folder' })).toBeVisible()
    await userEvent.keyboard('{Escape}')
    // Delete on an image does nothing: it has no Delete
    const image = canvas.getByRole('treeitem', { name: /^sync-flow\.png/ })
    image.focus()
    await userEvent.keyboard('{Delete}')
    await expect(screen.queryByRole('dialog')).toBeNull()
    // one that wasn't uploaded: said to a screen reader, and why in its tooltip; no ⋯, and F2 does nothing
    const absent = canvas.getByRole('treeitem', { name: /^walkthrough\.png ?, not uploaded/ })
    await expect(absent).toHaveClass('is-not-uploaded')
    await expect(within(absent).getByRole('link')).toHaveAttribute(
      'title',
      'Not uploaded: walkthrough.png is 14.2 MB. This site takes images up to 10 MB.',
    )
    await expect(canvas.queryByRole('button', { name: 'docs/images/walkthrough.png: actions' })).toBeNull()
    absent.focus()
    await userEvent.keyboard('{F2}')
    await expect(canvas.queryByRole('textbox')).toBeNull()
    // one the draft no longer shows: struck through, with no ⋯
    await expect(canvas.getByRole('treeitem', { name: /^old\.png ?, deleted/ })).toHaveClass('is-deleted')
    await expect(canvas.queryByRole('button', { name: 'docs/images/old.png: actions' })).toBeNull()
  },
}
