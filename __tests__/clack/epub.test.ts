import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { exportEpub, splitChapters, type EpubOptions } from '@/lib/clack/export/epub'
import type { ClackDocument, PMNode } from '@/lib/clack/types'

const t = (text: string, marks?: PMNode['marks']): PMNode => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...c: PMNode[]): PMNode => ({ type: 'paragraph', content: c })
const h = (level: number, text: string): PMNode => ({ type: 'heading', attrs: { level }, content: [t(text)] })

function mkdoc(content: PMNode[], title = 'Book'): ClackDocument {
  return {
    id: 'x',
    title,
    content: { type: 'doc', content },
    pageSetup: { size: 'letter', margins: { top: 1, right: 1, bottom: 1, left: 1 } },
    defaultFont: { family: 'Courier Prime', size: 12 },
    createdAt: '',
    updatedAt: '',
  }
}

const opts: EpubOptions = {
  title: 'My Book',
  author: 'Ann Author',
  language: 'en',
  identifier: 'urn:uuid:12345678-1234-1234-1234-123456789abc',
  modified: new Date('2026-01-02T03:04:05.678Z'),
}
const PNG = Uint8Array.from(
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'),
)

// The shared jsdom setup file requires a window, and jsdom's Blob lacks arrayBuffer().
function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then((b) => new Uint8Array(b))
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer))
    r.onerror = () => reject(r.error)
    r.readAsArrayBuffer(blob)
  })
}

async function open(doc: ClackDocument, o: EpubOptions = opts) {
  const blob = await exportEpub(doc, o)
  const bytes = await blobBytes(blob)
  const zip = await JSZip.loadAsync(bytes)
  const text = (name: string) => zip.file(name)!.async('string')
  return { blob, bytes, zip, text }
}

const full = mkdoc([
  p(t('Dedication text')),
  { type: 'page_break' },
  h(1, 'One'),
  p(t('It was a '), t('dark', [{ type: 'italic' }]), t(' night, '), t('loud', [{ type: 'bold' }]), t(' '), t('u', [{ type: 'underline' }])),
  p(),
  h(2, 'Sub A'),
  p(t('a'), { type: 'hard_break' }, t('b')),
  h(3, 'Sub B'),
  { type: 'scene_break' },
  { type: 'paragraph', attrs: { align: 'center' }, content: [t('mid')] },
  { type: 'page_break' },
  h(1, 'Two'),
  p(t('end')),
])

describe('splitChapters', () => {
  it('creates front matter and chapters', () => {
    const s = splitChapters(full)
    expect(s.map((x) => [x.kind, x.title])).toEqual([
      ['front', 'Front Matter'],
      ['chapter', 'One'],
      ['chapter', 'Two'],
    ])
  })
  it('omits empty front matter', () => {
    const s = splitChapters(mkdoc([p(), { type: 'page_break' }, h(1, 'A')]))
    expect(s.map((x) => x.kind)).toEqual(['chapter'])
  })
  it('falls back to a single book section', () => {
    expect(splitChapters(mkdoc([p(t('x'))], 'T'))).toMatchObject([{ kind: 'book', title: 'T' }])
  })
})

