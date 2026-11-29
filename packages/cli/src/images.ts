// An idea's images in a working tree (docs: Image uploads, The cli). `ideaf sync` finds the images the
// synced Markdown refers to and sends them: for a version, the server is asked which it lacks, those
// are uploaded (stored, not yet the idea's), and the sync names them all; into the draft, each new or
// changed one is staged at its own path. One that can't go (not found, not an image we take, over the
// size limit) is named with why, and shows on the page as not uploaded. `ideaf pull` writes a version's
// images beside its Markdown, or the draft's, as files: an image edited here since it was pulled is kept.
//
// A file is sent exactly as it is on disk: the server's copy is the repository's, so syncing again sees
// no change.
import { ApiError, readUploadResponse, uploadImagePath } from '@ideaf/api'
import { checkImage, contentHash, imagePaths } from '@ideaf/core'
import { CliError, type Context, EXIT } from './context.ts'
import { rename } from 'node:fs/promises'
import { join } from 'node:path'
import { readBytes, removeFile, writeBytes } from './workspace.ts'

/** An image the Markdown here refers to: its bytes and their hash, or why it can't be sent. */
export type LocalImage =
  | { path: string; hash: string; bytes: Uint8Array<ArrayBuffer> }
  | { path: string; reason: string; notFound?: true }

/** What a sync names: each image by the hash of what was uploaded, or why it wasn't. */
export type NamedImage = { path: string; hash: string } | { path: string; reason: string; notFound?: true }

/** The images these Markdown files refer to, read from disk, each once. */
export async function localImages(
  ctx: Context,
  files: Iterable<{ path: string; content: string }>,
): Promise<LocalImage[]> {
  const paths = new Set<string>()
  for (const file of files) {
    if (file.content.includes('![')) {
      for (const path of imagePaths(file.path, file.content)) {
        paths.add(path)
      }
    }
  }
  const out: LocalImage[] = []
  for (const path of [...paths].sort()) {
    const bytes = await readBytes(ctx.ws, path)
    if (!bytes) {
      out.push({ path, reason: 'not found', notFound: true })
      continue
    }
    const checked = checkImage(path, bytes)
    out.push(checked.ok ? { path, hash: await contentHash(bytes), bytes } : { path, reason: checked.problem })
  }
  return out
}

/** Whether these images differ from those last synced or pulled here. */
export function imagesChanged(images: LocalImage[], tracked: Record<string, string> | undefined): boolean {
  return images.some((image) => 'hash' in image && tracked?.[image.path] !== image.hash)
}

/**
 * Sends images for a version: those the idea has no copy of are uploaded (stored, to name), and every
 * one is named, with why for one that can't go. Says what was skipped.
 */
export async function imagesForVersion(ctx: Context, idea: string, images: LocalImage[]): Promise<NamedImage[]> {
  const stored = images.filter((i): i is Extract<LocalImage, { hash: string }> => 'hash' in i)
  const { missing } =
    stored.length > 0 ? await ctx.api.missingImages({ idea, hashes: stored.map((i) => i.hash) }) : { missing: [] }
  const lacking = new Set(missing)
  const named: NamedImage[] = []
  for (const image of images) {
    if (!('hash' in image)) {
      named.push(image)
      continue
    }
    if (lacking.has(image.hash)) {
      const refused = await upload(ctx, idea, image, { store: true })
      if (refused) {
        named.push({ path: image.path, reason: refused })
        continue
      }
    }
    named.push({ path: image.path, hash: image.hash })
  }
  saySkipped(ctx, named)
  return named
}

/** Stages in the draft, at their own paths, the images that are new or changed since they were synced or pulled. */
export async function imagesIntoDraft(
  ctx: Context,
  idea: string,
  images: LocalImage[],
  tracked: Record<string, string> | undefined,
): Promise<string[]> {
  const sent: string[] = []
  for (const image of images) {
    if (!('hash' in image) || tracked?.[image.path] === image.hash) {
      continue
    }
    const refused = await upload(ctx, idea, image, { store: false })
    if (refused) {
      ctx.say(`  ${image.path} isn't sent: ${refused}`)
      continue
    }
    sent.push(image.path)
  }
  return sent
}

