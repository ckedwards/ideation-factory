// Where a photo was taken, cut out of it (location.ts).
import { describe, expect, test } from 'bun:test'
import { readImage } from './images.ts'
import { withoutLocation } from './location.ts'

const fixture = async (name: string) =>
  new Uint8Array(await Bun.file(new URL(`./fixtures/images/${name}`, import.meta.url)).arrayBuffer())

/** The first directory's entries in a JPEG's EXIF data (a little-endian one, as the fixtures are): tag → value. */
function ifd0(bytes: Uint8Array): Map<number, number> {
  let at = 2
  while (!(bytes[at + 1] === 0xe1 && String.fromCharCode(...bytes.subarray(at + 4, at + 10)) === 'Exif\0\0')) {
    at += 2 + ((bytes[at + 2]! << 8) | bytes[at + 3]!)
  }
  const tiff = at + 10
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  const first = tiff + view.getUint32(tiff + 4, true)
  const out = new Map<number, number>()
  for (let i = 0; i < view.getUint16(first, true); i++) {
    const entry = first + 2 + i * 12
    out.set(view.getUint16(entry, true), view.getUint16(entry + 8, true))
  }
  return out
}
/** Whether these bytes appear in a row anywhere. */
const contains = (bytes: Uint8Array, run: number[]) => bytes.some((_, i) => run.every((b, j) => bytes[i + j] === b))

describe('a photo’s location', () => {
  test('cut out: the GPS directory gone, which way up it is kept, the picture as it was', async () => {
    const photo = await fixture('gps.jpg')
    expect(ifd0(photo).has(0x8825)).toBe(true)
    // its latitude's seconds, 1234/100, as the file has them
    const seconds = [0xd2, 0x04, 0, 0, 0x64, 0, 0, 0]
    expect(contains(photo, seconds)).toBe(true)

    const cut = withoutLocation(photo)
    expect(ifd0(cut).has(0x8825)).toBe(false)
    expect(contains(cut, seconds)).toBe(false)
    expect(contains(cut, [...new TextEncoder().encode('FieldCam')])).toBe(true)
    // turned on its side (orientation 6), still
    expect(ifd0(cut).get(0x0112)).toBe(6)
    expect(readImage(cut)).toEqual(readImage(photo))
    // nothing else moved: the same length, the image data the same
    expect(cut.length).toBe(photo.length)
    const scan = photo.findIndex((b, i) => b === 0xff && photo[i + 1] === 0xda)
    expect(cut.subarray(scan)).toEqual(photo.subarray(scan))
  })

  test('a photo with no location, or another kind of image, as it is', async () => {
    const plain = await fixture('no-gps.jpg')
    expect(withoutLocation(plain)).toBe(plain)
    const png = await fixture('3x2.png')
    expect(withoutLocation(png)).toBe(png)
  })

  test('an XMP segment naming GPS tags goes whole', async () => {
    const photo = await fixture('no-gps.jpg')
    const xmp = new TextEncoder().encode(
      'http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description exif:GPSLatitude="51,30.2N"/></x:xmpmeta>',
    )
    const segment = new Uint8Array([0xff, 0xe1, (xmp.length + 2) >> 8, (xmp.length + 2) & 0xff, ...xmp])
    const withXmp = new Uint8Array([...photo.subarray(0, 2), ...segment, ...photo.subarray(2)])
    const cut = withoutLocation(withXmp)
    expect(cut.length).toBe(photo.length)
    expect(new TextDecoder().decode(cut).includes('GPSLatitude')).toBe(false)
  })
})
