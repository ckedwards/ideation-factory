// An idea's files, read (/files) or compared (/changes/1..3): loads what the
// page shows, keeps the latest version's comments live, and writes comments
// and suggestions, and accepts and rejects them. ?view=focus shows every file
// in the focus view (FocusView), over the page. Someone with edit access can
// open the idea's draft on the latest version here and change it (editing.tsx),
// and accept suggestions into it.
// The routes say which version, which file and what to compare against.
//
// A brainstorm (an idea with no version yet) is its draft: the draft's files stand where a version's
// would, someone who can edit it has the editor open from the start (nothing to close it back to), and
// someone with view access reads the draft's text, read again as people type. Its comments are where
// the draft has them, started from the editor too, and its second tab is the draft's earlier drafts.
import { useCallback, useEffect, useRef, useState } from 'react'
import { type Anchor, imagePaths, isImagePath, parseMarkdown, suggestionSource } from '@ideaf/core'
import { type FileTreeFile, type NameBox, RelativeTime, type RowMenuItem, StatusPill, Toast } from '@ideaf/ui'
import { useLiveSuspenseQuery } from '@tanstack/react-db'
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { api, meQuery } from '../../../../../api.ts'
import { blockAt, blockLabel, sectionAt, toPlain } from './anchors.ts'
import { IdeaPage } from './IdeaPage.tsx'
import type { IdeaLinks } from './links.ts'
import { useEditing } from './editing.tsx'
import { commentsOf } from './live.ts'
import type { WordsInput } from './comments.ts'
import type { Draft } from './editing.tsx'
import type { DraftCommenting } from './DraftEditor.tsx'
import type { WordsAt } from '@ideaf/ui/editor'
import { commentsQuery, draftQuery, filesQuery, ideaQuery, outlineQuery, reviewsQuery } from './queries.ts'
import { imageResolver, imagesQuery, isListedFile, isStored } from './images.ts'
import { ImageFile } from './ImageFile.tsx'
import { commentInfo, commentWrites, usePeople } from './shared.tsx'
import { VersionBanner } from './VersionBanner.tsx'
import { DocToolbar } from './DocToolbar.tsx'
import { CommentBox } from './CommentBox.tsx'
import { FileLine } from './FileLine.tsx'
import { useClosedFolders } from './closed-folders.ts'
import { useFileActions } from './file-actions.tsx'
import { FileNameDialog } from './FileNameDialog.tsx'
import { type FocusPhase, FocusView } from './FocusView.tsx'
import { actorOf, type FileView, personOf, place, statusOf, type Thread } from './view.ts'

export interface IdeaViewProps {
  id: string
  links: IdeaLinks
  /** The version shown; without it, the latest, following new ones as they come. */
  v?: number | undefined
  /** Comparing: the version the changes are since. */
  base?: number | undefined
  file?: string | undefined
  /** A comment to open where it is: active, and its text scrolled to. */
  comment?: string | undefined
  /** The focus view, over the page. */
  view?: 'focus' | undefined
}

/** The version shown and the one compared against, as the idea has them: anything else is left out. */
export function versionsOf(at: { v?: number | undefined; base?: number | undefined }, latest: number) {
  const version = at.v && at.v <= latest ? at.v : latest
  return { version, base: at.base && at.base < version ? at.base : null }
}

export function IdeaView(props: IdeaViewProps) {
  const { data: idea } = useSuspenseQuery(ideaQuery(props.id))
  // a brainstorm's page is its draft: read before anything's shown (the route has it already, mostly)
  const draft = useQuery({ ...draftQuery(props.id), enabled: idea.latest === 0 })
  if (idea.latest === 0 && !draft.data) {
    return (
      <p className="draft-editor-opening" role="status">
        {draft.error ? `The brainstorm couldn’t be read: ${draft.error.message}` : 'Opening…'}
      </p>
    )
  }
  return <FilesView {...props} />
}

/**
 * A brainstorm's draft as a version's files and outline would be, for the page to read: its pages, and
 * their units by ID (a heading's title its text).
 */
