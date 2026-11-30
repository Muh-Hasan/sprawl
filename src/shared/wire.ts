/**
 * How a `window.sprawl` call travels to main over the local HTTP transport.
 *
 * Plain inputs go as JSON. An input holding bytes (a pasted file, a drawing's thumbnail) goes
 * as one binary body, so nothing is base64-inflated:
 *
 *   [u32 LE: JSON length][JSON, with {"$bin": n} where the n-th byte array was][bytes 0][bytes 1]...
 *
 * Only plain objects, arrays and Uint8Arrays are walked; that is all the API sends.
 */

export const BINARY_CONTENT_TYPE = 'application/x-sprawl-call'

interface BinRef {
  $bin: number
  length: number
}

function isBinRef(value: unknown): value is BinRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as BinRef).$bin === 'number' &&
    typeof (value as BinRef).length === 'number' &&
    Object.keys(value).length === 2
  )
}

export interface EncodedCall {
  body: string | Uint8Array<ArrayBuffer>
  contentType: string
}

export function encodeCall(input: unknown): EncodedCall {
  const blobs: Uint8Array[] = []
  const json = JSON.stringify(input === undefined ? null : input, (_key, value: unknown) => {
    if (value instanceof Uint8Array) {
      blobs.push(value)
      return { $bin: blobs.length - 1, length: value.byteLength }
    }
    return value
  })
  if (blobs.length === 0) return { body: json, contentType: 'application/json' }
  const head = new TextEncoder().encode(json)
  const total = 4 + head.byteLength + blobs.reduce((n, b) => n + b.byteLength, 0)
  const out = new Uint8Array(total)
  new DataView(out.buffer).setUint32(0, head.byteLength, true)
  out.set(head, 4)
  let at = 4 + head.byteLength
  for (const blob of blobs) {
    out.set(blob, at)
    at += blob.byteLength
  }
  return { body: out, contentType: BINARY_CONTENT_TYPE }
}

/** The input `encodeCall` sent; `null` (no input) comes back as undefined, as IPC had it. */
export function decodeCall(body: Uint8Array, contentType: string | null): unknown {
  if (!contentType?.startsWith(BINARY_CONTENT_TYPE)) {
    const text = new TextDecoder().decode(body)
    const value: unknown = text ? JSON.parse(text) : null
    return value === null ? undefined : value
  }
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength)
  const jsonLength = view.getUint32(0, true)
  const json = new TextDecoder().decode(body.subarray(4, 4 + jsonLength))
  const offsets: number[] = []
  const parsed: unknown = JSON.parse(json, (_key, value: unknown) => {
    if (isBinRef(value)) offsets[value.$bin] = value.length
    return value
  })
  const blobs: Uint8Array[] = []
  let at = 4 + jsonLength
  for (const length of offsets) {
    if (at + length > body.byteLength) throw new Error('Truncated call body')
    blobs.push(body.slice(at, at + length))
    at += length
  }
  const restore = (value: unknown): unknown => {
    if (isBinRef(value)) return blobs[value.$bin]
    if (Array.isArray(value)) return value.map(restore)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, restore(v)]))
    }
    return value
  }
  const value = restore(parsed)
  return value === null ? undefined : value
}

/** One main -> renderer event on the events socket. */
export interface WireEvent {
  event: string
  payload: unknown
}
