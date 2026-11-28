// An image's signed address (sign.ts).
import { describe, expect, test } from 'bun:test'
import { imageAddress, imageExpiry, imageSignatureOk } from './sign.ts'

const secret = 'test-secret-test-secret-test-secret'
const hash = 'a'.repeat(64)
const now = Date.UTC(2026, 10, 28, 18, 10)
const parts = (address: string) => {
  const url = new URL(address, 'http://x')
  const [, , idea, h] = url.pathname.split('/')
  return { idea: decodeURIComponent(idea!), hash: h!, e: url.searchParams.get('e'), s: url.searchParams.get('s') }
}

describe('an image’s address', () => {
  test('lasts 30 to 60 minutes, and is the same throughout the half hour it’s made in', () => {
    expect(imageExpiry(now) - now).toBe(50 * 60 * 1000)
    expect(imageAddress(secret, 'idea-1', hash, now)).toBe(imageAddress(secret, 'idea-1', hash, now + 19 * 60 * 1000))
    expect(imageAddress(secret, 'idea-1', hash, now)).not.toBe(
      imageAddress(secret, 'idea-1', hash, now + 21 * 60 * 1000),
    )
  })

  test('opens for its idea and hash until it runs out', () => {
    const a = parts(imageAddress(secret, 'idea-1', hash, now))
    expect(a.idea).toBe('idea-1')
    expect(imageSignatureOk(secret, 'idea-1', hash, a.e, a.s, now)).toBe(true)
    expect(imageSignatureOk(secret, 'idea-1', hash, a.e, a.s, imageExpiry(now) + 1)).toBe(false)
  })

  test('not for another idea or hash, another secret, a later expiry, or nothing', () => {
    const a = parts(imageAddress(secret, 'idea-1', hash, now))
    expect(imageSignatureOk(secret, 'idea-2', hash, a.e, a.s, now)).toBe(false)
    expect(imageSignatureOk(secret, 'idea-1', 'b'.repeat(64), a.e, a.s, now)).toBe(false)
    expect(imageSignatureOk(`${secret}x`, 'idea-1', hash, a.e, a.s, now)).toBe(false)
    expect(imageSignatureOk(secret, 'idea-1', hash, String(Number(a.e) + 1000), a.s, now)).toBe(false)
    // an expiry far off isn't one we'd make, even signed
    expect(imageSignatureOk(secret, 'idea-1', hash, String(now + 3 * 3600_000), a.s, now)).toBe(false)
    expect(imageSignatureOk(secret, 'idea-1', hash, null, null, now)).toBe(false)
  })
})
