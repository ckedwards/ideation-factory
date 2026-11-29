// An idea's images (docs: Image uploads; docs/architecture.md, Media). An image is a file of the idea,
// beside the Markdown that shows it, linked relatively (`![](images/flow.png)`), and a version holds the
// images its Markdown refers to and nothing else: each one's path, content hash, size, type and pixel
// size, or why it wasn't uploaded.
//
// - **Types:** PNG, JPEG, GIF, WebP and SVG, told from the file's first bytes, never from what a
//   browser or a file's ending claims. A file whose bytes don't match its ending is refused.
// - **Pixel size** comes from the same bytes, so a page holds an image's space before it loads. An SVG
//   without a width and height or a viewBox has none.
// - Pure functions on bytes, so they run in the browser (checking before an upload) and on the server
//   (checking again) alike.
import { pathShapeProblem } from './idea.ts'

/** The image types an idea takes, and the endings each is written with. */
export const IMAGE_TYPES = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
  'image/svg+xml': ['svg'],
} as const satisfies Record<string, readonly string[]>

export type ImageType = keyof typeof IMAGE_TYPES

/** What a file's bytes say it is. */
export interface ImageInfo {
  type: ImageType
  /** Its size in pixels; null when the file doesn't say (an SVG with neither size nor viewBox). */
  width: number | null
  height: number | null
}

/** An image of a version: where it is, its content, and what it is. */
export interface VersionImage {
  path: string
  hash: string
  bytes: number
  type: ImageType
  width: number | null
  height: number | null
}

/**
 * An image the Markdown refers to that isn't in the version, and why (too big, not an image we take,
 * not found). `notFound` is one no file is known to be at: the repository has none there, or nobody
 * named it. The others are files of the repository that couldn't be taken.
 */
export interface SkippedImage {
  path: string
  reason: string
  notFound?: true
}

/** The names people know the types by, for what's said when one is refused. */
const NAMES: Record<ImageType, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/gif': 'GIF',
  'image/webp': 'WebP',
  'image/svg+xml': 'SVG',
}

/** "PNG, JPEG, GIF, WebP or SVG": the types an idea takes, said in a sentence. */
export const IMAGE_TYPE_LIST = 'PNG, JPEG, GIF, WebP or SVG'

/** The type a path's ending says, or null for one that isn't an image's. */
export function imageTypeOfPath(path: string): ImageType | null {
  const dot = path.lastIndexOf('.')
  if (dot < 0 || dot < path.lastIndexOf('/')) {
    return null
  }
  const ending = path.slice(dot + 1).toLowerCase()
  for (const [type, endings] of Object.entries(IMAGE_TYPES)) {
    if ((endings as readonly string[]).includes(ending)) {
      return type as ImageType
    }
  }
  return null
}

/** Whether a path is an image's, by its ending. */
export function isImagePath(path: string): boolean {
  return imageTypeOfPath(path) !== null
}

/** Why a path can't be an image's in an idea, or null if it can. */
export function imagePathProblem(path: string): string | null {
  return (
    pathShapeProblem(path) ??
    (isImagePath(path) ? null : `only ${IMAGE_TYPE_LIST} images (${allEndings()}) can be an idea's images`)
  )
}

/**
 * A file at `path` with these bytes, checked as an idea's image: what it is, or why it can't be one
 * (not an image we take, or its bytes don't match its ending).
 */
export function checkImage(
  path: string,
  bytes: Uint8Array,
): { ok: true; info: ImageInfo } | { ok: false; problem: string } {
  const pathIssue = imagePathProblem(path)
  if (pathIssue) {
    return { ok: false, problem: pathIssue }
  }
  const info = readImage(bytes)
  if (!info) {
    return { ok: false, problem: `isn't a ${IMAGE_TYPE_LIST} image` }
  }
  const claimed = imageTypeOfPath(path)!
  if (claimed !== info.type) {
    return { ok: false, problem: `is a ${NAMES[info.type]} image, but its name ends as a ${NAMES[claimed]} one` }
  }
  return { ok: true, info }
}

/** What an image's bytes say it is, or null if they aren't an image we take. */
export function readImage(bytes: Uint8Array): ImageInfo | null {
  return png(bytes) ?? gif(bytes) ?? jpeg(bytes) ?? webp(bytes) ?? svg(bytes)
}

function allEndings(): string {
  return Object.values(IMAGE_TYPES)
    .flat()
    .map((e) => `.${e}`)
    .join(', ')
}

const u16be = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!
const u16le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8)
const u24le = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16)
const u32be = (b: Uint8Array, at: number) =>
  ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0
const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length))

/** PNG: its signature, then the IHDR chunk's width and height. */
function png(b: Uint8Array): ImageInfo | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (b.length < 24 || signature.some((byte, i) => b[i] !== byte) || ascii(b, 12, 4) !== 'IHDR') {
    return null
  }
  return { type: 'image/png', width: u32be(b, 16), height: u32be(b, 20) }
}

