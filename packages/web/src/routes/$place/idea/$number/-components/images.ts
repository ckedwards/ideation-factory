// An idea's images on its pages (docs: Image uploads, step 3): the images a version has, or the draft's
// (uploaded into it, then the latest version's), each with an address signed for up to an hour, and what
// an image's address in a file's Markdown shows: the picture, why it wasn't uploaded, or another site's.
import { queryOptions } from '@tanstack/react-query'
import { imageTarget } from '@ideaf/core'
import type { ImageMedia } from '@ideaf/ui'
import { api } from '../../../../../api.ts'

/** What list_images gives: a version's images, or the draft's. */
export type IdeaImages = Awaited<ReturnType<typeof api.listImages>>
export type ListedImage = IdeaImages['images'][number]
export type StoredImage = Extract<ListedImage, { address: string }>

// read again well before the addresses run out (they last at least 30 minutes)
const FRESH = 20 * 60 * 1000

/** A version's images, or the draft's; the draft's are read again as it changes (live.ts). */
export const imagesQuery = (idea: string, which: number | 'draft') =>
  queryOptions({
    queryKey: ['idea', idea, 'images', which],
    queryFn: () => api.listImages(which === 'draft' ? { idea, draft: true } : { idea, version: which }),
    staleTime: FRESH,
    refetchInterval: FRESH,
  })

export const isStored = (image: ListedImage): image is StoredImage => 'address' in image

/**
 * What each image address in a file shows, by the idea's images: a stored one's picture, with its name,
 * size and pixel size; one the idea refers to that wasn't uploaded, why; another site's, as the site's
 * rule says. While the list is loading, an image of the idea's own shows as nothing yet.
 */
export function imageResolver(filePath: string, images: IdeaImages | undefined): (url: string) => ImageMedia {
  const byPath = new Map((images?.images ?? []).map((image) => [image.path, image]))
  return (url) => {
    if (/^https?:/i.test(url)) {
      return { status: 'external', src: url }
    }
    const path = imageTarget(filePath, url)
    const found = path ? byPath.get(path) : undefined
    if (!found) {
      return {
        status: 'not-uploaded',
        reason: !images ? 'loading' : path ? 'not uploaded with this version' : 'not one of this idea’s images',
      }
    }
    if (!isStored(found)) {
      return { status: 'not-uploaded', reason: found.reason }
    }
    return {
      status: 'uploaded',
      src: found.address,
      name: found.path.slice(found.path.lastIndexOf('/') + 1),
      bytes: found.bytes,
      width: found.width,
      height: found.height,
    }
  }
}
