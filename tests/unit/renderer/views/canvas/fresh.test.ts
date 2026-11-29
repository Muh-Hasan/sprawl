import { describe, expect, it } from 'vitest'
import {
  markFresh,
  markRemoved,
  takeFresh,
  takeRemoved,
} from '../../../../../src/renderer/views/canvas/fresh'

describe('fresh and removed cards', () => {
  it('answers once each', () => {
    markFresh('a')
    expect(takeFresh('a')).toBe(true)
    expect(takeFresh('a')).toBe(false)
    markRemoved('b')
    expect(takeRemoved('b')).toBe(true)
    expect(takeRemoved('b')).toBe(false)
  })

  it('a card deleted and brought back pops in rather than leaving', () => {
    markRemoved('c')
    markFresh('c')
    expect(takeRemoved('c')).toBe(false)
    expect(takeFresh('c')).toBe(true)
  })

  it('a card made and deleted before it was drawn leaves', () => {
    markFresh('d')
    markRemoved('d')
    expect(takeFresh('d')).toBe(false)
    expect(takeRemoved('d')).toBe(true)
  })
})