function draftAsVersion(draft: Draft) {
  return {
    files: {
      version: 0,
      files: draft.files.map((f) => ({ file: f.file, path: f.path, hash: '', content: f.content })),
    },
    outlines: draft.files.map((f) => ({
      id: f.file,
      path: f.path,
      entries: f.units.map((u) => ({
        id: u.id,
        kind: u.kind,
        path: u.kind === 'heading' ? [u.source.replace(/^#+\s*/, '').trim()] : [],
        section: null,
        level: u.level,
        source: u.source,
      })),
    })),
  }
}

/**
 * Words of a file, as a brainstorm's comment names them: the block they start in (or, starting between
 * two, the next), clipped to it, and quoted. A brainstorm's text is read again as people type, so the
 * words selected (`selected`, as the page showed them) may have moved since: they're found where they
 * are now, nearest where they were; null if they're gone.
 */
function wordsIn(
  at: FileView,
  anchor: Extract<Anchor, { kind: 'text' }>,
  selected?: string,
): { anchor: Extract<Anchor, { kind: 'text' }>; words: WordsInput } | null {
  const parsed = parseMarkdown(at.source)
  const text = parsed.plain.text
  const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim()
  let { start, end } = anchor
  // the selection's words in the block they start in: what's looked for if the text's changed
  const wanted = squeeze(selected?.split('\n').find((line) => line.trim()) ?? '')
  if (wanted && !squeeze(text.slice(start, end)).startsWith(wanted)) {
    let best = -1
    for (let i = text.indexOf(wanted); i >= 0; i = text.indexOf(wanted, i + 1)) {
      if (best < 0 || Math.abs(i - start) < Math.abs(best - start)) {
        best = i
      }
    }
    if (best < 0) {
      return null
    }
    start = best
    end = best + wanted.length
  }
  let i = parsed.units.findIndex((u) => start >= u.plainStart && start < u.plainEnd)
  if (i < 0) {
    // between two blocks: from the next one's text
    i = parsed.units.findIndex((u) => u.plainStart >= start && u.plainStart < end && u.plainEnd > u.plainStart)
    start = parsed.units[i]?.plainStart ?? start
  }
  const unit = parsed.units[i]
  const block = at.unitIds[i]
  if (!unit || !block) {
    return null
  }
  end = Math.min(end, unit.plainEnd)
  const quote = text.slice(start, end)
  return quote.trim()
    ? {
        anchor: { ...anchor, start, end, quote },
        words: { kind: 'words', block, quote, start: start - unit.plainStart },
      }
    : null
}

/** What's said when a brainstorm's words selected can't be commented on. */
const WORDS_GONE = 'Those words have changed since you selected them: select them again.'

function FilesView({ id, links, v, base: wantedBase, file: path, comment: opened, view }: IdeaViewProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: idea } = useSuspenseQuery(ideaQuery(id))
  const latest = idea.latest
  // no version yet: the page is the draft's
  const brainstorm = latest === 0
  const [editingNow, setEditing] = useState(false)
  // a brainstorm's editor is always open for whoever can edit it: there's no version to go back to
  const editing = editingNow || (brainstorm && idea.you.edit)
  // and stays open when it's turned into an idea, for everyone in it: what they're typing isn't lost
  const [wasBrainstorm, setWasBrainstorm] = useState(brainstorm)
  if (wasBrainstorm !== brainstorm) {
    setWasBrainstorm(brainstorm)
    if (wasBrainstorm && idea.you.edit) {
      setEditing(true)
    }
  }
  const [showSource, setShowSource] = useState(false)
  const wanted = versionsOf({ v, base: wantedBase }, latest)
  const version = wanted.version
  const base = editing ? null : wanted.base
  const older = version < latest
  // the idea's draft, for people who can edit it, and anyone reading a brainstorm
  const draft = useQuery({ ...draftQuery(id), enabled: idea.you.edit || brainstorm })
  // on the latest version, the draft's files: a path it gives a file finds it, and the tree's actions
  // change it (opening it)
  const drafting = idea.you.edit && !older && base === null && draft.data ? draft.data : null
  // and while it's open, they're what's shown: the Files tree and the focus view's pages as the draft
  // has them (new, renamed and deleted ones too, each marked), and a renamed file at its new path.
  // Until then, the version's, unmarked
  const viewing = editing ? drafting : null
  const [closedFolders, setClosedFolders] = useClosedFolders(id)
  const { data: versionFiles } = useSuspenseQuery(filesQuery(id, version))
  const { data: versionOutlines } = useSuspenseQuery(outlineQuery(id, version))
  // a brainstorm's text is its draft's (IdeaView waits for it)
  const asVersion = brainstorm && draft.data ? draftAsVersion(draft.data) : null
  const pulled = asVersion?.files ?? versionFiles
  const outlines = asVersion?.outlines ?? versionOutlines
  const baseFiles = useQuery({ ...filesQuery(id, base ?? 0), enabled: base !== null })
  const comments = commentsOf(id, queryClient)
  // the latest version's comments are live; an older one's are as they were read
  const { data: live } = useLiveSuspenseQuery((q) =>
    q.from({ thread: comments }).orderBy(({ thread }) => thread.createdAt, 'asc'),
  )
  const asOf = useQuery({ ...commentsQuery(id, version), enabled: older })
  // a brainstorm's are where the draft has them now, as people type, not where they were when read
  const placedNow = brainstorm && draft.data ? new Map(draft.data.comments.map((o) => [o.id, o])) : null
  const threads: Thread[] = older
    ? (asOf.data ?? [])
    : placedNow
      ? live.map((t) => {
          const now = placedNow.get(t.id)
          return now ? { ...t, state: now.state, anchor: now.anchor } : t
        })
      : live
  const { data: me } = useSuspenseQuery(meQuery)
  // going to a file of the draft from here: in the focus view if that's where this is
  const toFile = (to: string) => links.files({ file: to, ...(view === 'focus' ? { view: 'focus' as const } : {}) })
  // a note at the bottom of the page, and something to do about it ("See it")
  const [toast, setToast] = useState<{ message: string; action?: { label: string; onAction: () => void } } | null>(null)
  const setNote = useCallback((message: string | null) => setToast(message === null ? null : { message }), [])

  // a new version arriving while the latest is shown: the page moves on to it, and says so,
  // unless it's one this page made (committing the draft), which says so itself
  const seenLatest = useRef(latest)
  const ours = useRef(new Set<number>())
  useEffect(() => {
    if (latest > seenLatest.current && !v && !ours.current.has(latest)) {
      setNote(
        seenLatest.current === 0
          ? 'It’s been turned into an idea: this is version 1.'
          : `v${latest} just came in: now showing it.`,
      )
    }
    seenLatest.current = latest
  }, [latest, v])

  // you've opened this version's document: reviewers' state says which version each has seen
  // (a brainstorm has none to see)
  useEffect(() => {
    if (version === 0) {
      return
    }
    api
      .markSeen({ idea: id, version })
      .then(() => queryClient.invalidateQueries({ queryKey: reviewsQuery(id).queryKey, exact: true }))
      .catch(() => {})
  }, [id, version, queryClient])

  // each file of the version, its sections' titles by their headings' IDs and its blocks' kinds by
  // theirs, for what a section's or a block's comment is on
  const views = pulled.files.map((f) => {
    const entries = outlines.find((o) => o.id === f.file)?.entries ?? []
    const view: FileView = { id: f.file, path: f.path, source: f.content, unitIds: entries.map((e) => e.id) }
    const titles = new Map(entries.map((e) => [e.id, e.kind === 'heading' ? (e.path.at(-1) ?? '') : blockLabel(e)]))
    return { view, titles }
  })
  // the file at the path; or one the draft has there (renamed to it, or new, so not in the version); or
  // the one this address showed last, renamed since (by someone else, while it was open)
  const remembered = useRef<{ path: string | undefined; id: string } | null>(null)
  const last = remembered.current
  const was = last && last.path === path ? last.id : null
  const inDraft =
    drafting?.files.find((f) => f.path === path) ??
    drafting?.deleted.find((d) => d.path === path) ??
    (was ? (drafting?.files.find((f) => f.file === was) ?? drafting?.deleted.find((d) => d.file === was)) : undefined)
  const shown =
    views.find((f) => f.view.path === path) ??
    (inDraft
      ? (views.find((f) => f.view.id === inDraft.file) ?? {
          view: { id: inDraft.file, path: inDraft.path, source: '', unitIds: [] },
          titles: new Map<string, string>(),
        })
      : views[0]!)
  // a file only the draft has: it can only be shown in the draft
  const onlyInDraft = !views.some((f) => f.view.id === shown.view.id)
  const file = shown.view
  // its path in the draft, where it's been renamed: what its line says, and where the address goes
  const draftPath =
    viewing?.files.find((f) => f.file === file.id)?.path ?? viewing?.deleted.find((d) => d.file === file.id)?.path
  const titles = shown.titles
  const made = idea.versions.find((n) => n.number === version)
  const people = usePeople([
    idea.owner,
    ...threads.flatMap((t) => [t, ...t.replies]).map((c) => c.author.user),
    ...idea.versions.flatMap((n) => [n.by, ...n.authors].map((c) => c.user)),
    ...(draft.data?.changes.flatMap((c) => c.authors.map((a) => a.user)) ?? []),
  ])
  const writes = commentWrites(comments, me.id, version, setNote)
  const by = made ? actorOf(made.by, people) : actorOf({ user: idea.owner, bot: null, purpose: 'me' }, people)
  const at = made?.createdAt ?? idea.createdAt
  // the version in a link: none for the latest, so the link follows new ones
  const shownV = older ? version : undefined
  const baseFile = base !== null ? baseFiles.data?.files.find((f) => f.file === file.id) : undefined
  // the images of the version shown, and of the one it's compared with
  const shownImages = useQuery(imagesQuery(id, brainstorm ? 'draft' : version))
  const baseImages = useQuery({ ...imagesQuery(id, base ?? 0), enabled: base !== null })
  // the draft's images: shown while it's open, and what the tree's actions act on whenever there's a draft
  const draftImages = useQuery({ ...imagesQuery(id, 'draft'), enabled: drafting !== null })
  const images = {
    image: imageResolver(file.path, shownImages.data),
    ...(base !== null ? { baseImage: imageResolver(baseFile?.path ?? file.path, baseImages.data) } : {}),
    external: shownImages.data?.externalImages ?? 'click',
  }
  // a selection in a file as a text anchor, in the plain text comments are matched in
  const anchorIn = (
    at: FileView,
    selection: { start: number; end: number },
  ): Extract<Anchor, { kind: 'text' }> | null => {
    const range = toPlain(at.source, selection)
    if (!range) {
      return null
    }
    const quote = parseMarkdown(at.source).plain.text.slice(range.start, range.end)
    return { kind: 'text', file: at.id, ...range, quote }
  }
  // what a suggestion there replaces: the same widening the server does
  const suggestionIn = (at: FileView, selection: { start: number; end: number }) => {
    const anchor = anchorIn(at, selection)
    const one = { files: [{ id: at.id, path: at.path, source: at.source, unitIds: at.unitIds }], nextId: 0 }
    const found = anchor ? suggestionSource(one, anchor) : null
    return found?.ok ? found.old : null
  }
  const suggestionOf = (selection: { start: number; end: number }) => suggestionIn(file, selection)
  const suggestIn = (
    at: FileView,
    selection: { start: number; end: number; quote?: string },
    replacement: string,
    body: string,
    pending: boolean,
  ) => {
    const anchor = anchorIn(at, selection)
    if (brainstorm) {
      // no version for a range to be in: the words of the block it starts in, where they are now, and
      // never for a review
      const named = anchor ? wordsIn(at, anchor, selection.quote) : null
      const one = { files: [{ id: at.id, path: at.path, source: at.source, unitIds: at.unitIds }], nextId: 0 }
      const found = named ? suggestionSource(one, named.anchor) : null
      if (named && found?.ok) {
        writes.suggest(named.anchor, found.old, replacement, body, false, named.words)
      } else {
        setNote(WORDS_GONE)
      }
      return
    }
    const old = suggestionIn(at, selection)
    if (!anchor || old === null) {
      return
    }
    writes.suggest(anchor, old, replacement, body, pending)
  }
  /** A comment on a selection of a file: in a brainstorm, on the words of the block it starts in. */
  const commentIn = (
    at: FileView,
    selection: { start: number; end: number; quote?: string },
    body: string,
    pending: boolean,
  ) => {
    const anchor = anchorIn(at, selection)
    if (!anchor) {
      if (brainstorm) {
        setNote(WORDS_GONE)
      }
      return
    }
    if (brainstorm) {
      const named = wordsIn(at, anchor, selection.quote)
      if (named) {
        writes.comment(named.anchor, body, false, named.words)
      } else {
        setNote(WORDS_GONE)
      }
      return
    }
    writes.comment(anchor, body, pending)
  }
  /** Words the editor names (a block, and where in it), in the file's text as the draft last had it. */
  const wordsAnchor = (fileId: string, words: WordsAt): Extract<Anchor, { kind: 'text' }> | null => {
    const at = views.find((f) => f.view.id === fileId)?.view
    const i = at ? at.unitIds.indexOf(words.block) : -1
    const unit = at && i >= 0 ? parseMarkdown(at.source).units[i] : undefined
    return unit
      ? {
          kind: 'text',
          file: fileId,
          start: unit.plainStart + words.from,
          end: unit.plainStart + words.to,
          quote: words.quote,
        }
      : null
  }
  const asWords = (words: WordsAt): WordsInput => ({
    kind: 'words',
    block: words.block,
    quote: words.quote,
    start: words.from,
  })
  /** What a suggestion on words the editor names replaces: the same widening the server does. */
  const wordsSource = (fileId: string, words: WordsAt): string => {
    const at = views.find((f) => f.view.id === fileId)?.view
    const anchor = wordsAnchor(fileId, words)
    if (!at || !anchor) {
      return words.quote
    }
    const found = suggestionSource({ files: [{ ...at }], nextId: 0 }, anchor)
    return found.ok ? found.old : words.quote
  }
  // a brainstorm's comments, started in its editor: where the draft last had the words, meanwhile
  const commenting: DraftCommenting | undefined =
    brainstorm && idea.you.view
      ? {
          onWords: (fileId, words, body) =>
            writes.comment(wordsAnchor(fileId, words) ?? { kind: 'file', file: fileId }, body, false, asWords(words)),
          suggestionOf: wordsSource,
          onSuggest: (fileId, words, replacement, body) =>
            writes.suggest(
              wordsAnchor(fileId, words) ?? { kind: 'text', file: fileId, start: 0, end: 0, quote: words.quote },
              wordsSource(fileId, words),
              replacement,
              body,
              false,
              asWords(words),
            ),
          onWhole: (fileId, block, body) => writes.comment({ kind: 'block', file: fileId, block }, body, false),
        }
      : undefined
  /** Adds suggestions to the draft: committing it makes the version. A brainstorm's text changes at once. */
  const addToDraft = (suggestions: string[]) => {
    void api.acceptSuggestions({ idea: id, suggestions }).then(
      (done) => {
        const said = brainstorm ? (suggestions.length === 1 ? 'Accepted.' : 'Accepted them.') : 'Added to the draft.'
        setNote([said, ...done.skipped.map((s) => `${s.id} stays open: ${s.message}.`)].join(' '))
        void queryClient.invalidateQueries({ queryKey: draftQuery(id).queryKey, exact: true })
      },
      (error: unknown) => setNote(`That didn’t work: ${error instanceof Error ? error.message : String(error)}`),
    )
  }

  // the suggestions in the draft, live, for people who can read it
  const drafted = draft.data
    ? new Set(draft.data.changes.flatMap((c) => (c.change.kind === 'suggestion' ? [c.change.comment] : [])))
    : undefined
  // the file's line: its path, its comments as a whole, and commenting on it (on the latest version,
  // not while comparing), the box opening under it
  const [fileBox, setFileBox] = useState(false)
  const onFile = threads.filter((t) => t.anchor?.kind === 'file' && t.anchor.file === file.id)
  // the images the tree can rename or move, as it shows them (worked out further down, each render)
  const movableImages = useRef<string[]>([])
  // and those it can't, as they weren't uploaded, which a folder's rename leaves where they are
  const leftImages = useRef<Array<{ path: string; reason: string }>>([])
  const files = useFileActions({
    idea: id,
    draft: drafting,
    threads,
    me: me.id,
    nameOf: (user) => people.get(user)?.name ?? 'Someone',
    openDraft: () => setEditing(true),
    showFile: (to) => void navigate({ href: toFile(to) }),
    // an image opened from the tree is what's shown, in place of a page
    shown: path && isImagePath(path) ? path : file.path,
    images: () => movableImages.current,
    notUploaded: () => leftImages.current,
    onNote: setToast,
  })
  // an older version's file the latest doesn't have (deleted since): its text can come back, as a new
  // file in the draft at its path (or beside it, if that's taken); its old comments stay outdated
  const latestFiles = useQuery({ ...filesQuery(id, latest), enabled: older })
  const restorableFile = (fileId: string) =>
    older &&
    idea.you.edit &&
    !!draft.data &&
    !!latestFiles.data &&
    !latestFiles.data.files.some((f) => f.file === fileId)
  const restorable = restorableFile(file.id)
  const restoreFile = async (gone: FileView = file) => {
    const now = draft.data!
    const taken = new Set([...now.files, ...now.deleted].map((f) => f.path.toLowerCase()))
    let to = gone.path
    for (let n = 2; taken.has(to.toLowerCase()); n++) {
      to = gone.path.replace(/(\.[^./]+)?$/, `-${n}$1`)
    }
    try {
      await api.changeDraft({ idea: id, changes: [{ kind: 'create-file', path: to, markdown: gone.source }] })
      await queryClient.invalidateQueries({ queryKey: draftQuery(id).queryKey, exact: true })
      setNote(
        `${to === gone.path ? `Restored ${to}` : `Restored ${gone.path} as ${to}`} in the draft. Its old comments stay outdated.`,
      )
      void navigate({ href: toFile(to) })
    } catch (error) {
      setNote(`That didn’t work: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  // the file's own ⋯, on its line here and on each page of the focus view; and the name box for it
  const [naming, setNaming] = useState<NameBox | null>(null)
  const fileMenu = (fileId: string): RowMenuItem[] | undefined => {
    // an older version's file the latest doesn't have: on its line here and in the focus view alike
    if (restorableFile(fileId)) {
      const gone = views.find((v) => v.view.id === fileId)?.view
      return gone ? [{ label: 'Restore this file', onSelect: () => void restoreFile(gone) }] : undefined
    }
    const actions = files.actions
    if (!actions || !drafting) {
      return undefined
    }
    if (drafting.deleted.some((d) => d.file === fileId)) {
      return [{ label: 'Restore', onSelect: () => actions.onRestore(fileId) }]
    }
    return [
      { label: 'Rename', onSelect: () => setNaming({ kind: 'rename', file: fileId }) },
      {
        label: 'Delete',
        danger: true,
        onSelect: () => actions.onDelete(fileId),
        ...(drafting.files.length <= 1 ? { unavailable: 'An idea keeps at least one file.' } : {}),
      },
    ]
  }
  const fileLine = (
    <>
      <FileLine
        path={draftPath ?? file.path}
        version={version !== latest ? version : undefined}
        count={onFile.filter((t) => !t.resolved).length}
        onComment={idea.you.view && !older && base === null ? () => setFileBox(true) : undefined}
        menu={fileMenu(file.id)}
        // a brainstorm's page is always its editor, with no toolbar of the version's to have it
        onFocusView={
          brainstorm && editing && view !== 'focus'
            ? () => {
                enteredOn.current = draftPath ?? file.path
                void navigate({ href: links.files({ file: draftPath ?? file.path, view: 'focus' }) })
              }
            : undefined
        }
      />
      {fileBox && (
        <div className="file-line-box">
          <CommentBox
            label="Comment on the whole file"
            addToReview={!brainstorm}
            onComment={(body, pending) => writes.comment({ kind: 'file', file: file.id }, body, pending && !brainstorm)}
            onCancel={() => setFileBox(false)}
          />
        </div>
      )}
    </>
  )
  const editor = useEditing({
    idea: id,
    lead: fileLine,
    draft: draft.data,
    open: editing,
    // closing it on a file only the draft has: to the version's first file, as that one isn't in it
    setOpen: (open) => {
      setEditing(open)
      if (!open && onlyInDraft) {
        void navigate({ href: toFile(views[0]!.view.path), replace: true })
      }
    },
    file: file.id,
    shownFile: file,
    viewOf: (fileId) => views.find((f) => f.view.id === fileId)?.view,
    latestFiles: pulled.files,
    threads,
    people,
    me: me.id,
    owner: idea.owner,
    onShowFile: (shown) => {
      const path = (
        draft.data?.files.find((f) => f.file === shown) ?? draft.data?.deleted.find((d) => d.file === shown)
      )?.path
      if (path) {
        void navigate({ href: toFile(path) })
      }
    },
    onNote: setNote,
    onCommitted: (committed) => {
      ours.current.add(committed)
      setNote(brainstorm ? 'Turned into an idea: this is version 1.' : `Committed as v${committed}.`)
    },
    commenting,
    // a version made around the draft overwrote some of it: said here, not as "just came in"
    onOverwritten: (made, name, changes) => {
      ours.current.add(made)
      setToast({
        message: `${name} overwrote ${changes === 1 ? '1 change' : `${changes} changes`} in the draft with version ${made}.`,
        action: { label: 'See it', onAction: () => void navigate({ href: links.files({ v: made, file: path }) }) },
      })
    },
    // discarded, here or by someone else, with Restore while there's something to bring back
    onDiscarded: (name, restore) =>
      setToast({
        message: name ? `${name} discarded the draft.` : 'The draft is discarded.',
        ...(restore ? { action: { label: 'Restore', onAction: restore } } : {}),
      }),
    // someone else committed while you were in the draft: said here, not as "just came in"
    onTheirCommit: (committed, name) => {
      ours.current.add(committed)
      setToast({
        message: `${name} committed version ${committed}. What you type now goes into the next one.`,
        action: { label: 'See it', onAction: () => void navigate({ href: links.files({ v: committed, file: path }) }) },
      })
    },
  })
  const canEdit = idea.you.edit && !older && base === null && !editing && !brainstorm
  useEffect(() => {
    if (onlyInDraft && drafting && !editing) {
      setEditing(true)
    }
    // when the address comes to such a file (or the draft that has it arrives): not as it's closed
  }, [onlyInDraft, drafting !== null, path])
  // the file shown has another path in the draft (renamed, here or by someone else): the address follows
  const renamer = drafting?.changes.find((c) => c.change.kind === 'rename-file' && c.change.file === file.id)?.by.user
  // (only for the file the address names: not one shown in place of a path no file has)
  const named = views.some((f) => f.view.path === path) || !!inDraft
  useEffect(() => {
    if (named) {
      remembered.current = { path, id: file.id }
    }
  })
  // the path the open draft gave this file last: a rename someone makes while it's open is said, not
  // the draft's path as it opens
  const lastDraftPath = useRef<{ file: string; path: string } | null>(null)
  useEffect(() => {
    const before = lastDraftPath.current
    lastDraftPath.current = draftPath ? { file: file.id, path: draftPath } : null
    const renamedNow = !!draftPath && before?.file === file.id && before.path !== draftPath
    // the draft's path while it's open, the version's once it's closed
    const wanted = draftPath ?? file.path
    if (!path || !named || wanted === path) {
      return
    }
    void navigate({ href: toFile(wanted), replace: true })
    if (renamedNow && renamer && renamer !== me.id) {
      setNote(`${people.get(renamer)?.name ?? 'Someone'} renamed this file to ${draftPath}.`)
    }
    // only when the path the draft gives it changes, or the draft's opened or closed
  }, [draftPath, path])
  // an address no file has now: the file that had it before (renamed or moved since), where it is now
  const lost =
    !!path && !older && base === null && !views.some((f) => f.view.path === path) && !inDraft && !isImagePath(path)
  useEffect(() => {
    if (!lost || !path) {
      return
    }
    let gone = false
    api.findFile({ idea: id, path }).then(
      (found) => !gone && void navigate({ href: toFile(found.path), replace: true }),
      () => !gone && setNote(`No file is at ${path}: showing ${views[0]!.view.path}.`),
    )
    return () => {
      gone = true
    }
    // once for each address that's lost
  }, [lost, path])
  // its open comments, on its text and as a whole
  const commentsOn = (fileId: string) =>
    threads.filter(
      (t) => !t.resolved && t.state !== 'outdated' && t.anchor?.kind !== 'idea' && t.anchor?.file === fileId,
    ).length
  const treeFiles: FileTreeFile[] = viewing
    ? [
        ...viewing.files.map((f): FileTreeFile => {
          const inVersion = pulled.files.find((p) => p.file === f.file)
          // renamed and changed is changed (its tooltip says where it was): a rename alone isn't marked
          // everything in a brainstorm is new: nothing to mark
          const state = brainstorm
            ? null
            : f.made
              ? 'new'
              : inVersion && inVersion.content !== f.content
                ? 'changed'
                : f.was
                  ? 'renamed'
                  : null
          return {
            id: f.file,
            path: f.path,
            href: links.files({ file: f.path }),
            state,
            was: f.was,
            comments: commentsOn(f.file),
          }
        }),
        ...viewing.deleted.map((d): FileTreeFile => ({
          id: d.file,
          path: d.path,
          href: links.files({ file: d.path }),
          state: 'deleted',
          comments: commentsOn(d.file),
        })),
      ]
    : pulled.files.map((f): FileTreeFile => {
        const before = baseFiles.data?.files.find((b) => b.file === f.file)
        return {
          id: f.file,
          path: f.path,
          href: base !== null ? links.changes(base, shownV, f.path) : links.files({ v: shownV, file: f.path }),
          state: base !== null && baseFiles.data && before?.hash !== f.hash ? 'changed' : null,
          comments: commentsOn(f.file),
        }
      })

  // the focus view: open while the address says so, and not while comparing; editing can happen in it.
  // Opening it here carries the text into it; its address opened directly shows it at once
  const focusing = view === 'focus' && base === null
  const [focusPhase, setFocusPhase] = useState<FocusPhase | null>(focusing ? 'still' : null)
  // each time it opens is a new one, so leaving and opening again don't share a half-run animation
  const [openings, setOpenings] = useState(0)
  const wasFocusing = useRef(focusing)
  // the file it was opened on from here: leaving on that file is going Back
  const enteredOn = useRef<string | null>(null)
  useEffect(() => {
    if (focusing && !wasFocusing.current) {
      setOpenings((n) => n + 1)
      setFocusPhase('entering')
    } else if (!focusing && wasFocusing.current) {
      setFocusPhase((was) => (was === null ? null : 'leaving'))
    }
    wasFocusing.current = focusing
  }, [focusing])
  // back to the button that opened it, once focus view's gone and the page can be reached again
  const returnFocus = useRef(false)
  useEffect(() => {
    if (focusPhase === null && returnFocus.current) {
      returnFocus.current = false
      window.document.querySelector<HTMLElement>('.doc-toolbar-focus')?.focus()
    }
  }, [focusPhase])
  const threadActions = {
    canComment: idea.you.view && !older,
    canDecide: idea.you.edit && !older,
    // a review is of a version
    addToReview: !brainstorm,
    ...(brainstorm ? { acceptLabel: 'Accept' } : {}),
    onReply: writes.reply,
    onDelete: writes.remove,
    onResolve: writes.resolve,
    onAddToDraft: addToDraft,
    onReject: writes.reject,
  }
  // the idea's images: rows in the tree, each in its folder, and one opened from it in place of a page's
  // text. While the draft's open, those its text shows (new ones marked), and the version's it no longer
  // does, struck through, as committing leaves them out; otherwise the version's. One sync couldn't send
  // (too big, say) is a file of the repository's, so it's a row too, in gray, saying why; one no file's
  // at (a mistyped link) isn't
  const imageList = viewing ? draftImages.data : shownImages.data
  const pageSources = viewing
    ? viewing.files.map((f) => ({ path: f.path, content: f.content }))
    : pulled.files.map((f) => ({ path: f.path, content: f.content }))
  const shownIn = new Map<string, string[]>()
  for (const page of pageSources) {
    for (const image of page.content.includes('![') ? imagePaths(page.path, page.content) : []) {
      shownIn.set(image, [...(shownIn.get(image) ?? []), page.path])
    }
  }
  const imageHref = (to: string) => (viewing ? toFile(to) : links.files({ v: shownV, file: to }))
  // the paths the draft's pages show images at, whether or not it's open: the tree acts on the draft
  const draftShown = new Set(
    (drafting?.files ?? []).flatMap((f) => (f.content.includes('![') ? imagePaths(f.path, f.content) : [])),
  )
  // one the draft renamed is staged at its new path: the version's, at its old, is the same image
  const renamedFrom = new Set(
    viewing ? (imageList?.images ?? []).flatMap((image) => ('was' in image && image.was ? [image.was] : [])) : [],
  )
  const imageRows: FileTreeFile[] = (imageList?.images ?? []).filter(isListedFile).flatMap((image): FileTreeFile[] => {
    const used = shownIn.has(image.path)
    if (!isStored(image)) {
      // the draft's text no longer shows it: committing leaves it out, and there's nothing here to lose
      return viewing && !used
        ? []
        : [
            {
              id: `image:${image.path}`,
              path: image.path,
              href: imageHref(image.path),
              image: true,
              fixed: true,
              notUploaded: image.reason,
            },
          ]
    }
    const staged = 'staged' in image && image.staged === true
    // uploaded into the draft and not shown by it: committing leaves it out, so it isn't listed; nor
    // is the version's copy of one the draft renamed, at its old path
    if (viewing && !used && (staged || renamedFrom.has(image.path))) {
      return []
    }
    const was = staged && image.was ? image.was : null
    const state = !viewing ? null : was ? 'renamed' : staged ? 'new' : used ? null : 'deleted'
    // one no page shows goes with the commit: there's nothing to do to it from here. With the draft
    // closed that's the draft's pages, not the version's, as a rename goes into the draft
    const leaving = state === 'deleted' || (!viewing && drafting !== null && !draftShown.has(image.path))
    return [
      {
        id: `image:${image.path}`,
        path: image.path,
        href: imageHref(image.path),
        state,
        was,
        image: true,
        ...(leaving ? { fixed: true } : {}),
      },
    ]
  })
  // what a folder's rename takes with its pages: the draft's images where the draft has them, whether or
  // not it's open, as the rename goes into the draft (the version's paths can be out of date there)
  movableImages.current = viewing
    ? imageRows.filter((row) => !row.fixed).map((row) => row.path)
    : drafting
      ? (() => {
          const listed = (draftImages.data?.images ?? []).filter(isStored)
          const away = new Set(listed.flatMap((i) => ('was' in i && i.was ? [i.was] : [])))
          return listed
            .filter((i) => draftShown.has(i.path) && !(!('staged' in i && i.staged) && away.has(i.path)))
            .map((i) => i.path)
        })()
      : []
  leftImages.current = (draftImages.data?.images ?? []).flatMap((i) =>
    !isStored(i) && isListedFile(i) && draftShown.has(i.path) ? [{ path: i.path, reason: i.reason }] : [],
  )
  const openedImage =
    path && isImagePath(path) ? imageList?.images.find((i) => isListedFile(i) && i.path === path) : undefined
  const pagesShowing = (image: string) => (shownIn.get(image) ?? []).map((p) => ({ path: p, href: imageHref(p) }))

  // the focus view's pages: while the draft's in use, its files as the Files tree has them (new ones
  // too, renamed ones at their new paths, deleted ones marked), else the version's
  const stateOf = new Map(treeFiles.map((f) => [f.id, f.state ?? null]))
  const wasOf = new Map(treeFiles.map((f) => [f.id, f.was ?? null]))
  const focusViews = viewing
    ? [
        ...views.flatMap((v) => {
          const now =
            viewing.files.find((f) => f.file === v.view.id) ?? viewing.deleted.find((d) => d.file === v.view.id)
          return now
            ? [{ ...v, path: now.path, state: stateOf.get(v.view.id) ?? null, was: wasOf.get(v.view.id) ?? null }]
            : []
        }),
        ...viewing.files
          .filter((f) => !views.some((v) => v.view.id === f.file))
          .map((f) => ({
            view: { id: f.file, path: f.path, source: f.content, unitIds: f.units.map((u) => u.id) },
            titles: new Map<string, string>(),
            path: f.path,
            state: 'new' as const,
          })),
      ]
    : views.map((v) => ({ ...v, path: v.view.path, state: null }))
  const draftChanges = draft.data?.changes ?? []
  const drafters = [...new Set(draftChanges.map((c) => people.get(c.by.user)?.name ?? 'someone'))]
  // editors have the draft itself; everyone else, the idea's word for it
  const uncommitted = brainstorm ? false : canEdit && draft.data ? draftChanges.length > 0 : idea.uncommitted

  return (
    <>
      <IdeaPage
        opened={opened}
        // while the focus view's open, editing is in it: the page beneath doesn't open the file twice
        editing={focusPhase ? null : editor}
        files={{
          files: [...treeFiles, ...imageRows],
          current: openedImage ? path! : (treeFiles.find((f) => f.id === file.id)?.path ?? file.path),
          closed: closedFolders,
          onClosedChange: setClosedFolders,
          ...(files.actions ? { actions: files.actions } : {}),
        }}
        source={file.source}
        compare={base !== null && baseFiles.data ? { base, source: baseFile?.content ?? '' } : null}
        images={images}
        shownInstead={
          openedImage ? (
            <ImageFile
              image={openedImage}
              usedBy={pagesShowing(openedImage.path)}
              // uploaded into the draft, not only renamed in it (the same picture, at a new path)
              staged={
                'staged' in openedImage && openedImage.staged === true && !('was' in openedImage && openedImage.was)
              }
            />
          ) : path && isImagePath(path) ? (
            <p className="idea-image-missing">{imageList ? `No image is at ${path}.` : 'Opening…'}</p>
          ) : undefined
        }
        showSource={showSource}
        banner={
          <>
            <DocToolbar
              path={file.path}
              file={fileLine}
              version={version}
              latest={latest}
              compare={base !== null ? { base, stopHref: links.files({ v: shownV, file: path }) } : null}
              compareWith={[...idea.versions]
                .reverse()
                .filter((n) => n.number !== version)
                .map((n) => ({ version: n.number, href: links.changes(n.number, shownV, path) }))}
              onCompare={(href) => void navigate({ href })}
              range={{
                versions: [...idea.versions].reverse().map((n) => n.number),
                onRange: (v, b) => {
                  const at = v === latest ? undefined : v
                  void navigate({ href: b === null ? links.files({ v: at, file: path }) : links.changes(b, at, path) })
                },
              }}
              source={showSource}
              onSource={setShowSource}
              edit={
                canEdit
                  ? {
                      label: draftChanges.length > 0 ? 'Open the draft' : 'Edit',
                      disabled: !draft.data,
                      onEdit: () => setEditing(true),
                    }
                  : null
              }
              onFocusView={
                base === null && !editing
                  ? () => {
                      enteredOn.current = file.path
                      void navigate({ href: links.files({ v: shownV, file: file.path, view: 'focus' }) })
                    }
                  : undefined
              }
            />
            {base === null && !older && !editing && uncommitted ? (
              <p className="idea-edit-start">This idea has uncommitted changes.</p>
            ) : base === null && older ? (
              <VersionBanner
                kind="older"
                version={version}
                latest={latest}
                by={by}
                at={at}
                latestHref={links.files({ file: path })}
                changesHref={links.changes(version, undefined, path)}
                onRestore={restorable ? () => void restoreFile() : undefined}
              />
            ) : null}
          </>
        }
        versions={{
          versions: [...idea.versions].reverse().map((n) => ({
            number: n.number,
            by: actorOf(n.by, people),
            authors: n.authors.map((a) => personOf(a, people)),
            at: n.createdAt,
            how: n.how,
            steps: n.steps,
          })),
          viewing: version,
          latest,
          base,
          viewHref: (n) => links.files({ v: n === latest ? undefined : n, file: path }),
          compareHref: (b) => links.changes(b, shownV, path),
          // the draft, for those who can edit: what the next version will be
          draft:
            idea.you.edit && draft.data && draftChanges.length > 0
              ? {
                  on: draft.data.version,
                  changes: draftChanges.length,
                  by: drafters,
                  onOpen: canEdit ? () => setEditing(true) : undefined,
                }
              : undefined,
        }}
        comments={threads.flatMap((thread) => {
          // a brainstorm has no overview: its comments on it as a whole head the column, with the file's
          const where = brainstorm && thread.anchor?.kind === 'idea' ? { kind: 'file' as const } : place(thread, file)
          return where
            ? [
                {
                  info: commentInfo(thread, people, titles, drafted),
                  place: where,
                  pending: thread.id.startsWith('pending-'),
                },
              ]
            : []
        })}
        // comments go on the latest version only, and so do decisions on suggestions
        canComment={idea.you.view && !older}
        canDecide={idea.you.edit && !older}
        addToReview={!brainstorm}
        {...(brainstorm ? { acceptLabel: 'Accept' } : {})}
        brainstorm={
          brainstorm
            ? { onComment: idea.you.view ? (body) => writes.comment({ kind: 'idea' }, body, false) : undefined }
            : undefined
        }
        onComment={(selection, body, pending) => commentIn(file, selection, body, pending)}
        suggestionOf={suggestionOf}
        onSuggest={(selection, replacement, body, pending) => suggestIn(file, selection, replacement, body, pending)}
        onAddToDraft={addToDraft}
        onReject={writes.reject}
        onSectionComment={(heading, body, pending) => {
          const section = sectionAt(file.source, file.unitIds, heading)
          if (section) {
            writes.comment({ kind: 'section', file: file.id, section }, body, pending)
          }
        }}
        onBlockComment={(start, body, pending) => {
          const block = blockAt(file.source, file.unitIds, start)
          if (block) {
            writes.comment({ kind: 'block', file: file.id, block }, body, pending)
          }
        }}
        onReply={writes.reply}
        onDelete={writes.remove}
        onResolve={writes.resolve}
        onViewInVersion={(n) => void navigate({ href: links.files({ v: n, file: path }) })}
      />
      {focusPhase && (
        <FocusView
          key={openings}
          title={idea.title}
          version={
            brainstorm ? (
              <StatusPill {...statusOf(idea.status)} brainstorm />
            ) : (
              <>
                v{version}
                {' · '}
                <RelativeTime at={at} />
              </>
            )
          }
          // the draft's images on the draft's pages, while it's open; the version's otherwise
          images={(path) => ({
            image: imageResolver(path, viewing ? draftImages.data : shownImages.data),
            external: shownImages.data?.externalImages ?? 'click',
          })}
          pages={focusViews.map(({ view: at, titles: named, state, path: shownPath }, i) => ({
            id: at.id,
            path: shownPath,
            source: at.source,
            state,
            // its open threads, in the version being read; a brainstorm's on it as a whole with the first file's
            comments: threads.flatMap((thread) => {
              const onIdea = brainstorm && thread.anchor?.kind === 'idea'
              const where = onIdea ? (i === 0 ? { kind: 'file' as const } : null) : place(thread, at)
              const info = where && where.kind !== 'outdated' ? commentInfo(thread, people, named, drafted) : null
              return where && info && !info.resolved
                ? [{ info, place: where, pending: thread.id.startsWith('pending-') }]
                : []
            }),
          }))}
          file={draftPath ?? file.path}
          phase={focusPhase}
          onExit={(leaving) => {
            if (enteredOn.current === leaving) {
              window.history.back()
            } else {
              void navigate({ href: links.files({ v: shownV, file: leaving }), replace: true })
            }
            enteredOn.current = null
          }}
          onOpened={() => setFocusPhase((was) => (was === 'entering' ? 'open' : was))}
          onLeft={() => {
            setFocusPhase(null)
            returnFocus.current = true
          }}
          actions={threadActions}
          suggestionOf={(page, selection) => {
            const at = views.find((f) => f.view.id === page)?.view
            return at ? suggestionIn(at, selection) : null
          }}
          onComment={(page, selection, body, pending) => {
            const at = views.find((f) => f.view.id === page)?.view
            if (at) {
              commentIn(at, selection, body, pending)
            }
          }}
          onSuggest={(page, selection, replacement, body, pending) => {
            const at = views.find((f) => f.view.id === page)?.view
            if (at) {
              suggestIn(at, selection, replacement, body, pending)
            }
          }}
          onFileComment={(page, body, pending) =>
            writes.comment({ kind: 'file', file: page }, body, pending && !brainstorm)
          }
          {...(files.actions ? { onNewFile: () => setNaming({ kind: 'create', folder: '' }) } : {})}
          fileMenu={fileMenu}
          // the draft, for those who can edit the latest version: every sheet at once
          {...(idea.you.edit && !older
            ? {
                editing: {
                  label: draftChanges.length > 0 ? 'Open the draft' : 'Edit',
                  disabled: !draft.data,
                  onEdit: () => setEditing(true),
                  open: editor
                    ? {
                        label: editor.label,
                        people: editor.people,
                        sheet: editor.sheet,
                        actions: editor.actions,
                        close: editor.close,
                      }
                    : null,
                },
              }
            : {})}
        />
      )}
      {/* the editor's words and actions, in the idea's bar while it's open (in focus view, its own) */}
      {!focusPhase && editor?.bar}
      {files.dialog}
      {files.actions && (
        <FileNameDialog box={naming} files={treeFiles} actions={files.actions} onClose={() => setNaming(null)} />
      )}
      <Toast message={toast?.message ?? null} action={toast?.action} onDismiss={() => setNote(null)} />
    </>
  )
}
