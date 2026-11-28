// An image's address (docs: Image uploads, Fetching an image; choice 3A): under its idea, naming its
// content hash, signed when the page's data is read with the reader's access checked, so a plain <img>
// fetches it with no token and no call to the directory. A signature lasts up to an hour; addresses
// made in the same half hour are the same, so a browser's cache keeps the picture between reads.
import { createHmac, timingSafeEqual } from 'node:crypto'

const HALF_HOUR = 30 * 60 * 1000
const HOUR = 2 * HALF_HOUR

const mac = (secret: string, idea: string, hash: string, expires: number) =>
  createHmac('sha256', secret).update(`image:${idea}:${hash}:${expires}`).digest('base64url')

/** When an address made now runs out: an hour after the half hour it's made in began. */
export const imageExpiry = (now: number) => Math.floor(now / HALF_HOUR) * HALF_HOUR + HOUR

/** The address of an idea's image by its content hash, signed until `imageExpiry(now)`. */
export function imageAddress(secret: string, idea: string, hash: string, now: number): string {
  const expires = imageExpiry(now)
  return `/images/${encodeURIComponent(idea)}/${hash}?e=${expires}&s=${mac(secret, idea, hash, expires)}`
}

/** Whether an address's signature is ours for this idea and hash, and hasn't run out. */
export function imageSignatureOk(
  secret: string,
  idea: string,
  hash: string,
  expires: string | null,
  signature: string | null,
  now: number,
): boolean {
  const when = Number(expires)
  if (!expires || !signature || !Number.isSafeInteger(when) || when < now || when > now + HOUR) {
    return false
  }
  const expected = Buffer.from(mac(secret, idea, hash, when))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
