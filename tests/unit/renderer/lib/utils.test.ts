import { describe, expect, it } from 'vitest'
import { cn as shadcnCn } from 'cn'
import { cn } from '@/lib/utils'

describe('cn', () => {
  it('joins class names and drops falsy values', () => {
    expect(cn('a', false, undefined, 'b', null, '')).toBe('a b')
  })

  it('lets the later Tailwind class win a conflict', () => {
    expect(cn('px-2 text-sm', 'px-4')).toBe('text-sm px-4')
  })

  it("keeps Sprawl's own text sizes next to a text color", () => {
    expect(cn('text-xs text-muted-foreground', 'text-kbd text-subtle-foreground')).toBe(
      'text-kbd text-subtle-foreground',
    )
    for (const size of ['kbd', '2xs', 'editor', 'card-title', 'title', 'page-title']) {
      expect(cn(`text-${size}`, 'text-foreground')).toBe(`text-${size} text-foreground`)
    }
  })

  it("gives shadcn's bare `cn` import the same merger", () => {
    expect(shadcnCn('text-xs font-sans', 'font-mono text-kbd text-muted-foreground')).toBe(
      'font-mono text-kbd text-muted-foreground',
    )
  })
})
