// An image in the page editor (docs: Image uploads, On the page and in the editor): drawn as the page
// draws it (MarkdownImage), in place of Milkdown's bare <img>: the picture with its caption, its space
// held from its pixel size so the text below doesn't jump; why one wasn't uploaded; another site's under
// the site's rule. Selected, a small bar floats just under it, taking no room in the page: Description
// (its alt text, named as such, asked for, never guessed from the file name), Replace (another file, uploaded under a new name, so nothing changes under a
// co-editor's feet) and Delete.
//
// The drawing is the view's alone: the document holds the image as Markdown does, its address and alt.
import type { Node } from '@milkdown/kit/prose/model'
import { NodeSelection } from '@milkdown/kit/prose/state'
import type { EditorView, NodeView } from '@milkdown/kit/prose/view'
import { defaultImage, type ExternalImages, formatBytes, type ImageMedia } from '../document/MarkdownImage.tsx'

export interface ImageOptions {
  /** What an image's address shows: the idea's images (web's images.ts). Without, MarkdownImage's default. */
  image?: ((url: string) => ImageMedia) | undefined
  externalImages?: ExternalImages | undefined
  /** Replace, on a selected image: the editor's to upload another file and point the image at it. */
  onReplaceImage?:
    | ((image: { src: string; setSrc: (src: string) => void; failed: (why: string) => void }) => void)
    | undefined
}

/** The image views drawn now: drawn again when what an address shows changes (the image list read again). */
export type ImageViews = Set<{ redraw: () => void }>

export function imageView(
  options: () => ImageOptions,
  views: ImageViews,
): (node: Node, view: EditorView, getPos: () => number | undefined) => NodeView {
  return (initial, view, getPos) => {
    let node = initial
    const dom = document.createElement('span')
    dom.className = 'md-editor-image'
    dom.contentEditable = 'false'
    const drawn = document.createElement('span')
    const bar = document.createElement('span')
    bar.className = 'md-image-bar'
    dom.append(drawn, bar)
    // shown after a click, for another site's image under the click rule
    let external = false

    const setAttrs = (attrs: Record<string, unknown>) => {
      const pos = getPos()
      if (pos !== undefined) {
        view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }))
      }
    }

    const draw = () => {
      const src = node.attrs['src'] as string
      const alt = (node.attrs['alt'] as string) ?? ''
      const media = (options().image ?? defaultImage)(src)
      drawn.replaceChildren(
        drawMedia(media, alt, options().externalImages ?? 'click', external, () => {
          external = true
          draw()
        }),
      )
    }

    const drawBar = () => {
      // named as the image's description (its alt text): what a screen reader says, and what shows if it can't load
      const label = document.createElement('label')
      label.className = 'md-image-description-label'
      const words = document.createElement('span')
      words.textContent = 'Description'
      words.title = 'The image’s alt text: read out to people who can’t see it, and shown if it can’t load'
      const description = document.createElement('input')
      description.className = 'md-image-description'
      description.type = 'text'
      description.placeholder = 'What the image shows, for people who can’t see it'
      label.append(words, description)
      description.value = (node.attrs['alt'] as string) ?? ''
      const keep = () => {
        if (description.value !== node.attrs['alt']) {
          setAttrs({ alt: description.value })
        }
      }
      description.addEventListener('change', keep)
      description.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          keep()
          view.focus()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          description.value = (node.attrs['alt'] as string) ?? ''
          view.focus()
        }
      })
      const buttons: HTMLElement[] = []
      const onReplace = options().onReplaceImage
      if (onReplace) {
        buttons.push(
          button('Replace', () =>
            onReplace({
              src: node.attrs['src'] as string,
              setSrc: (src) => setAttrs({ src }),
              // why it didn't go, in the bar until it's closed
              failed: (why) => {
                const said = document.createElement('span')
                said.className = 'md-image-bar-problem'
                said.setAttribute('role', 'alert')
                said.textContent = why
                bar.append(said)
              },
            }),
          ),
        )
      }
      buttons.push(
        button('Delete', () => {
          const pos = getPos()
          if (pos !== undefined) {
            view.dispatch(view.state.tr.delete(pos, pos + node.nodeSize))
            view.focus()
          }
        }),
      )
      bar.replaceChildren(label, ...buttons)
    }

    // a click on the picture (or what's said in its place) selects it, for its bar
    drawn.addEventListener('mousedown', (event) => {
      if ((event.target as HTMLElement).closest('button, a') || event.button !== 0) {
        return
      }
      const pos = getPos()
      if (pos === undefined) {
        return
      }
      event.preventDefault()
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)))
      view.focus()
    })

    const self = { redraw: draw }
    views.add(self)
    draw()
    return {
      dom,
      update: (next) => {
        if (next.type !== node.type) {
          return false
        }
        const changed = next.attrs['src'] !== node.attrs['src'] || next.attrs['alt'] !== node.attrs['alt']
        node = next
        if (changed) {
          draw()
          if (dom.classList.contains('is-selected')) {
            drawBar()
          }
        }
        return true
      },
      selectNode: () => {
        dom.classList.add('is-selected')
        drawBar()
      },
      deselectNode: () => {
        dom.classList.remove('is-selected')
        bar.replaceChildren()
      },
      // the bar's own typing and clicks are its own, not the editor's
      stopEvent: (event) => {
        const target = event.target as HTMLElement
        return bar.contains(target) || (drawn.contains(target) && target.closest('button, a') !== null)
      },
      ignoreMutation: () => true,
      destroy: () => views.delete(self),
    }
  }
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'button button-ghost button-sm'
  b.textContent = label
  b.addEventListener('mousedown', (event) => event.preventDefault())
  b.addEventListener('click', onClick)
  return b
}

