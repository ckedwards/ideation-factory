// Uploading images from the page editor (docs: Image uploads, Three ways in; While it uploads): pasted,
// dropped, or picked with the Image button. Each file is checked first (its type, from its bytes, and
// its size against the site's limit), so one that would be refused is refused at once. While it goes up,
// a placeholder is drawn where it will be, over the text, never in it: a decoration, mapped through
// everyone's typing, so nobody else sees a half-made thing and nothing half-made is ever saved. Once
// it's up, the image goes in as one change, a paragraph of its own. A failure takes the placeholder's
// place with why, Dismiss, and Try again where trying again could work; an image over the limit can be
// shrunk to fit here, in the browser, so resizing stays off the server (decided, Nov 28).
import type { Schema } from '@milkdown/kit/prose/model'
import { type EditorState, Plugin, PluginKey } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet, type EditorView } from '@milkdown/kit/prose/view'
import { IMAGE_TYPE_LIST, readImage } from '@ideaf/core'
import { formatBytes } from '../document/MarkdownImage.tsx'

export interface UploadOptions {
  /**
   * Sends a file up (the page's to do: where, with whose access), reporting progress as a fraction,
   * and gives back how the page links to it (`images/flow.png`). `name` is null for a pasted image,
   * which takes the page's name. Throws an UploadRefused for a reason about the file, anything else
   * for the connection.
   */
  onUploadImage?:
    | ((
        file: File,
        how: { name: string | null; progress: (fraction: number) => void; signal: AbortSignal },
      ) => Promise<{
        link: string
      }>)
    | undefined
  /** The site's limit on one image, in bytes: a bigger one is refused here, before it's sent. */
  maxImageBytes?: number | undefined
}

/**
 * The server refused the file for something about it (its size, its type): said as it is, no Try
 * again. Known by its name, so a page can throw one without loading the editor to make it.
 */
export class UploadRefused extends Error {
  override name = 'UploadRefused'
}
const refused = (error: unknown): error is Error => error instanceof Error && error.name === 'UploadRefused'

const key = new PluginKey<DecorationSet>('ideaf-uploads')
type Meta = { add: Decoration[] } | { remove: string }

/** The uploads of one editor: its plugin, and starting some. */
export function createUploads(options: () => UploadOptions) {
  const controllers = new Map<string, AbortController>()
  let count = 0

  const plugin = new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => {
        let next = set.map(tr.mapping, tr.doc)
        const meta = tr.getMeta(key) as Meta | undefined
        if (meta && 'add' in meta) {
          next = next.add(tr.doc, meta.add)
        } else if (meta && 'remove' in meta) {
          next = next.remove(next.find(undefined, undefined, (spec) => spec['id'] === meta.remove))
        }
        return next
      },
    },
    props: {
      decorations: (state) => key.getState(state),
      handlePaste: (view, event) => {
        const files = imageFiles(event.clipboardData)
        if (files.length === 0 || !options().onUploadImage) {
          return false
        }
        event.preventDefault()
        // a pasted image has no name of its own (browsers call it image.png): it takes the page's
        start(view, files, blockAfter(view.state, view.state.selection.from), true)
        return true
      },
      handleDrop: (view, event) => {
        const files = imageFiles((event as DragEvent).dataTransfer)
        if (files.length === 0 || !options().onUploadImage) {
          return false
        }
        event.preventDefault()
        const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY })
        start(view, files, blockAfter(view.state, at?.pos ?? view.state.selection.from), false)
        return true
      },
    },
    view: () => ({
      destroy: () => {
        // closing the editor mid-upload abandons it
        for (const controller of controllers.values()) {
          controller.abort()
        }
        controllers.clear()
      },
    }),
  })

  /** Uploads files to go in, in order, each a paragraph of its own, at a position between blocks. */
  function start(view: EditorView, files: File[], pos: number, pasted: boolean) {
    const items = files.map((file, i) => ({ id: `upload-${++count}`, file, side: i, pasted }))
    const decorations = items.map((item) =>
      Decoration.widget(pos, () => placeholderDom(item.id), {
        id: item.id,
        side: item.side + 1,
        // nothing typed goes into it
        ignoreSelection: true,
        key: item.id,
      }),
    )
    view.dispatch(view.state.tr.setMeta(key, { add: decorations } satisfies Meta))
    for (const item of items) {
      void upload(view, item.id, item.file, item.pasted)
    }
  }

  const doms = new Map<string, HTMLElement>()
  const placeholderDom = (id: string) => {
    let dom = doms.get(id)
    if (!dom) {
      dom = document.createElement('div')
      dom.className = 'md-upload'
      dom.contentEditable = 'false'
      doms.set(id, dom)
    }
    return dom
  }

  const finish = (view: EditorView, id: string) => {
    controllers.get(id)?.abort()
    controllers.delete(id)
    doms.delete(id)
    if (!view.isDestroyed) {
      view.dispatch(view.state.tr.setMeta(key, { remove: id } satisfies Meta))
    }
  }

  async function upload(view: EditorView, id: string, file: File, pasted: boolean): Promise<void> {
    const dom = placeholderDom(id)
    const name = file.name || 'The image'
    const send = options().onUploadImage
    if (!send) {
      return finish(view, id)
    }
    // checked here first: the type from the bytes, and the size
    const limit = options().maxImageBytes
    if (limit && file.size > limit) {
      return failed(
        view,
        id,
        file,
        `${name} is ${formatBytes(file.size)}. This site takes images up to ${formatBytes(limit)}.`,
        {
          shrink: SHRINKABLE.has(file.type) ? limit : null,
        },
      )
    }
    const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
    const info = readImage(head)
    if (!info) {
      const ending = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toUpperCase() : null
      return failed(
        view,
        id,
        file,
        ending && ending.length <= 5
          ? `${name} is a ${ending} file. Use ${IMAGE_TYPE_LIST}.`
          : `${name} isn't a ${IMAGE_TYPE_LIST} image.`,
      )
    }
    // the placeholder: the picture itself, dimmed, and a ring filling as it goes up
    const preview = URL.createObjectURL(file)
    drawUploading(dom, preview, name, info.width, info.height)
    const controller = new AbortController()
    controllers.set(id, controller)
    try {
      const { link } = await send(file, {
        name: pasted ? null : file.name || null,
        progress: (fraction) => setProgress(dom, fraction),
        signal: controller.signal,
      })
      if (controller.signal.aborted || view.isDestroyed) {
        return
      }
      // in, as one change, where the placeholder is now
      const found = key.getState(view.state)?.find(undefined, undefined, (spec) => spec['id'] === id)[0]
      const schema: Schema = view.state.schema
      const image = schema.nodes['image']!.create({ src: link, alt: '' })
      const tr = view.state.tr.setMeta(key, { remove: id } satisfies Meta)
      if (found) {
        tr.insert(found.from, schema.nodes['paragraph']!.create(null, image))
      }
      view.dispatch(tr)
      controllers.delete(id)
      doms.delete(id)
    } catch (error) {
      if (controller.signal.aborted) {
        return
      }
      failed(view, id, file, refused(error) ? error.message : `${name} didn't upload. The connection dropped.`, {
        retry: !refused(error),
        pasted,
      })
    } finally {
      URL.revokeObjectURL(preview)
    }
  }

  /** The placeholder becomes a line saying why, with Dismiss, and Try again or Shrink it to fit. */
  function failed(
    view: EditorView,
    id: string,
    file: File,
    message: string,
    more: { retry?: boolean; shrink?: number | null; pasted?: boolean } = {},
  ) {
    controllers.delete(id)
    const dom = placeholderDom(id)
    dom.className = 'md-upload is-failed'
    dom.setAttribute('role', 'alert')
    const text = document.createElement('span')
    text.className = 'md-upload-text'
    text.textContent = message
    const buttons: HTMLButtonElement[] = []
    if (more.retry) {
      buttons.push(
        button('Try again', () => {
          dom.className = 'md-upload'
          dom.removeAttribute('role')
          void upload(view, id, file, more.pasted ?? false)
        }),
      )
    }
    if (more.shrink) {
      const limit = more.shrink
      buttons.push(
        button('Shrink it to fit', () => {
          void shrinkToFit(file, limit).then(
            (smaller) => {
              dom.className = 'md-upload'
              dom.removeAttribute('role')
              void upload(view, id, smaller, more.pasted ?? false)
            },
            () => failed(view, id, file, `${file.name} couldn't be shrunk here. Make it smaller, then add it again.`),
          )
        }),
      )
    }
    buttons.push(button('Dismiss', () => finish(view, id)))
    dom.replaceChildren(text, ...buttons)
  }

  return {
    plugin,
    /** The Image button's files: in after the block the caret's in. */
    add: (view: EditorView, files: File[]) =>
      start(view, files, blockAfter(view.state, view.state.selection.from), false),
  }
}