/** GIF: GIF87a or GIF89a, then the logical screen's width and height. */
function gif(b: Uint8Array): ImageInfo | null {
  if (b.length < 10 || !/^GIF8[79]a$/.test(ascii(b, 0, 6))) {
    return null
  }
  return { type: 'image/gif', width: u16le(b, 6), height: u16le(b, 8) }
}

/** JPEG: its start marker, then the first start-of-frame segment's height and width. */
function jpeg(b: Uint8Array): ImageInfo | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) {
    return null
  }
  let at = 2
  while (at + 3 < b.length) {
    if (b[at] !== 0xff) {
      return { type: 'image/jpeg', width: null, height: null }
    }
    const marker = b[at + 1]!
    // fill bytes, and markers with no segment after them
    if (marker === 0xff) {
      at++
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
      at += 2
      continue
    }
    // start of frame: any of C0–CF but DHT (C4), JPG (C8) and DAC (CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (at + 9 > b.length) {
        break
      }
      return { type: 'image/jpeg', width: u16be(b, at + 7), height: u16be(b, at + 5) }
    }
    at += 2 + u16be(b, at + 2)
  }
  return { type: 'image/jpeg', width: null, height: null }
}

/** WebP: a RIFF file of WEBP, sized by its first chunk (lossy VP8, lossless VP8L, or extended VP8X). */
function webp(b: Uint8Array): ImageInfo | null {
  if (b.length < 16 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') {
    return null
  }
  const chunk = ascii(b, 12, 4)
  if (chunk === 'VP8 ' && b.length >= 30) {
    return { type: 'image/webp', width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff }
  }
  if (chunk === 'VP8L' && b.length >= 25) {
    const [b0, b1, b2, b3] = [b[21]!, b[22]!, b[23]!, b[24]!]
    return {
      type: 'image/webp',
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
    }
  }
  if (chunk === 'VP8X' && b.length >= 30) {
    return { type: 'image/webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) }
  }
  return { type: 'image/webp', width: null, height: null }
}

/**
 * SVG: text whose first element, after an XML declaration, comments, a doctype and space, is <svg>.
 * Its size from width and height in pixels (or with no unit), else from its viewBox.
 */
function svg(b: Uint8Array): ImageInfo | null {
  let text = new TextDecoder('utf-8', { fatal: false }).decode(b.subarray(0, 64 * 1024))
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1)
  }
  const lead = /^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>)*/i.exec(text)!
  const rest = text.slice(lead[0].length)
  const open = /^<svg(?=[\s>/])([^>]*)>?/.exec(rest)
  if (!open) {
    return null
  }
  const attrs = open[1] ?? ''
  const attr = (name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(attrs)
  const pixels = (name: string) => {
    const m = attr(name)
    const value = (m?.[1] ?? m?.[2] ?? '').trim()
    const n = /^(\d+(?:\.\d+)?)(?:px)?$/.exec(value)
    return n ? Math.round(Number(n[1])) : null
  }
  let width = pixels('width')
  let height = pixels('height')
  if (width === null || height === null) {
    const box = attr('viewBox')
    const parts = (box?.[1] ?? box?.[2] ?? '')
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2]! > 0 && parts[3]! > 0) {
      const [w, h] = [parts[2]!, parts[3]!]
      // one size given: the other kept in proportion
      if (width !== null) {
        height = Math.round((width * h) / w)
      } else if (height !== null) {
        width = Math.round((height * w) / h)
      } else {
        width = Math.round(w)
        height = Math.round(h)
      }
    }
  }
  return { type: 'image/svg+xml', width, height }
}

/** An image of a version, as stored, or one it refers to that wasn't uploaded. */
export type VersionImageEntry = VersionImage | SkippedImage

export const isSkipped = (image: VersionImageEntry): image is SkippedImage => 'reason' in image

/**
 * A version's images: those its files' Markdown refers to, each once, in order, from the first of
 * `sources` that has its path (staged in the draft, then the version before, say). One nothing has
 * is skipped as not uploaded, and not found: nobody said a file's there. Images nothing refers to any
 * more are left out: older versions keep them.
 */
export function imagesOf(
  files: ReadonlyArray<{ path: string; source: string }>,
  sources: ReadonlyArray<ReadonlyArray<VersionImageEntry>>,
  refs: (path: string, source: string) => string[],
): VersionImageEntry[] {
  const out = new Map<string, VersionImageEntry>()
  for (const file of files) {
    for (const path of refs(file.path, file.source)) {
      if (out.has(path)) {
        continue
      }
      const found = sources.map((source) => source.find((image) => image.path === path)).find(Boolean)
      out.set(path, found ?? { path, reason: 'not uploaded', notFound: true })
    }
  }
  return [...out.values()]
}

/**
 * An image staged in the draft: uploaded into it, or one of the latest version's that the draft
 * renamed or moved (`was`, its path there), its bytes the same and stored once.
 */
export interface StagedImage extends VersionImage {
  was: string | null
}

