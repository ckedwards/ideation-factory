// An idea's images over HTTP (docs: Image uploads): uploading one into the draft, and fetching one from
// its signed address. Plain routes, not JSON operations: the bytes go in and out as they are.
//
// - **Upload** (POST /api/ideas/{idea}/images?page=&name=): edit access, then the size and the type,
//   from the bytes, before anything's stored. The bytes go to the file store here, by content hash, and
//   only the hash, type and pixel size go to the idea's actor, which chooses the path and stages it in
//   the draft: an image can be bigger than an actor call carries.
// - **Fetch** (GET /images/{idea}/{hash}?e=&s=): a signature made when the reader's access was checked,
//   and the idea referring to that content (knowing a hash from elsewhere fetches nothing). Sent with
//   the type the server worked out, never the one claimed, and headers that stop it running anything
//   opened as a page of its own: an SVG is stored as it is, and shown only as an image (choice 4A).
import {
  type ApiErrorBody,
  type ApiErrorCode,
  type Caller,
  ERROR_STATUS,
  type TokenScope,
  type UploadedImage,
} from '@ideaf/api'
import { checkImage, IMAGE_TYPE_LIST, imageTypeOfPath, readImage } from '@ideaf/core'
import type { FileStore } from '../files/store.ts'
import type { Limits } from '../limits.ts'
import type { WriteResult } from '../idea/service.ts'
import { imageAddress, imageSignatureOk } from './sign.ts'

export interface ImageRouteDeps {
  authenticate: (request: Request) => Promise<{ caller: Caller; token: TokenScope | null } | ApiErrorBody | null>
  permission: (idea: string, user: string, token: string | null) => Promise<{ view: boolean; edit: boolean }>
  stage: (idea: string, key: string, caller: Caller, write: unknown) => Promise<WriteResult>
  image: (idea: string, hash: string) => Promise<{ type: string } | null>
  files: () => FileStore
  limits: () => Limits
  secret: string
  now?: () => number
}

const UPLOAD = /^\/api\/ideas\/([^/]+)\/images$/
const FETCH = /^\/images\/([^/]+)\/([0-9a-f]{64})$/

/** What an SVG may do when opened as a page of its own: nothing but draw itself. */
const LOCKED_DOWN = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox"

const failed = (code: ApiErrorCode, message: string, details?: unknown) =>
  Response.json(
    { ok: false, error: { code, message, ...(details === undefined ? {} : { details }) } },
    {
      status: ERROR_STATUS[code],
    },
  )

