import type { SearchSpan } from '@shared/types'

/**
 * The text side of search (PRODUCT §3.6): turning what was typed into FTS5 terms, and marking the
 * matched words in a result's title and snippet. Words are split and folded the way the index's
 * tokenizer does it (`unicode61 remove_diacritics 2`): a word is a run of letters, digits and
 * marks, compared without case or accents, and a typed word matches any word it starts.
 */

/** Only this many words of a query are searched for; more doesn't narrow anything real. */
const MAX_TERMS = 16

/** How many words a snippet keeps, and how many of them come before the first match. */
export const SNIPPET_WORDS = 16
const SNIPPET_LEAD = 3

const WORD = /[\p{L}\p{N}\p{M}]+/gu

/** The words of what was typed, the first 16 at most. */
function typedWords(input: string): string[] {
  return (input.match(WORD) ?? []).slice(0, MAX_TERMS)
}

/** The typed words as `markWords` and `snippet` take them: folded (see `fold`). */
export function queryTerms(input: string): string[] {
  return typedWords(input).map(fold)
}

/**
 * Turns the words typed into FTS5 query terms: each quoted (so `AND`, `NEAR`, `*` and quotes are
 * just text) and matched as a prefix, all of them required. Null when there's no word. The words
 * go in as typed: the tokenizer folds them itself.
 */
export function toFtsQuery(input: string): string | null {
  const words = typedWords(input)
  if (words.length === 0) return null
  return words.map((word) => `"${word}"*`).join(' ')
}

/**
 * A word as the index compares it: lower case, without the accents of Latin letters (the marks
 * other scripts spell with stay).
 */
export function fold(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .normalize('NFC')
}

interface Word {
  start: number
  end: number
  /** Which query terms it matches, as a bit per term. */
  hits: number
}

function wordsOf(text: string, terms: readonly string[]): Word[] {
  const words: Word[] = []
  for (const match of text.matchAll(WORD)) {
    const folded = fold(match[0])
    let hits = 0
    terms.forEach((term, i) => {
      if (folded.startsWith(term)) hits |= 1 << i
    })
    words.push({ start: match.index, end: match.index + match[0].length, hits })
  }
  return words
}

/** The text from `from` to `to`, with the matched words marked and whitespace runs as one space. */
function spansOf(text: string, words: readonly Word[], from: number, to: number): SearchSpan[] {
  const spans: SearchSpan[] = []
  const push = (part: string, hit: boolean): void => {
    const flat = part.replace(/\s+/g, ' ')
    if (flat === '') return
    const last = spans.at(-1)
    if (last && last.hit === hit) last.text += flat
    else spans.push({ text: flat, hit })
  }
  let at = from
  for (const word of words) {
    if (word.hits === 0 || word.end <= from || word.start >= to) continue
    push(text.slice(at, word.start), false)
    push(text.slice(word.start, word.end), true)
    at = word.end
  }
  push(text.slice(at, to), false)
  return spans
}

/** The whole text (a title), with the words matching any of the terms marked. */
export function markWords(text: string, terms: readonly string[]): SearchSpan[] {
  return spansOf(text, wordsOf(text, terms), 0, text.length)
}

/**
 * The best stretch of `text` for the terms, on one line: the `SNIPPET_WORDS` words that match the
 * most different terms (then the most words), starting a few words before the first match, with
 * "…" where text was cut off. With no match, the start of the text.
 */
export function snippet(text: string, terms: readonly string[]): SearchSpan[] {
  const words = wordsOf(text, terms)
  if (words.length === 0) return []
  const count = (bits: number): number => {
    let n = 0
    for (let b = bits; b !== 0; b &= b - 1) n++
    return n
  }
  let best = { first: 0, distinct: 0, total: 0 }
  words.forEach((word, i) => {
    if (word.hits === 0) return
    const first = Math.max(0, Math.min(i - SNIPPET_LEAD, words.length - SNIPPET_WORDS))
    let bits = 0
    let total = 0
    for (const w of words.slice(first, first + SNIPPET_WORDS)) {
      bits |= w.hits
      if (w.hits !== 0) total++
    }
    const distinct = count(bits)
    if (distinct > best.distinct || (distinct === best.distinct && total > best.total)) {
      best = { first, distinct, total }
    }
  })
  const last = Math.min(words.length, best.first + SNIPPET_WORDS) - 1
  const from = best.first === 0 ? 0 : words[best.first]!.start
  const to = last === words.length - 1 ? text.length : words[last]!.end
  const spans = spansOf(text, words, from, to)
  const head = spans[0]
  const tail = spans.at(-1)
  if (head && !head.hit) head.text = head.text.trimStart()
  if (tail && !tail.hit) tail.text = tail.text.trimEnd()
  if (best.first > 0) {
    if (head && !head.hit) head.text = `…${head.text}`
    else spans.unshift({ text: '…', hit: false })
  }
  if (last < words.length - 1) {
    if (tail && !tail.hit) tail.text = `${tail.text}…`
    else spans.push({ text: '…', hit: false })
  }
  return spans.filter((span) => span.text !== '')
}