/**
 * Why an image can't be renamed from `was` to `path`, or null if it can: a path that isn't an
 * image's, an ending of another type (its bytes stay what they are), or a path another file has
 * (`taken`: the idea's other paths, pages and images).
 */
export function imageRenameProblem(was: string, path: string, taken: Iterable<string>): string | null {
  const problem = imagePathProblem(path)
  if (problem) {
    return problem
  }
  const type = imageTypeOfPath(was)
  if (type && imageTypeOfPath(path) !== type) {
    return `it’s a ${NAMES[type]} image, so its name keeps a ${NAMES[type]}’s ending`
  }
  for (const other of taken) {
    if (other !== was && other.toLowerCase() === path.toLowerCase()) {
      return `There’s already a file called ${path}`
    }
  }
  return null
}

/**
 * The draft's staged images once the image at `move.was` is renamed or moved to `move.path`, on the
 * latest version's images (`version`); null if the draft has no image there.
 *
 * - **One staged there** moves, and remembers the version's path it came from, if it came from one.
 * - **One of the version's** is staged at its new path, by its content: no bytes are copied.
 * - **Back where the version has it**, with the version's picture: nothing's left staged. Renaming
 *   it back is how a rename is undone.
 */
export function renameStaged(
  staged: readonly StagedImage[],
  version: readonly VersionImage[],
  move: { was: string; path: string },
): StagedImage[] | null {
  const there = staged.find((image) => image.path === move.was)
  const before = version.find((image) => image.path === move.was)
  if (!there && !before) {
    return null
  }
  const rest = staged.filter((image) => image.path !== move.was && image.path !== move.path)
  const moved: StagedImage = there
    ? { ...there, path: move.path, was: there.was ?? (before ? move.was : null) }
    : { ...before!, path: move.path, was: move.was }
  if (moved.was === moved.path) {
    // home again: with the version's picture nothing has changed, with another it's only a new picture
    if (version.find((image) => image.path === moved.path)?.hash === moved.hash) {
      return rest
    }
    moved.was = null
  }
  return [...rest, moved].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

/**
 * The paths of the draft's images: those staged, and the latest version's (those not uploaded too,
 * unless no file's there) that the draft hasn't renamed away or put another picture over.
 */
export function draftImagePaths(staged: readonly StagedImage[], version: readonly VersionImageEntry[]): string[] {
  const away = new Set(staged.flatMap((image) => (image.was ? [image.was] : [])))
  const here = new Set(staged.map((image) => image.path))
  return [
    ...here,
    ...version
      .filter((image) => !here.has(image.path) && !away.has(image.path) && !(isSkipped(image) && image.notFound))
      .map((image) => image.path),
  ]
}

/** Their bytes together, as limits.max_idea_image_bytes counts them. */
export function imageBytes(images: readonly VersionImageEntry[]): number {
  return images.reduce((sum, image) => sum + (isSkipped(image) ? 0 : image.bytes), 0)
}

/**
 * Where an image uploaded for a page goes (docs: Image uploads, Where it's stored): in `images/`
 * beside the page, under its own name tidied for a repository (Flow Chart.PNG is flow-chart.png), or,
 * pasted with no name, the page's and a number (offline-1.png). A path that's taken (by `taken`,
 * every path in the idea with its content hash, null for a page) is used again for the same picture,
 * and the next free number is taken for a different one (flow-chart-2.png).
 */
export function imagePathFor(args: {
  page: string
  name: string | null
  type: ImageType
  hash: string
  taken: ReadonlyMap<string, string | null>
}): { path: string; reused: boolean } {
  const slash = args.page.lastIndexOf('/')
  const folder = `${slash < 0 ? '' : `${args.page.slice(0, slash + 1)}`}images/`
  // its own name, if it has one: the stem and the ending tidied each on its own
  const base = args.name ? args.name.slice(args.name.replace(/\\/g, '/').lastIndexOf('/') + 1) : ''
  const dot = base.lastIndexOf('.')
  const own = base ? tidy(dot > 0 ? base.slice(0, dot) : base) : ''
  const given = dot > 0 ? tidy(base.slice(dot + 1)) : null
  const ending =
    given && (IMAGE_TYPES[args.type] as readonly string[]).includes(given) ? given : IMAGE_TYPES[args.type][0]
  const stem = own || tidy(args.page.slice(slash + 1).replace(/\.md$/i, '')) || 'image'
  const taken = new Map([...args.taken].map(([path, hash]) => [path.toLowerCase(), hash]))
  // a pasted image is always numbered: offline-1.png, offline-2.png
  for (let n = 1; ; n++) {
    const path = `${folder}${stem}${own && n === 1 ? '' : `-${n}`}.${ending}`
    const there = taken.get(path.toLowerCase())
    if (there === undefined) {
      return { path, reused: false }
    }
    if (there === args.hash) {
      return { path, reused: true }
    }
  }
}

/** A file name as a repository keeps it: lowercase, spaces and odd characters to dashes. */
function tidy(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
}
