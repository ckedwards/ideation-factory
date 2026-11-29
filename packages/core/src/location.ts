// Where a photo was taken, cut out of it before it's stored (docs: Image uploads, choice 5A): a phone
// photo dropped into an idea shouldn't tell every reader where it was taken. Only the GPS part of a
// JPEG's EXIF data goes; the rest stays, which way up the photo is included, and so do its pixels,
// byte for byte. Images uploaded in the browser only: the cli sends a file as it is on disk, or the
// server's copy would differ from the repository's.
//
// In the EXIF data (an APP1 segment holding a TIFF structure), the first directory's GPSInfo entry
// points at a directory of GPS tags. The entry is taken out of the first directory, and the GPS
// directory, with every value it points to, is overwritten with zeros: nothing of it is left to read.
// An XMP segment that names GPS tags (some phones write the place there too) is taken out whole.

const GPS_INFO = 0x8825
// a TIFF value's size in bytes, by its type
const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 }

/** A JPEG with no location in it; any other bytes, or a JPEG with none, as they are. */
export function withoutLocation(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes
  }
  const out = new Uint8Array(bytes)
  const keep: Array<[number, number]> = []
  let changed = false
  let at = 2
  keep.push([0, 2])
  while (at + 4 <= out.length) {
    if (out[at] !== 0xff) {
      break
    }
    const marker = out[at + 1]!
    // the image data from here on: kept as it is
    if (marker === 0xda || marker === 0xd9) {
      break
    }
    const length = (out[at + 2]! << 8) | out[at + 3]!
    const end = at + 2 + length
    if (length < 2 || end > out.length) {
      break
    }
    if (marker === 0xe1) {
      const body = at + 4
      if (ascii(out, body, 6) === 'Exif\0\0') {
        changed = removeGps(out, body + 6, end) || changed
      } else if (
        ascii(out, body, 29) === 'http://ns.adobe.com/xap/1.0/\0' &&
        /exif:GPS/.test(ascii(out, body, end - body))
      ) {
        // the place, in XMP: the segment goes
        changed = true
        at = end
        continue
      }
    }
    keep.push([at, end])
    at = end
  }
  if (!changed) {
    return bytes
  }
  keep.push([at, out.length])
  const size = keep.reduce((n, [from, to]) => n + (to - from), 0)
  const result = new Uint8Array(size)
  let to = 0
  for (const [from, until] of keep) {
    result.set(out.subarray(from, until), to)
    to += until - from
  }
  return result
}

/** Takes the GPS directory out of the TIFF structure at `tiff` (to `end`), in place; whether there was one. */
function removeGps(b: Uint8Array, tiff: number, end: number): boolean {
  const little = ascii(b, tiff, 2) === 'II'
  if (!little && ascii(b, tiff, 2) !== 'MM') {
    return false
  }
  const u16 = (at: number) => (little ? b[at]! | (b[at + 1]! << 8) : (b[at]! << 8) | b[at + 1]!)
  const u32 = (at: number) =>
    (little
      ? b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)
      : (b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0
  const inside = (at: number, length: number) => at >= tiff && at + length <= end
  const ifd0 = tiff + u32(tiff + 4)
  if (!inside(ifd0, 2)) {
    return false
  }
  const count = u16(ifd0)
  const entries = ifd0 + 2
  if (!inside(entries, count * 12 + 4)) {
    return false
  }
  let found = -1
  for (let i = 0; i < count; i++) {
    if (u16(entries + i * 12) === GPS_INFO) {
      found = i
      break
    }
  }
  if (found < 0) {
    return false
  }
  // the GPS directory, and every value it points to, zeroed
  const gps = tiff + u32(entries + found * 12 + 8)
  if (inside(gps, 2)) {
    const n = u16(gps)
    if (inside(gps + 2, n * 12 + 4)) {
      for (let i = 0; i < n; i++) {
        const entry = gps + 2 + i * 12
        const size = (TYPE_SIZE[u16(entry + 2)] ?? 1) * u32(entry + 4)
        if (size > 4) {
          const value = tiff + u32(entry + 8)
          if (inside(value, size)) {
            b.fill(0, value, value + size)
          }
        }
      }
      b.fill(0, gps, gps + 2 + n * 12 + 4)
    }
  }
  // the entry out of the first directory: the ones after it up one, the count one less
  const from = entries + (found + 1) * 12
  const tail = entries + count * 12 + 4
  b.copyWithin(entries + found * 12, from, tail)
  b.fill(0, tail - 12, tail)
  const next = count - 1
  b[ifd0] = little ? next & 0xff : next >> 8
  b[ifd0 + 1] = little ? next >> 8 : next & 0xff
  return true
}

const latin1 = new TextDecoder('latin1')
function ascii(b: Uint8Array, at: number, length: number): string {
  return latin1.decode(b.subarray(at, Math.min(at + length, b.length)))
}
