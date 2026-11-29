import { describe, expect, it } from 'vitest'
import {
  attachmentUrl,
  parseAttachmentUrl,
  parseFileUrl,
  thumbUrl,
} from '../../../src/shared/attachments'

describe('attachment URLs', () => {
  it('round-trips an id', () => {
    expect(attachmentUrl('V1StGXR8_Z5jdHi6B-myT')).toBe(
      'sprawl-file://attachment/V1StGXR8_Z5jdHi6B-myT',
    )
    expect(parseAttachmentUrl(attachmentUrl('V1StGXR8_Z5jdHi6B-myT'))).toBe('V1StGXR8_Z5jdHi6B-myT')
  })

  it('is null for any other URL', () => {
    for (const url of [
      'https://example.com/attachment/abc',
      'sprawl-file://thumb/abc',
      'sprawl-file://attachment/',
      'sprawl-file://attachment/a/b',
      'sprawl-file://attachment/..%2Fsprawl.db',
      'not a url',
    ]) {
      expect(parseAttachmentUrl(url), url).toBeNull()
    }
  })
})

describe('thumbnail URLs', () => {
  it('carry the version and parse back to the drawing', () => {
    expect(thumbUrl('d_1', 1234)).toBe('sprawl-file://thumb/d_1?v=1234')
    expect(parseFileUrl(thumbUrl('d_1', 1234))).toEqual({ kind: 'thumb', id: 'd_1' })
  })

  it('are told apart from attachments', () => {
    expect(parseFileUrl(attachmentUrl('a1'))).toEqual({ kind: 'attachment', id: 'a1' })
    expect(parseFileUrl('sprawl-file://other/a1')).toBeNull()
    expect(parseFileUrl('sprawl-file://thumb/a/b')).toBeNull()
  })
})
