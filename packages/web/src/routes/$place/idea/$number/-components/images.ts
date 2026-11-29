// An idea's images on its pages (docs: Image uploads, step 3): the images a version has, or the draft's
// (uploaded into it, then the latest version's), each with an address signed for up to an hour, and what
// an image's address in a file's Markdown shows: the picture, why it wasn't uploaded, or another site's.
import { queryOptions } from '@tanstack/react-query'
import { ApiError, readUploadResponse, uploadImagePath } from '@ideaf/api'
import { imageTarget, withoutLocation } from '@ideaf/core'
import type { ImageMedia } from '@ideaf/ui'
import { api } from '../../../../../api.ts'
import { accessToken } from '../../../../../session.ts'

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
 * Whether an image is a file to list: stored, or one of the repository's that sync couldn't send. One
 * no file is known to be at (a mistyped link, say) isn't: the tree matches the repository.
 */
export const isListedFile = (image: ListedImage): boolean => isStored(image) || !image.notFound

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

/**
 * Uploads an image for a page of the draft, as the editor asks (docs: Image uploads, While it uploads):
 * its bytes, with where a photo was taken cut out of them (choice 5A), with progress, as the person
 * signed in. A refusal about the file (its size, its type) is the file's, said as the server says it;
 * anything else is the connection's.
 */
export function uploadImage(
  idea: string,
  page: string,
  file: File,
  how: { name: string | null; progress: (fraction: number) => void; signal: AbortSignal },
): Promise<{ link: string }> {
  return Promise.all([accessToken(), file.arrayBuffer()]).then(
    ([token, bytes]) =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        xhr.open('POST', uploadImagePath({ idea, page, name: how.name ?? undefined }))
        xhr.setRequestHeader('authorization', `Bearer ${token}`)
        xhr.setRequestHeader('idempotency-key', crypto.randomUUID())
        xhr.upload.onprogress = (event) => event.lengthComputable && how.progress(event.loaded / event.total)
        xhr.onerror = () => reject(new Error('the connection dropped'))
        xhr.onabort = () => reject(new Error('abandoned'))
        xhr.onload = () => {
          void readUploadResponse(new Response(xhr.responseText, { status: xhr.status })).then(
            (image) => resolve({ link: image.link }),
            (error: unknown) =>
              reject(
                error instanceof ApiError && (error.code === 'too_large' || error.code === 'invalid')
                  ? Object.assign(new Error(error.message), { name: 'UploadRefused' })
                  : error,
              ),
          )
        }
        how.signal.addEventListener('abort', () => xhr.abort())
        xhr.send(new Blob([withoutLocation(new Uint8Array(bytes)) as Uint8Array<ArrayBuffer>], { type: file.type }))
      }),
  )
}