describe('exportEpub', () => {
  it('writes mimetype first and stored', async () => {
    const { bytes, blob } = await open(full)
    expect(blob.type).toBe('application/epub+zip')
    const dv = new DataView(bytes.buffer, bytes.byteOffset)
    expect(dv.getUint32(0, true)).toBe(0x04034b50)
    expect(dv.getUint16(8, true)).toBe(0) // STORED
    const nameLen = dv.getUint16(26, true)
    const extraLen = dv.getUint16(28, true)
    expect(extraLen).toBe(0)
    expect(new TextDecoder().decode(bytes.slice(30, 30 + nameLen))).toBe('mimetype')
    expect(new TextDecoder().decode(bytes.slice(30 + nameLen, 30 + nameLen + 20))).toBe('application/epub+zip')
  })

  it('exports front matter, chapters, subheadings, scene break, italic; excludes page breaks', async () => {
    const { zip, text } = await open(full)
    const names = Object.keys(zip.files)
    expect(names).toEqual(expect.arrayContaining(['META-INF/container.xml', 'OEBPS/content.opf', 'OEBPS/nav.xhtml', 'OEBPS/toc.ncx']))
    const opf = await text('OEBPS/content.opf')
    expect(opf).toContain('<dc:title>My Book</dc:title>')
    expect(opf).toContain('<dc:creator>Ann Author</dc:creator>')
    expect(opf).toContain('<dc:language>en</dc:language>')
    expect(opf).toContain('<dc:identifier id="book-id">urn:uuid:12345678-1234-1234-1234-123456789abc</dc:identifier>')
    expect(opf).toContain('<meta property="dcterms:modified">2026-01-02T03:04:05Z</meta>')
    expect(opf).toContain('<spine toc="ncx">')
    expect(opf).toContain('properties="nav"')
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])
    expect(spine).toEqual(['s0', 's1', 's2'])
    expect(opf).not.toContain('cover')

    const front = await text('OEBPS/front-matter.xhtml')
    expect(front).toContain('<p>Dedication text</p>')
    const ch1 = await text('OEBPS/chapter-001.xhtml')
    expect(ch1).toContain('<h1 id="ch-1">One</h1>')
    expect(ch1).toContain('<em>dark</em>')
    expect(ch1).toContain('<strong>loud</strong>')
    expect(ch1).toContain('<span class="underline">u</span>')
    expect(ch1).toContain('<h2 id="sub-1-1">Sub A</h2>')
    expect(ch1).toContain('<h3 id="sub-1-2">Sub B</h3>')
    expect(ch1).toContain('a<br/>b')
    expect(ch1).toContain('<hr class="scene-break"/>')
    expect(ch1).toContain('<p class="center">mid</p>')
    expect(ch1).not.toContain('<p></p>')
    expect(ch1).not.toMatch(/page-break|page_break/)
    expect(ch1).not.toContain('Two')
    expect(await text('OEBPS/chapter-002.xhtml')).toContain('<h1 id="ch-2">Two</h1>')

    const nav = await text('OEBPS/nav.xhtml')
    expect(nav).toContain('epub:type="toc"')
    expect(nav).toContain('epub:type="landmarks"')
    expect(nav).toContain('<a href="front-matter.xhtml">Front Matter</a>')
    expect(nav).toContain('<a href="chapter-001.xhtml">One</a>')
    expect(nav).toContain('<a href="chapter-001.xhtml#sub-1-1">Sub A</a>')
    expect(nav).toContain('<a href="chapter-002.xhtml">Two</a>')
    // H3 nested under H2 nested under chapter
    expect(nav.indexOf('Sub B')).toBeGreaterThan(nav.indexOf('Sub A'))
    expect(nav).toMatch(/Sub A<\/a>\s*<ol>\s*<li><a href="chapter-001.xhtml#sub-1-2">Sub B/)
    const ncx = await text('OEBPS/toc.ncx')
    expect(ncx).toContain('playOrder="5"')
    expect(ncx).toContain('<content src="chapter-001.xhtml#sub-1-1"/>')
  })

  it('falls back to a single section with one TOC entry', async () => {
    const { text, zip } = await open(mkdoc([p(t('Hello')), h(2, 'Sub'), p(t('x'))]))
    expect(Object.keys(zip.files).filter((n) => n.endsWith('.xhtml')).sort()).toEqual(['OEBPS/book.xhtml', 'OEBPS/nav.xhtml'])
    const nav = await text('OEBPS/nav.xhtml')
    expect(nav.match(/<li><a href="book.xhtml/g)).toHaveLength(1)
    expect(nav).toContain('>My Book</a>')
    expect(await text('OEBPS/book.xhtml')).toContain('<p>Hello</p>')
  })

  it('works without a cover and with a cover', async () => {
    const no = await open(full)
    expect(no.zip.file('OEBPS/cover.xhtml')).toBeNull()
    expect(await no.text('OEBPS/content.opf')).not.toContain('cover-image')

    const yes = await open(full, { ...opts, cover: { data: PNG, mediaType: 'image/png' } })
    const opf = await yes.text('OEBPS/content.opf')
    expect(opf).toContain('properties="cover-image"')
    expect(opf).toContain('href="images/cover.png" media-type="image/png"')
    const spine = [...opf.matchAll(/<itemref idref="([^"]+)"/g)].map((m) => m[1])
    expect(spine[0]).toBe('cover')
    expect(await yes.text('OEBPS/cover.xhtml')).toMatch(/<img src="images\/cover.png" alt="[^"]+"\/>/)
    expect(await yes.zip.file('OEBPS/images/cover.png')!.async('uint8array')).toEqual(PNG)
    expect(await yes.text('OEBPS/nav.xhtml')).toContain('epub:type="cover"')
    const jpg = await open(full, { ...opts, cover: { data: PNG, mediaType: 'image/jpeg' } })
    expect(jpg.zip.file('OEBPS/images/cover.jpg')).not.toBeNull()
  })

  it('escapes XML in text and metadata', async () => {
    const doc = mkdoc([h(1, 'A & <B>'), p(t('"q" & <tag> \u0001'))])
    const { text } = await open(doc, { ...opts, title: 'T & "U" <x>', author: "O'Neil & Co", language: 'en' })
    const opf = await text('OEBPS/content.opf')
    expect(opf).toContain('<dc:title>T &amp; &quot;U&quot; &lt;x&gt;</dc:title>')
    expect(opf).toContain('<dc:creator>O&apos;Neil &amp; Co</dc:creator>')
    const ch = await text('OEBPS/chapter-000.xhtml')
    expect(ch).toContain('<h1 id="ch-0">A &amp; &lt;B&gt;</h1>')
    expect(ch).toContain('<p>&quot;q&quot; &amp; &lt;tag&gt; </p>')
    expect(await text('OEBPS/nav.xhtml')).toContain('A &amp; &lt;B&gt;')
  })
})
