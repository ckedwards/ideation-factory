// A box for writing Markdown that reads as it will look: bold is bold, a list is a list. GitHub's box
// around it (a toolbar on top, the text, the buttons at the foot), its shortcuts, and Markdown typed by
// hand still works. View Markdown source, at the end of the toolbar, shows the source in the plain box, and
// that choice is remembered in this browser.
//
// It takes Markdown and gives Markdown, as TextArea does, so it goes where a TextArea went. The rich
// side loads as a chunk of its own. Until it's loaded and drawn, the text stands in as a comment shows
// it (MarkdownView, the same styles), so nothing moves when the editor takes its place.
//
// Flavors: full (comments, replies, summaries), and inline for a suggested edit's replacement (marks
// and links, no blocks).
import { blocksOfSource, type EditorBlock, markdownTree, type MovedWords, parseMarkdown } from '@ideaf/core'
import {
  type CSSProperties,
  lazy,
  type ReactNode,
  type Ref,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useImperativeHandle,
} from 'react'
import { TextArea } from '../controls/TextArea.tsx'
import { MarkdownView } from '../document/MarkdownView.tsx'
import type { ExternalImages, ImageMedia } from '../document/MarkdownImage.tsx'
import type { Node } from '@milkdown/kit/prose/model'
import type { LiveDoc } from './live.ts'
import type { UploadOptions } from './uploads.ts'
import type {
  Action,
  Flavor,
  PageMark,
  RichEditor,
  RichOptions,
  Selection,
  TableOp,
  WholeBlockAt,
  WordsAt,
} from './milkdown.ts'
import { type PlainEdit, plainEdit, plainHeading, plainLink, plainShortcut, plainTable } from './plain.ts'
import { ContextMenu, type ContextMenuAt } from './ContextMenu.tsx'
import { EditorOwner } from './owner.ts'
import { Toolbar } from './Toolbar.tsx'
// the text is drawn as a comment is: the same prose styles
import '../document/MarkdownView.css'
import './MarkdownEditor.css'

const RichSurface = lazy(() => import('./RichSurface.tsx'))

/** Fetches the rich side ahead of need (when a page is idle), so a box opens rich. */
export function preloadMarkdownEditor(): void {
  void import('./RichSurface.tsx')
}

export interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  /** For screen readers: what the box is ("Reply"). */
  label: string
  placeholder?: string
  flavor?: Flavor
  /** ⌘↵ (Ctrl+↵): send it. */
  onSubmit?: () => void
  /** Esc: give up. */
  onCancel?: () => void
  autoFocus?: boolean
  /** Its height at rest, in lines; it grows as it fills. */
  rows?: number
  /** Inside the box, under the text: its buttons. */
  footer?: ReactNode
  /**
   * The most Markdown it takes, in characters. Near it, the box counts them (the Markdown, which can
   * be longer than what shows); past it, the count is marked, and the page doesn't send it.
   */
  limit?: number
  /**
   * `focus`: the toolbar shows only while focus is in the box (its text, its toolbar or one of its
   * menus), where a form has two boxes together; by default it always shows.
   */
  toolbar?: 'always' | 'focus'
  /**
   * A page's: the draft's file as last saved, its Markdown and the ID of each of its blocks (core's
   * units), in order. The page opens with them; once saved again, new blocks take their IDs from it,
   * and the Markdown side counts what's changed from it. A new object only when it's saved again.
   */
  saved?: { source: string; ids: string[] }
  /**
   * A page's comments, marked on their text as the document marks them, from where the draft has
   * them; they stay on their words as typing moves them. A new array only when they've moved.
   */
  comments?: PageMark[]
  /** A page's: the comment whose card is open, its mark lit. */
  activeComment?: string | null
  /** A page's: a comment's mark clicked. */
  onComment?: (id: string) => void
  /** A page's: under its toolbar, before the text (the file's name). */
  lead?: ReactNode
  /** A page's, at the right of its toolbar: how saving is going ("Saved"). */
  status?: ReactNode
  /**
   * A page's, in a live draft: the file as the idea's actor has it (live.ts). The rich side shows it and
   * sends what's typed as it's typed; the Markdown side is the page's to save, block by block.
   */
  live?: LiveDoc
  /**
   * A page's: what each image's address shows (the idea's images), drawn as the page draws it; the
   * site's rule for other sites' images; and Replace, on a selected image (docs: Image uploads).
   */
  image?: ((url: string) => ImageMedia) | undefined
  externalImages?: ExternalImages | undefined
  onReplaceImage?: RichOptions['onReplaceImage']
  /** A page's: uploading an image pasted, dropped or picked (uploads.ts), and the site's limit on one. */
  onUploadImage?: UploadOptions['onUploadImage']
  maxImageBytes?: number | undefined
  /** Nothing can be typed (edit access gone): the text stays, to read and copy. */
  readOnly?: boolean
  /** Before switching to the Markdown side (true) or back: false keeps it where it is. */
  onSwitch?: (markdown: boolean) => boolean | Promise<boolean>
  /** Which side is showing, each time it changes (and once, at first). */
  onSide?: (markdown: boolean) => void
  /** A page's: its blocks and the words moved between them, read when it's saved. */
  ref?: Ref<MarkdownEditorHandle>
  className?: string
}

