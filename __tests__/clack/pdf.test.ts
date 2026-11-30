import { describe, it, expect } from 'vitest'
import { parseFamilies, pickFont, standardFamilyFor, encodable, baselineIn, fallbackSentence } from '@/lib/clack/export/pdf'

describe('pdf export helpers', () => {
  it('parses CSS font-family lists', () => {
    expect(parseFamilies('"Courier Prime", "Courier New", monospace')).toEqual(['Courier Prime', 'Courier New', 'monospace'])
    expect(parseFamilies("Georgia, serif")).toEqual(['Georgia', 'serif'])
    expect(parseFamilies("'Times New Roman'")).toEqual(['Times New Roman'])
  })

  it('embeds Courier Prime and maps other families to standard fonts', () => {
    expect(pickFont('"Courier Prime", "Courier New", monospace')).toEqual({ kind: 'embedded', family: 'Courier Prime' })
    expect(pickFont('"Courier New", Courier, monospace')).toMatchObject({ kind: 'standard', family: 'Courier', requested: 'Courier New' })
    expect(pickFont('Georgia, serif')).toMatchObject({ kind: 'standard', family: 'Times', requested: 'Georgia' })
    expect(pickFont('"Times New Roman", Times, serif')).toMatchObject({ kind: 'standard', family: 'Times' })
    expect(pickFont('Helvetica, Arial, sans-serif')).toMatchObject({ kind: 'standard', family: 'Helvetica' })
  })

  it('follows the browser fallback chain for unavailable families', () => {
    expect(pickFont('"Calibri", "Courier Prime", monospace', () => false)).toEqual({ kind: 'embedded', family: 'Courier Prime' })
    expect(pickFont('Georgia, serif', () => false)).toMatchObject({ kind: 'standard', family: 'Times', requested: 'Georgia' })
    expect(pickFont('"Georgia"', () => false)).toMatchObject({ kind: 'standard', family: 'Times', requested: 'Georgia' })
    expect(standardFamilyFor('Calibri')).toBe('Helvetica')
    expect(standardFamilyFor('Garamond')).toBe('Times')
  })

  it('substitutes unencodable characters', () => {
    const cs = new Set([...'abc '].map((c) => c.codePointAt(0)!))
    expect(encodable('a漢b', cs)).toEqual({ text: 'a?b', replaced: true })
    expect(encodable('abc', cs)).toEqual({ text: 'abc', replaced: false })
  })

  it('computes baselines', () => {
    expect(baselineIn(10, 20, 15, 5)).toBe(25)
    expect(baselineIn(0, 30, 15, 5)).toBe(20)
    expect(fallbackSentence('Georgia', 'Times')).toBe('Georgia isn’t embeddable, so the PDF uses Times instead.')
  })
})
