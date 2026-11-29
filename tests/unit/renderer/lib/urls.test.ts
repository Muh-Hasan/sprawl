import { describe, expect, it } from 'vitest'
import {
  domainLetter,
  domainOf,
  linkLabel,
  normalizeUrl,
  pastedUrl,
} from '../../../../src/renderer/lib/urls'
import { moveItem } from '../../../../src/renderer/lib/reorder'

describe('normalizeUrl', () => {
  it('keeps http, https and mailto links', () => {
    expect(normalizeUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(normalizeUrl(' http://x.dev ')).toBe('http://x.dev')
    expect(normalizeUrl('mailto:a@b.dev')).toBe('mailto:a@b.dev')
  })

  it('adds https:// to a bare domain', () => {
    expect(normalizeUrl('github.com/sprawl')).toBe('https://github.com/sprawl')
    expect(normalizeUrl('www.example.com')).toBe('https://www.example.com')
  })

  it('refuses other schemes and things that are not links', () => {
    for (const bad of [
      'javascript:alert(1)',
      'file:///C:/x',
      'ftp://x.dev',
      'hello',
      'a b.com',
      '',
    ])
      expect(normalizeUrl(bad)).toBeNull()
  })
})

describe('domains', () => {
  it('shows the host without www, and the address of a mailto', () => {
    expect(domainOf('https://www.github.com/x')).toBe('github.com')
    expect(domainOf('mailto:a@b.dev')).toBe('a@b.dev')
    expect(domainLetter('https://www.github.com/x')).toBe('G')
  })
})

describe('pastedUrl (a paste on the canvas)', () => {
  it('takes one http, https or mailto link, or a www. address', () => {
    expect(pastedUrl('  https://github.com/sprawl\n')).toBe('https://github.com/sprawl')
    expect(pastedUrl('mailto:a@b.dev')).toBe('mailto:a@b.dev')
    expect(pastedUrl('www.example.com/x')).toBe('https://www.example.com/x')
  })

  it('leaves text, bare names and other schemes as text', () => {
    for (const text of [
      'notes.txt',
      'example.com',
      'see https://x.dev',
      'https://a.dev\nhttps://b.dev',
      'javascript:alert(1)',
      'file:///C:/x',
      '',
    ])
      expect(pastedUrl(text)).toBeNull()
  })
})

describe('linkLabel', () => {
  it('shows the address without its scheme, www. or a trailing slash', () => {
    expect(linkLabel('https://www.github.com/')).toBe('github.com')
    expect(linkLabel('https://github.com/a/b/?q=1#top')).toBe('github.com/a/b/?q=1#top')
    expect(linkLabel('http://localhost:5173/x/')).toBe('localhost:5173/x')
    expect(linkLabel('https://x.dev/caf%C3%A9')).toBe('x.dev/café')
    expect(linkLabel('mailto:a@b.dev')).toBe('a@b.dev')
  })
})

describe('moveItem (link reordering)', () => {
  const list = ['a', 'b', 'c', 'd']

  it('moves an item down and up', () => {
    expect(moveItem(list, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(list, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
  })

  it('leaves the list alone for a no-op or an out-of-range index', () => {
    expect(moveItem(list, 1, 1)).toEqual(list)
    expect(moveItem(list, -1, 2)).toEqual(list)
    expect(moveItem(list, 1, 9)).toEqual(list)
  })

  it('never changes the input', () => {
    const input = [...list]
    moveItem(input, 0, 3)
    expect(input).toEqual(list)
  })
})