/** What a page reads from its editor when it saves to the draft. */
export interface MarkdownEditorHandle {
  /** Each of the draft's blocks on screen, with its identity (null for new text) and its Markdown now. */
  blocks: () => EditorBlock[]
  /** Words moved from one block into another since this was last asked. */
  movedWords: () => MovedWords[]
  /** Another document of this page as the file it writes, with its blocks' IDs (a live draft's, as last confirmed); null on the Markdown side. */
  fileOf: (doc: Node) => { source: string; ids: Array<string | null> } | null
  /** Where a selection on the page is, for a comment on it; null on the Markdown side, or outside a block. */
  wordsAt: (range: Range) => WordsAt | null
  /** The table or diagram an element of the page is in, for the button beside it; null on the Markdown side. */
  wholeBlockAt: (element: Element) => WholeBlockAt | null
}

const STORED = 'ideaf:editor:markdown'
const NOWHERE: Selection = {
  active: new Set(),
  inTable: false,
  link: null,
  text: '',
  heading: 0,
  tableOff: new Set(),
  range: false,
  disabled: new Set(),
  why: {},
}

/** The switch to the source view, remembered in this browser (not the account). */
function useMarkdownSwitch(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORED) === '1'
    } catch {
      return false
    }
  })
  const set = useCallback((next: boolean) => {
    setOn(next)
    try {
      if (next) {
        localStorage.setItem(STORED, '1')
      } else {
        localStorage.removeItem(STORED)
      }
    } catch {
      // not kept: it's still switched for now
    }
  }, [])
  return [on, set]
}