/** The position after the top-level block at `pos`: where a new image paragraph goes. */
function blockAfter(state: EditorState, pos: number): number {
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size))
  return $pos.depth === 0 ? $pos.pos : $pos.after(1)
}

/** The image files in a paste or a drop. */
function imageFiles(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter(
    (f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|heic|avif|bmp|tiff?)$/i.test(f.name),
  )
}

// the types a canvas can draw smaller and write again
const SHRINKABLE = new Set(['image/png', 'image/jpeg', 'image/webp'])

/**
 * The same picture drawn smaller, in the browser, until it's under the limit: a copy, the same type
 * and name, for the person to send instead.
 */
export async function shrinkToFit(file: File, limit: number): Promise<File> {
  const bitmap = await createImageBitmap(file)
  let scale = Math.min(0.95, Math.sqrt((limit * 0.85) / file.size))
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, 0.9))
    if (blob && blob.size <= limit) {
      return new File([blob], file.name, { type: file.type })
    }
    scale *= 0.75
  }
  throw new Error('still too big')
}

function drawUploading(dom: HTMLElement, src: string, name: string, width: number | null, height: number | null) {
  const img = document.createElement('img')
  img.className = 'md-upload-preview'
  img.src = src
  img.alt = ''
  if (width && height) {
    img.width = width
    img.height = height
  }
  const status = document.createElement('span')
  status.className = 'md-upload-status'
  status.setAttribute('role', 'status')
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  ring.setAttribute('class', 'md-upload-ring')
  ring.setAttribute('viewBox', '0 0 20 20')
  ring.setAttribute('aria-hidden', 'true')
  ring.innerHTML =
    '<circle cx="10" cy="10" r="8" fill="none" stroke-width="3" class="md-upload-track"/><circle cx="10" cy="10" r="8" fill="none" stroke-width="3" class="md-upload-done" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 10 10)"/>'
  const words = document.createElement('span')
  words.textContent = `Uploading ${name}`
  status.append(ring, words)
  dom.replaceChildren(img, status)
}

function setProgress(dom: HTMLElement, fraction: number) {
  const done = dom.querySelector('.md-upload-done')
  done?.setAttribute('stroke-dasharray', `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)} 100`)
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'button button-default button-sm'
  b.textContent = label
  b.addEventListener('mousedown', (event) => event.preventDefault())
  b.addEventListener('click', onClick)
  return b
}
