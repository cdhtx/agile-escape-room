import { describe, it, expect } from 'vitest'
import { serializeClack, parseClack, ClackFormatError, sanitizeFileName, fileNameFor } from '@/lib/clack/format'
import { createBlankDocument } from '@/lib/clack/storage'

function rich() {
  const d = createBlankDocument('My Novel')
  d.content = {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1, align: 'center' }, content: [{ type: 'text', text: 'Chapter One' }] },
      {
        type: 'paragraph',
        attrs: { align: 'left' },
        content: [
          { type: 'text', text: 'Hello ', marks: [{ type: 'bold' }] },
          { type: 'text', text: 'world', marks: [{ type: 'italic' }, { type: 'font', attrs: { family: 'Georgia', size: 14 } }] },
        ],
      },
      { type: 'scene_break' },
      { type: 'page_break' },
      { type: 'paragraph', attrs: { align: 'left' } },
    ],
  }
  d.pageSetup = { size: 'a4', margins: { top: 1.5, right: 1, bottom: 1, left: 1.25 } }
  d.selection = { anchor: 3, head: 5 }
  d.epub = { title: 'T', author: 'A', language: 'en' }
  d.destination = { kind: 'file', name: 'x.clack' }
  return d
}

function wrap(document: unknown, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ format: 'clack', version: 1, savedAt: 'x', app: 'Clack', document, ...extra })
}
const base = () => ({ title: 't', content: { type: 'doc', content: [{ type: 'paragraph' }] } })

function code(fn: () => unknown) {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(ClackFormatError)
    return (e as ClackFormatError).code
  }
  return null
}

describe('clack format', () => {
  it('round-trips', () => {
    const d = rich()
    const text = serializeClack(d)
    const raw = JSON.parse(text)
    expect(raw.format).toBe('clack')
    expect(raw.document.id).toBeUndefined()
    expect(raw.document.destination).toBeUndefined()
    const p = parseClack(text)
    expect(p.title).toBe('My Novel')
    expect(p.content).toEqual(d.content)
    expect(p.pageSetup).toEqual(d.pageSetup)
    expect(p.defaultFont).toEqual(d.defaultFont)
    expect(p.selection).toEqual({ anchor: 3, head: 5 })
    expect(p.epub).toEqual(d.epub)
  })

  it('error codes', () => {
    expect(code(() => parseClack('nope{'))).toBe('not-json')
    expect(code(() => parseClack('[]'))).toBe('not-clack')
    expect(code(() => parseClack('{"format":"other"}'))).toBe('not-clack')
    expect(code(() => parseClack(wrap(base(), { version: 2 })))).toBe('unsupported-version')
    expect(code(() => parseClack(wrap({ ...base(), content: { type: 'doc', content: [{ type: 'bogus' }] } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap({ ...base(), content: { type: 'doc', content: [] } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap(base()), { maxBytes: 10 }))).toBe('too-large')
  })

  it('validates page setup and font, fills defaults', () => {
    const p = parseClack(wrap(base()))
    expect(p.pageSetup.size).toBe('letter')
    expect(p.defaultFont.size).toBe(12)
    expect(code(() => parseClack(wrap({ ...base(), pageSetup: { size: 'legal' } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap({ ...base(), pageSetup: { margins: { top: 4 } } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap({ ...base(), pageSetup: { margins: { top: '1' } } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap({ ...base(), defaultFont: { size: 100 } })))).toBe('invalid-content')
    expect(code(() => parseClack(wrap({ ...base(), defaultFont: { family: 5 } })))).toBe('invalid-content')
  })

  it('file names', () => {
    expect(sanitizeFileName('a/b:c*?')).toBe('a b c')
    expect(sanitizeFileName('')).toBe('Untitled')
    expect(sanitizeFileName('...')).toBe('Untitled')
    expect(sanitizeFileName('x'.repeat(200)).length).toBeLessThanOrEqual(80)
    expect(fileNameFor('My Book')).toBe('My Book.clack')
  })
})