export function MarkdownEditor(props: MarkdownEditorProps) {
  const flavor = props.flavor ?? 'full'
  const [markdown, setMarkdown] = useMarkdownSwitch()
  const [rich, setRich] = useState<RichEditor | null>(null)
  const [selection, setSelection] = useState<Selection>(NOWHERE)
  // the link box: open, and what its fields start as (the selected text, and the link it's in)
  // where it opens: under the selected text on the rich side, under the Link button on the Markdown side
  const [linking, setLinking] = useState<{ text: string; href: string | null; at: DOMRect | null } | null>(null)
  // the editor's right-click menu: where, and what it's on
  const [context, setContext] = useState<ContextMenuAt | null>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  // the Image button's file chooser
  const picker = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  // this editor's popups are tagged with it (owner.ts)
  const owner = useId()
  const linkingNow = useRef(false)
  linkingNow.current = linking !== null
  // focus in this editor's toolbar or one of its popups: the caret stays marked; back in the text, or
  // away from the editor, it's the browser's own again
  useEffect(() => {
    if (!rich) {
      return
    }
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Element | null
      // back in the text: the mark hides itself (an update now would undo the press placing the caret)
      if (!target || linkingNow.current || rich.dom().contains(target)) {
        return
      }
      const bar = root.current?.querySelector('.md-editor-bar')
      const ours = Boolean(bar?.contains(target) || target.closest(`[data-editor-popup="${CSS.escape(owner)}"]`))
      rich.hold(ours ? 'selection' : false)
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [rich, owner])
  // where a form has two boxes together, only the one in use shows its toolbar
  const [engaged, setEngaged] = useState(Boolean(props.autoFocus))
  const toolbarOnFocus = props.toolbar === 'focus'
  useEffect(() => {
    if (!toolbarOnFocus) {
      return
    }
    const onFocus = (event: FocusEvent) => {
      const target = event.target as Element | null
      setEngaged(
        Boolean(
          target && (root.current?.contains(target) || target.closest(`[data-editor-popup="${CSS.escape(owner)}"]`)),
        ),
      )
    }
    document.addEventListener('focusin', onFocus)
    return () => document.removeEventListener('focusin', onFocus)
  }, [toolbarOnFocus, owner])
  // focus follows the switch to the other side
  const moved = useRef(false)
  // the plain box is what's typed in on the Markdown side, and while the rich side loads
  const plain = markdown || !rich

  // a page's draft as last saved: what's changed is counted from it
  const savedBlocks = () => {
    const { source, ids } = props.saved ?? { source: props.value, ids: [] }
    return parseMarkdown(source).units.map((u, i) => ({
      id: ids[i]!,
      source: source.slice(u.start, u.end),
      kind: u.kind,
    }))
  }
  // saved again while typing went on: new blocks take their IDs from it, matched by their text (with
  // the same text, the editor's own load does it)
  useEffect(() => {
    if (rich && !props.live && props.saved && props.saved.source !== props.value) {
      rich.adopt(savedBlocks())
    }
    // only when it's saved, not as the text changes
  }, [props.saved, rich])
  useEffect(() => {
    rich?.markComments(props.comments ?? [])
  }, [props.comments, rich])
  useEffect(() => {
    rich?.activeComment(props.activeComment ?? null)
  }, [props.activeComment, rich])
  useImperativeHandle(
    props.ref,
    () => ({
      // the Markdown side has no identities: its blocks are matched to the draft's by their text
      blocks: () => (plain ? blocksOfSource(savedBlocks(), props.value) : (rich?.blocks() ?? savedBlocks())),
      movedWords: () => (plain ? [] : (rich?.movedWords() ?? [])),
      fileOf: (doc) => (plain || !rich ? null : rich.fileOf(doc)),
      wordsAt: (range) => (plain || !rich ? null : rich.wordsAt(range)),
      wholeBlockAt: (element) => (plain || !rich ? null : rich.wholeBlockAt(element)),
    }),
    [plain, rich, props.value],
  )

  const editPlain = (action: Action | ((value: string, start: number, end: number) => PlainEdit)) => {
    const box = textarea.current
    if (!box) {
      return
    }
    const edit =
      typeof action === 'function'
        ? action(box.value, box.selectionStart, box.selectionEnd)
        : plainEdit(action, box.value, box.selectionStart, box.selectionEnd)
    box.focus()
    box.setSelectionRange(edit.start, edit.end)
    // typed in, so the box's own undo takes it back; setRangeText where that isn't supported
    if (!document.execCommand('insertText', false, edit.text)) {
      box.setRangeText(edit.text, edit.start, edit.end)
      props.onChange(box.value)
    }
    box.setSelectionRange(...edit.select)
  }

  // focus back to the text once a popup closes. When focus went away by itself (a press in the text or
  // on a button, Tab), it's left where it went: pulling it back to the text would put the old caret
  // back under a press. Only when it went nowhere (Tab past the box's last button) does it come back.
  const refocus = (away = false) => {
    const back = () => (plain ? textarea.current?.focus() : rich?.focus())
    if (!away) {
      back()
      return
    }
    setTimeout(() => {
      if (!document.activeElement || document.activeElement === document.body) {
        back()
      }
    })
  }

  const openLink = () => {
    if (plain) {
      const box = textarea.current
      setLinking({ text: box ? box.value.slice(box.selectionStart, box.selectionEnd) : '', href: null, at: null })
    } else if (!selection.disabled.has('link')) {
      setLinking({ text: selection.text, href: selection.link, at: rich?.selectionRect() ?? null })
      // the text the link goes on stays marked while focus is in the box
      rich?.hold('link')
    }
  }

  const act = (action: Action) => {
    if (!plain && selection.disabled.has(action)) {
      return
    }
    if (action === 'link') {
      openLink()
    } else if (action === 'image') {
      // the file chooser; what's picked uploads on the rich side
      if (!plain) {
        picker.current?.click()
      }
    } else if (plain && (action === 'undo' || action === 'redo')) {
      // the box's own history
      textarea.current?.focus()
      document.execCommand(action)
    } else if (plain) {
      editPlain(action)
    } else if (action !== 'table' && action !== 'heading') {
      rich?.run(action)
    }
  }

  const switchTo = (on: boolean) => {
    const go = () => {
      moved.current = true
      setMarkdown(on)
      setSelection(NOWHERE)
    }
    if (!props.onSwitch) {
      go()
      return
    }
    void Promise.resolve(props.onSwitch(on)).then((ok) => {
      if (ok) {
        go()
      }
    })
  }
  const onSide = props.onSide
  useEffect(() => {
    onSide?.(markdown)
  }, [markdown, onSide])
  useEffect(() => {
    rich?.setEditable(!props.readOnly)
  }, [rich, props.readOnly])
  useEffect(() => {
    if (moved.current && markdown) {
      moved.current = false
      textarea.current?.focus()
    }
  }, [markdown])
  // the rich side takes focus once it's drawn (not before: it's hidden until then)
  const focusWhenReady = useRef(Boolean(props.autoFocus))
  useEffect(() => {
    if ((moved.current || focusWhenReady.current) && rich && !markdown) {
      moved.current = false
      focusWhenReady.current = false
      rich.focus()
    }
  }, [rich, markdown])

  // the source box is as tall as its text, as the rich side is (its rows are the least it shows)
  useLayoutEffect(() => {
    const box = textarea.current
    if (!box) {
      return
    }
    const fit = () => {
      box.style.height = 'auto'
      box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`
    }
    fit()
    // and again when it's narrower or wider, and the text wraps anew
    let width = box.clientWidth
    const resized = new ResizeObserver(() => {
      if (box.clientWidth !== width) {
        width = box.clientWidth
        fit()
      }
    })
    resized.observe(box)
    return () => resized.disconnect()
  }, [props.value, plain])

  const box = (
    <TextArea
      ref={textarea}
      className="md-editor-source"
      value={props.value}
      onChange={props.onChange}
      readOnly={props.readOnly}
      rows={props.rows ?? 3}
      aria-label={props.label}
      {...(props.placeholder ? { placeholder: props.placeholder } : {})}
      {...(props.autoFocus ? { autoFocus: true } : {})}
      {...(props.onSubmit ? { onSubmit: props.onSubmit } : {})}
      {...(props.onCancel ? { onCancel: props.onCancel } : {})}
      onKeyDown={(event) => {
        // ⌘⌥0 to ⌘⌥6: text, or a heading of that level
        const level = /^Digit([0-6])$/.exec(event.code)?.[1]
        if (flavor === 'full' && level && (event.metaKey || event.ctrlKey) && event.altKey && !event.shiftKey) {
          event.preventDefault()
          editPlain((value, start, end) => plainHeading(value, start, end, Number(level)))
          return
        }
        const action = plainShortcut(event)
        if (action && (flavor === 'full' || ['bold', 'italic', 'strike', 'code', 'link'].includes(action))) {
          event.preventDefault()
          if (action === 'link') {
            openLink()
          } else {
            editPlain(action)
          }
        }
      }}
    />
  )

  const standIn = (
    <StandIn
      value={props.value}
      placeholder={props.placeholder}
      page={flavor === 'page'}
      image={props.image}
      externalImages={props.externalImages}
    />
  )
  // counted from nine tenths of the limit
  const counted = props.limit !== undefined && props.value.length >= props.limit * 0.9
  const over = props.limit !== undefined && props.value.length > props.limit

  return (
    <div
      ref={root}
      className={['md-editor', `is-${flavor}`, toolbarOnFocus && !engaged && 'is-resting', props.className]
        .filter(Boolean)
        .join(' ')}
      style={{ '--md-editor-rows': props.rows ?? 3 } as CSSProperties}
    >
      <EditorOwner.Provider value={owner}>
        <Toolbar
          flavor={flavor}
          {...(props.status !== undefined ? { status: props.status } : {})}
          active={plain ? NOWHERE.active : selection.active}
          disabled={plain ? NOWHERE.disabled : selection.disabled}
          why={plain ? {} : selection.why}
          inTable={!plain && selection.inTable}
          markdown={markdown}
          onMarkdown={switchTo}
          images={Boolean(props.onUploadImage) && !plain}
          onAction={act}
          heading={plain ? null : selection.heading}
          onHeading={(level) => {
            if (plain) {
              editPlain((value, start, end) => plainHeading(value, start, end, level))
            } else if (!selection.disabled.has('heading')) {
              rich?.heading(level)
            }
          }}
          onInsertTable={(columns, rows) =>
            plain
              ? editPlain((value, start, end) => plainTable(value, start, end, columns, rows))
              : rich?.insertTable(columns, rows)
          }
          tableOff={plain ? NOWHERE.tableOff : selection.tableOff}
          onTable={(op: TableOp) => rich?.table(op)}
          onRefocus={refocus}
          link={{
            open: linking !== null,
            text: linking?.text ?? '',
            href: linking?.href ?? null,
            at: linking?.at ?? null,
            onOpen: (open, away) => {
              if (open) {
                openLink()
                return
              }
              setLinking(null)
              refocus(away)
            },
            onApply: (href, text) => {
              setLinking(null)
              rich?.hold(false)
              if (plain) {
                if (href !== null) {
                  editPlain((value, start, end) => plainLink(value, start, end, text, href))
                }
              } else {
                rich?.link(href, text)
              }
            },
          }}
        />
        {props.lead}
        {markdown ? (
          box
        ) : (
          <Suspense fallback={standIn}>
            {!rich && standIn}
            <RichSurface
              hidden={!rich}
              value={props.value}
              ids={props.saved && props.saved.source === props.value ? props.saved.ids : undefined}
              onChange={props.onChange}
              flavor={flavor}
              label={props.label}
              placeholder={props.placeholder}
              onSubmit={props.onSubmit}
              onCancel={props.onCancel}
              onLink={openLink}
              onContextMenu={(at, here) => setContext({ ...at, ...here })}
              onComment={props.onComment}
              onSelection={setSelection}
              onReady={setRich}
              live={props.live}
              image={props.image}
              externalImages={props.externalImages}
              onReplaceImage={props.onReplaceImage}
              onUploadImage={props.onUploadImage}
              maxImageBytes={props.maxImageBytes}
            />
          </Suspense>
        )}
        {props.onUploadImage && (
          <input
            ref={picker}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml"
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])]
              event.currentTarget.value = ''
              if (files.length > 0) {
                rich?.addImages(files)
              }
            }}
          />
        )}
        <ContextMenu
          at={context}
          onClose={() => {
            setContext(null)
            rich?.focus()
          }}
          tableOff={selection.tableOff}
          onTable={(op) => rich?.table(op)}
          // once the menu has closed and given focus back
          onEditLink={() => setTimeout(openLink)}
          onRemoveLink={() => rich?.link(null)}
          onSource={() => switchTo(true)}
        />
      </EditorOwner.Provider>
      {(props.footer || counted) && (
        <div className="md-editor-foot">
          {counted && (
            <span className={`md-editor-count${over ? ' is-over' : ''}`} aria-live="polite">
              {props.value.length.toLocaleString('en-US')} of {props.limit!.toLocaleString('en-US')} characters of
              Markdown
            </span>
          )}
          {props.footer}
        </div>
      )}
    </div>
  )
}

/** Until the rich side is drawn: the text as it will look, not to be typed in yet. */
function StandIn({
  value,
  placeholder,
  page,
  image,
  externalImages,
}: {
  value: string
  placeholder?: string | undefined
  page: boolean
  image?: ((url: string) => ImageMedia) | undefined
  externalImages?: ExternalImages | undefined
}) {
  return (
    <div className="md-editor-standin" aria-hidden="true">
      {value.trim() ? (
        <MarkdownView
          tree={markdownTree(value)}
          variant={page ? 'document' : 'compact'}
          {...(image ? { image } : {})}
          {...(externalImages ? { externalImages } : {})}
        />
      ) : (
        <p className="md-editor-standin-placeholder">{placeholder}</p>
      )}
    </div>
  )
}