/** The picture, or what's said in its place: as MarkdownImage draws it, in plain DOM. */
function drawMedia(
  media: ImageMedia,
  alt: string,
  external: ExternalImages,
  shown: boolean,
  onShow: () => void,
): HTMLElement {
  const label = alt || 'Image'
  const el = (tag: string, className?: string, text?: string) => {
    const e = document.createElement(tag)
    if (className) {
      e.className = className
    }
    if (text !== undefined) {
      e.textContent = text
    }
    return e
  }
  if (media.status === 'uploaded' || (media.status === 'external' && (external === 'always' || shown))) {
    const wrap = el('span', media.status === 'external' ? 'md-image md-image-external' : 'md-image')
    const img = document.createElement('img')
    img.src = media.src
    img.alt = alt
    img.draggable = false
    if (media.status === 'uploaded' && media.width && media.height) {
      img.width = media.width
      img.height = media.height
    }
    if (media.status === 'external') {
      img.referrerPolicy = 'no-referrer'
    }
    const caption =
      media.status === 'uploaded'
        ? `${alt ? `${alt} · ` : ''}${media.name} · ${formatBytes(media.bytes)}`
        : `${alt ? `${alt} · ` : ''}from ${hostOf(media.src)}`
    wrap.append(img, el('span', 'md-image-caption', caption))
    return wrap
  }
  const notice = el('span', media.status === 'not-uploaded' ? 'md-media md-media-missing' : 'md-media')
  const icon = el('span', 'md-media-icon', '🖼')
  icon.setAttribute('aria-hidden', 'true')
  const text = el('span', 'md-media-text')
  text.append(el('strong', undefined, label))
  if (media.status === 'not-uploaded') {
    text.append(` · ${media.reason}`)
    notice.append(icon, text)
    return notice
  }
  const host = hostOf(media.src)
  text.append(
    ` · an image from ${host}. ${external === 'never' ? 'This site doesn’t load images from other sites.' : 'Not loaded by itself, so the other site can’t see who reads this.'}`,
  )
  notice.append(icon, text)
  if (external === 'never') {
    const a = el('a', undefined, 'Open it there') as HTMLAnchorElement
    a.href = media.src
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
    notice.append(a)
  } else {
    const show = button('Show image', onShow)
    show.setAttribute('aria-label', `Show the image ${label}, from ${host}`)
    notice.append(show)
  }
  return notice
}

function hostOf(url: string): string {
  try {
    return new URL(url).host || 'another site'
  } catch {
    return 'another site'
  }
}
