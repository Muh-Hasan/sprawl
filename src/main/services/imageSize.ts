/**
 * Reads an image's pixel size from its header, for PNG, JPEG, GIF and WebP (the formats a
 * screenshot or a pasted image comes in). Anything else, or a header that doesn't parse, gives
 * null: the image still works, it just has no stored size.
 */
export function imageSize(data: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const at = (i: number): number => data[i] ?? 0
  const ascii = (start: number, text: string): boolean =>
    [...text].every((c, i) => at(start + i) === c.charCodeAt(0))
  const sized = (width: number, height: number) =>
    width > 0 && height > 0 ? { width, height } : null

  try {
    // PNG: the signature, then IHDR's width and height (big endian).
    if (ascii(1, 'PNG') && at(0) === 0x89 && ascii(12, 'IHDR')) {
      return sized(view.getUint32(16), view.getUint32(20))
    }
    // GIF: the logical screen size (little endian).
    if (ascii(0, 'GIF8')) return sized(view.getUint16(6, true), view.getUint16(8, true))
    // WebP: a RIFF container with one of three chunk kinds.
    if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return webpSize(view, ascii)
    // JPEG: walk the segments to the first start-of-frame.
    if (at(0) === 0xff && at(1) === 0xd8) return jpegSize(view)
  } catch {
    // A truncated header reads past the end.
  }
  return null
}

function webpSize(
  view: DataView,
  ascii: (start: number, text: string) => boolean,
): { width: number; height: number } | null {
  const u24 = (i: number): number =>
    view.getUint8(i) | (view.getUint8(i + 1) << 8) | (view.getUint8(i + 2) << 16)
  if (ascii(12, 'VP8X')) return { width: u24(24) + 1, height: u24(27) + 1 }
  if (ascii(12, 'VP8L')) {
    const bits = view.getUint32(21, true)
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  if (ascii(12, 'VP8 ')) {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
  }
  return null
}

/** SOF markers: every 0xC0–0xCF except DHT (C4), JPG (C8) and DAC (CC). */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function jpegSize(view: DataView): { width: number; height: number } | null {
  let i = 2
  while (i + 9 < view.byteLength) {
    if (view.getUint8(i) !== 0xff) return null
    const marker = view.getUint8(i + 1)
    if (marker === 0xff) {
      i++ // fill byte
      continue
    }
    if (SOF.has(marker)) {
      const height = view.getUint16(i + 5)
      const width = view.getUint16(i + 7)
      return width > 0 && height > 0 ? { width, height } : null
    }
    i += 2 + view.getUint16(i + 2)
  }
  return null
}