/** The hashes of the images that went, by path: what's tracked for the next sync. */
export function trackedImages(images: LocalImage[], named?: NamedImage[]): Record<string, string> {
  const went = named ? new Set(named.flatMap((n) => ('hash' in n ? [n.path] : []))) : null
  return Object.fromEntries(
    images.flatMap((i) => ('hash' in i && (!went || went.has(i.path)) ? [[i.path, i.hash]] : [])),
  )
}

/**
 * Writes an idea's images here: those `files` refer to, from `listed` (a version's, or the draft's).
 * One that's here as it was pulled, or not here, is written; one edited here since is kept. One
 * renamed or moved there (the same picture, at a path that's new here, with its old path no longer
 * referred to) is moved here too: the copy at its old path goes, unless it was edited since.
 */
export async function pullImages(
  ctx: Context,
  listed: Array<{ path: string; hash?: string; address?: string }>,
  files: Iterable<{ path: string; content: string }>,
  tracked: Record<string, string> | undefined,
): Promise<{
  images: Record<string, string>
  changes: Array<{ path: string; change: 'written' | 'kept' | 'moved'; from?: string }>
}> {
  const wanted = new Set<string>()
  for (const file of files) {
    if (file.content.includes('![')) {
      for (const path of imagePaths(file.path, file.content)) {
        wanted.add(path)
      }
    }
  }
  const images: Record<string, string> = {}
  const changes: Array<{ path: string; change: 'written' | 'kept' | 'moved'; from?: string }> = []
  for (const image of listed) {
    if (!image.hash || !image.address || !wanted.has(image.path)) {
      continue
    }
    const here = await readBytes(ctx.ws, image.path)
    const hereHash = here ? await contentHash(here) : null
    if (hereHash === image.hash) {
      images[image.path] = image.hash
      continue
    }
    if (here && hereHash !== tracked?.[image.path]) {
      changes.push({ path: image.path, change: 'kept' })
      continue
    }
    const response = await ctx.send(image.address, { method: 'GET' })
    if (!response.ok) {
      throw new CliError(`couldn't fetch ${image.path} (${response.status}): pull again`, EXIT.error, 'fetch_failed')
    }
    await writeBytes(ctx.ws, image.path, new Uint8Array(await response.arrayBuffer()))
    images[image.path] = image.hash
    changes.push({ path: image.path, change: 'written' })
  }
  // renamed or moved: the pages no longer refer to its old path, and the same picture is somewhere new
  for (const [old, hash] of Object.entries(tracked ?? {})) {
    if (wanted.has(old)) {
      continue
    }
    const to = Object.keys(images).find((path) => images[path] === hash && tracked?.[path] === undefined)
    const here = to ? await readBytes(ctx.ws, old) : null
    if (!to || !here) {
      continue
    }
    if ((await contentHash(here)) !== hash) {
      changes.push({ path: old, change: 'kept' })
      continue
    }
    if (old.toLowerCase() === to.toLowerCase()) {
      // only its case changed: on a disk that ignores case (macOS, Windows) they're the same file, and
      // removing the old would remove the image; renaming it is right on every disk
      await rename(join(ctx.ws.root, old), join(ctx.ws.root, to))
    } else {
      await removeFile(ctx.ws, old)
    }
    changes.push({ path: to, change: 'moved', from: old })
  }
  return { images, changes }
}

/** Uploads an image; the reason it was refused, if it was for something about the file. */
async function upload(
  ctx: Context,
  idea: string,
  image: Extract<LocalImage, { hash: string }>,
  how: { store: boolean },
): Promise<string | null> {
  const response = await ctx.send(uploadImagePath({ idea, path: image.path, store: how.store }), {
    method: 'POST',
    body: image.bytes,
  })
  try {
    await readUploadResponse(response)
    return null
  } catch (error) {
    // too big, or not an image we take: the file's own fault, so it's named as skipped, with why
    if (error instanceof ApiError && (error.code === 'too_large' || error.code === 'invalid')) {
      return error.message
    }
    throw error
  }
}

function saySkipped(ctx: Context, named: NamedImage[]) {
  for (const image of named) {
    if ('reason' in image) {
      ctx.say(`  ${image.path} isn't uploaded: ${image.reason}`)
    }
  }
}
