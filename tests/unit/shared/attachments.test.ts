import { describe, expect, it } from 'vitest'
import { attachmentUrl, parseAttachmentUrl } from '../../../src/shared/attachments'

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
