// Uploading an image (docs: Image uploads). Not a JSON operation like the rest: the request's body is
// the file's bytes, as they are, so an image up to limits.max_image_bytes goes in one request with no
// encoding. It's defined like an operation all the same, for who may call it (a write, like `edit`) and
// where it is, but it isn't routed with them, offered to agents or in the OpenAPI document.
//
//   POST /api/ideas/{idea}/images?page=<file ID>&name=<its own name>
//   Authorization: Bearer <token>
//   <the image's bytes>
//
// The server checks the type from the bytes (and that they match the name's ending), the size, and
// edit access; stores it by content hash; and stages it in the draft, in images/ beside the page. It
// answers with where it went and an address to show it from. The draft's text links to it in a change
// of its own: `![](link)`.
import { z } from 'zod'
import { ApiError, ApiErrorBody } from './errors.ts'
import { API_PATH, defineOperation } from './operation.ts'

export const UploadedImage = z.object({
  /** Its path in the idea: images/ beside the page. */
  path: z.string(),
  /** How the page links to it: `images/flow.png`. */
  link: z.string(),
  hash: z.string(),
  bytes: z.number().int(),
  type: z.enum(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  /** Where to show it from: signed, for up to an hour. */
  address: z.string(),
  /** The same picture was at that path already: nothing new was stored. */
  reused: z.boolean(),
})
export type UploadedImage = z.infer<typeof UploadedImage>

export const uploadImageOperation = defineOperation({
  name: 'upload_image',
  summary: 'Upload an image into the draft',
  description:
    'Uploads an image for a page of the draft: the body is the file’s bytes. It goes in images/ beside the page, and the draft’s text links to it in a change of its own.',
  method: 'POST',
  path: '/ideas/{idea}/images',
  kind: 'write',
  input: z.strictObject({
    idea: z.string(),
    /** The page it's for, by file ID: it goes in images/ beside it. */
    page: z.string().optional(),
    /** The file's own name; none for a pasted image, which takes the page's. */
    name: z.string().optional(),
    /** Its path as the repository has it, for a sync into the draft: staged there. */
    path: z.string().optional(),
    /** Only stored, by hash, to name in a sync (with path, for its type). */
    store: z.boolean().optional(),
  }),
  output: UploadedImage,
})

/**
 * The address an image is uploaded to: for a page (it goes in images/ beside it); at its own path, a
 * sync into the draft's; or with `store`, only stored, to name in a sync.
 */
export const uploadImagePath = (input: {
  idea: string
  page?: string | undefined
  name?: string | undefined
  path?: string | undefined
  store?: boolean | undefined
}) => {
  const query = new URLSearchParams({
    ...(input.page ? { page: input.page } : {}),
    ...(input.name ? { name: input.name } : {}),
    ...(input.path ? { path: input.path } : {}),
    ...(input.store ? { store: '1' } : {}),
  })
  return `${API_PATH}/ideas/${encodeURIComponent(input.idea)}/images?${query}`
}

/** An upload's answer: the image, or the API's error, thrown. */
export async function readUploadResponse(response: Response): Promise<UploadedImage> {
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = ApiErrorBody.safeParse((body as { error?: unknown } | null)?.error)
    throw error.success
      ? new ApiError(error.data.code, error.data.message, response.status, error.data.details)
      : new ApiError('internal', `the upload failed (${response.status})`, response.status)
  }
  return UploadedImage.parse(body)
}
