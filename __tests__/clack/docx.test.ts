import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { exportDocx } from '@/lib/clack/export/docx'
import type { ClackDocument, PMNode } from '@/lib/clack/types'

const t = (text: string, marks?: PMNode['marks']): PMNode => ({ type: 'text', text, ...(marks ? { marks } : {}) })

function makeDoc(overrides: Partial<ClackDocument> = {}): ClackDocument {
  return {
    id: 'd1',
    title: 'My Novel',
    content: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1, align: 'center' }, content: [t('Chapter One')] },
        { type: 'heading', attrs: { level: 2 }, content: [t('Sub')] },
        {
          type: 'paragraph',
          attrs: { align: 'justify' },
          content: [
            t('It was '),
            t('dark', [{ type: 'italic' }]),
            { type: 'hard_break' },
            t('big', [{ type: 'bold' }, { type: 'underline' }, { type: 'font', attrs: { family: 'Georgia', size: 14 } }]),
          ],
        },
        { type: 'paragraph' },
        { type: 'scene_break' },
        { type: 'page_break' },
        { type: 'paragraph', content: [t('After the break')] },
      ],
    },
    pageSetup: { size: 'a4', margins: { top: 1, right: 1.5, bottom: 0.75, left: 1.25 } },
    defaultFont: { family: 'Courier Prime', size: 12 },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as ArrayBuffer)
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(blob)
  })
}

async function read(doc: ClackDocument, file: string): Promise<string> {
  const blob = await exportDocx(doc)
  const zip = await JSZip.loadAsync(await blobToArrayBuffer(blob))
  return zip.file(file)!.async('string')
}

describe('exportDocx', () => {
  it('writes content, styles and breaks', async () => {
    const xml = await read(makeDoc(), 'word/document.xml')
    expect(xml).toContain('Chapter One')
    expect(xml).toContain('After the break')
    expect(xml).toContain('w:val="Heading1"')
    expect(xml).toContain('w:val="Heading2"')
    expect(xml).toContain('<w:i/>')
    expect(xml).toContain('<w:b/>')
    expect(xml).toContain('<w:u w:val="single"/>')
    expect(xml).toContain('w:jc w:val="center"')
    expect(xml).toContain('w:jc w:val="both"')
    expect(xml).toContain('w:br w:type="page"')
    expect(xml).toMatch(/<w:br\s*\/>/)
    expect(xml).toContain('*   *   *')
    expect(xml).toContain('w:ascii="Georgia"')
    expect(xml).toContain('<w:sz w:val="28"/>')
  })

  it('keeps empty paragraphs', async () => {
    const xml = await read(makeDoc(), 'word/document.xml')
    // one <w:p> per block, including the empty paragraph (<w:p/>)
    expect((xml.match(/<w:p[ >/]/g) ?? []).length).toBe(7)
  })

  it('sets A4 page size and margins in twips', async () => {
    const xml = await read(makeDoc(), 'word/document.xml')
    expect(xml).toMatch(/<w:pgSz[^>]*w:w="11909"/)
    expect(xml).toMatch(/<w:pgSz[^>]*w:h="16834"/)
    expect(xml).toContain('w:top="1440"')
    expect(xml).toContain('w:right="2160"')
    expect(xml).toContain('w:bottom="1080"')
    expect(xml).toContain('w:left="1800"')
  })

  it('uses letter size and default font', async () => {
    const doc = makeDoc({ pageSetup: { size: 'letter', margins: { top: 1, right: 1, bottom: 1, left: 1 } } })
    const xml = await read(doc, 'word/document.xml')
    expect(xml).toMatch(/<w:pgSz[^>]*w:w="12240"/)
    expect(xml).toMatch(/<w:pgSz[^>]*w:h="15840"/)
    const styles = await read(doc, 'word/styles.xml')
    expect(styles).toContain('Courier Prime')
    expect(styles).toContain('<w:sz w:val="24"/>')
  })

  it('sets title in core properties', async () => {
    const core = await read(makeDoc(), 'docProps/core.xml')
    expect(core).toContain('My Novel')
  })
})