/** "14.2 MB": a size, as people read it. */
export const megabytes = (bytes: number) => {
  const mb = bytes / (1024 * 1024)
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`
}

export function imageRoutes(deps: ImageRouteDeps) {
  const now = deps.now ?? Date.now

  async function upload(request: Request, idea: string): Promise<Response> {
    const who = await deps.authenticate(request)
    if (who === null) {
      return failed('unauthorized', 'sign in to upload an image')
    }
    if ('code' in who) {
      return failed(who.code, who.message, who.details)
    }
    const permission = await deps.permission(idea, who.caller.user, who.token?.id ?? null)
    if (!permission.view) {
      return failed('not_found', "this idea doesn't exist, or you can't see it")
    }
    if (!permission.edit) {
      return failed('forbidden', 'you can view and comment on this idea, but not edit it')
    }
    const url = new URL(request.url)
    const page = url.searchParams.get('page')
    // a sync's: staged at its own path (path), or only stored, to name in the sync (store)
    const at = url.searchParams.get('path')
    const storeOnly = url.searchParams.get('store') === '1'
    const name = url.searchParams.get('name') || (at ? at.slice(at.lastIndexOf('/') + 1) : null)
    if ((!page && !at) || (storeOnly && !at) || (name && name.length > 255)) {
      return failed(
        'invalid',
        'say which page the image is for (page, a file ID) or its path, and its name in 255 characters',
      )
    }
    const called = name ?? 'The image'
    const limit = deps.limits().maxImageBytes
    const tooBig = (bytes: number) =>
      failed('too_large', `${called} is ${megabytes(bytes)}. This site takes images up to ${megabytes(limit)}.`, {
        bytes,
        limit,
      })
    // refused before it's read, when it says how big it is
    const length = Number(request.headers.get('content-length'))
    if (Number.isFinite(length) && length > limit) {
      return tooBig(length)
    }
    const bytes = new Uint8Array(await request.arrayBuffer())
    if (bytes.length > limit) {
      return tooBig(bytes.length)
    }
    if (bytes.length === 0) {
      return failed('invalid', `${called} is empty`)
    }
    // the type from its bytes; and, if its name has an image's ending, that ending must match
    const named = name && imageTypeOfPath(name) ? checkImage(`x/${name.replace(/[\\/]/g, '-')}`, bytes) : null
    const info = named ? (named.ok ? named.info : null) : readImage(bytes)
    if (!info) {
      return failed(
        'invalid',
        named && !named.ok && !named.problem.startsWith("isn't")
          ? `${called} ${named.problem}.`
          : `${called} isn't a ${IMAGE_TYPE_LIST} image.`,
      )
    }
    const hash = await deps.files().put(bytes)
    if (storeOnly) {
      // stored, for a sync to name: not the idea's until it does
      const stored: UploadedImage = {
        path: at!,
        link: '',
        hash,
        bytes: bytes.length,
        type: info.type,
        width: info.width,
        height: info.height,
        address: '',
        reused: false,
      }
      return Response.json(stored)
    }
    const key = `${who.caller.user}:${request.headers.get('idempotency-key') ?? crypto.randomUUID()}`
    let result: WriteResult
    try {
      result = await deps.stage(idea, key, who.caller, {
        type: 'stageImage',
        ...(page ? { page } : {}),
        ...(at ? { path: at } : {}),
        name,
        hash,
        bytes: bytes.length,
        mime: info.type,
        width: info.width,
        height: info.height,
      })
    } catch (error) {
      // the idea's actor took too long, or is busy: the same idempotency key gives the same answer
      const code = (error as { code?: unknown } | null)?.code
      if (code === 'timed_out' || code === 'busy') {
        return failed('timed_out', 'the upload timed out; send it again with the same idempotency key')
      }
      throw error
    }
    if (!result.ok) {
      return failed(result.error.code as ApiErrorCode, result.error.message, result.error.details)
    }
    if (result.value.kind !== 'image') {
      throw new Error(`expected an image staged, got ${result.value.kind}`)
    }
    const { path, reused } = result.value
    const answer: UploadedImage = {
      path,
      link: `images/${path.slice(path.lastIndexOf('/') + 1)}`,
      hash,
      bytes: bytes.length,
      type: info.type,
      width: info.width,
      height: info.height,
      address: imageAddress(deps.secret, idea, hash, now()),
      reused,
    }
    return Response.json(answer)
  }

  async function fetchImage(request: Request, idea: string, hash: string): Promise<Response> {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405 })
    }
    const url = new URL(request.url)
    const at = now()
    if (!imageSignatureOk(deps.secret, idea, hash, url.searchParams.get('e'), url.searchParams.get('s'), at)) {
      return new Response('This image’s address has run out, or isn’t one we made.', { status: 403 })
    }
    const image = await deps.image(idea, hash)
    const bytes = image ? await deps.files().get(hash) : null
    if (!image || !bytes) {
      return new Response('No such image.', { status: 404 })
    }
    const expires = Number(url.searchParams.get('e'))
    return new Response(request.method === 'HEAD' ? null : bytes, {
      headers: {
        'content-type': image.type,
        'content-length': String(bytes.length),
        'x-content-type-options': 'nosniff',
        'content-security-policy': LOCKED_DOWN,
        'cross-origin-resource-policy': 'same-origin',
        'content-disposition': 'inline',
        // the content never changes under its hash: kept while the address lasts, by this browser only
        'cache-control': `private, max-age=${Math.max(0, Math.floor((expires - at) / 1000))}, immutable`,
      },
    })
  }

  /** The response for an image route, or null for any other path. */
  return async (request: Request, pathname: string): Promise<Response | null> => {
    // a GET of the same path is list_images, an operation like any other
    const up = request.method === 'POST' ? UPLOAD.exec(pathname) : null
    if (up) {
      return upload(request, decodeURIComponent(up[1]!))
    }
    const get = FETCH.exec(pathname)
    if (get) {
      return fetchImage(request, decodeURIComponent(get[1]!), get[2]!)
    }
    return null
  }
}
