import JSZip from 'jszip'
import type { ClackDocument, PMNode } from '../types'

/**
 * EPUB 3 exporter (FR-14). Produces a reflowable EPUB with an EPUB3 nav document
 * plus an NCX for older readers (Kindle). Font family/size marks and page breaks
 * are not exported; the e-reader controls type.
 *
 * Structure:
 *  - Content before the first H1 becomes a "Front Matter" section (only when it
 *    has non-empty content). It is in the reading order and the TOC under the
 *    label FRONT_MATTER_LABEL.
 *  - Each H1 starts a new chapter file; H2/H3 become nested TOC entries.
 *  - With no H1 at all, one section is exported with one TOC entry (book title).
 */

export interface EpubOptions {
  title: string
  author: string
  language: string
  cover?: { data: Uint8Array; mediaType: 'image/jpeg' | 'image/png' }
  /** Defaults to a fresh `urn:uuid:...`. */
  identifier?: string
  /** Defaults to now. */
  modified?: Date
}

export const FRONT_MATTER_LABEL = 'Front Matter'

export interface EpubSection {
  kind: 'front' | 'chapter' | 'book'
  title: string
  /** Blocks of this section; for chapters the first block is the H1 heading. */
  blocks: PMNode[]
}

export interface TocEntry {
  title: string
  href: string
  children: TocEntry[]
}

// ---------------------------------------------------------------- helpers

// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

export function escapeXml(s: string): string {
  return s
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function plainText(node: PMNode): string {
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'hard_break') return ' '
  return (node.content ?? []).map(plainText).join('')
}

function cleanTitle(node: PMNode): string {
  return plainText(node).replace(/\s+/g, ' ').trim()
}

function headingLevel(node: PMNode): number {
  const l = Number(node.attrs?.level)
  return l === 2 ? 2 : l === 3 ? 3 : l >= 3 ? 3 : 1
}

function isEmptyParagraph(node: PMNode): boolean {
  return plainText(node).trim() === ''
}

/** True if the block contributes visible content to the ebook. */
function isMeaningful(node: PMNode): boolean {
  switch (node.type) {
    case 'scene_break':
      return true
    case 'paragraph':
    case 'heading':
      return !isEmptyParagraph(node)
    case 'page_break':
      return false
    default:
      return node.content ? !isEmptyParagraph(node) : false
  }
}

// ------------------------------------------------------- chapter splitting

/** Split a document into front matter / chapters, or one book section when there is no H1. */
export function splitChapters(doc: ClackDocument): EpubSection[] {
  const blocks = (doc.content?.content ?? []).filter((b) => b.type !== 'page_break')
  const isH1 = (b: PMNode) => b.type === 'heading' && headingLevel(b) === 1
  if (!blocks.some(isH1)) {
    return [{ kind: 'book', title: doc.title, blocks }]
  }
  const sections: EpubSection[] = []
  let front: PMNode[] = []
  let current: EpubSection | null = null
  let n = 0
  for (const b of blocks) {
    if (isH1(b)) {
      if (!current && front.some(isMeaningful)) {
        sections.push({ kind: 'front', title: FRONT_MATTER_LABEL, blocks: front })
      }
      n++
      current = { kind: 'chapter', title: cleanTitle(b) || `Chapter ${n}`, blocks: [b] }
      sections.push(current)
    } else if (current) {
      current.blocks.push(b)
    } else {
      front.push(b)
    }
  }
  front = []
  return sections
}

// ---------------------------------------------------------------- rendering

function renderInline(nodes: PMNode[] | undefined): string {
  let out = ''
  for (const n of nodes ?? []) {
    if (n.type === 'hard_break') {
      out += '<br/>'
      continue
    }
    if (n.type !== 'text' || !n.text) continue
    let html = escapeXml(n.text)
    const names = new Set((n.marks ?? []).map((m) => m.type))
    if (names.has('underline')) html = `<span class="underline">${html}</span>`
    if (names.has('italic')) html = `<em>${html}</em>`
    if (names.has('bold')) html = `<strong>${html}</strong>`
    out += html
  }
  return out
}

function alignClass(node: PMNode): string {
  const a = node.attrs?.align
  return a === 'center' || a === 'right' || a === 'justify' ? ` class="${a}"` : ''
}

interface RenderedSection {
  body: string
  /** Flat list of H2/H3 subheadings (with anchors) in document order. */
  subs: { level: 2 | 3; title: string; id: string }[]
  title: string
}

function renderSection(section: EpubSection, index: number): RenderedSection {
  const subs: RenderedSection['subs'] = []
  let body = ''
  let subN = 0
  for (const b of section.blocks) {
    if (b.type === 'heading') {
      const level = headingLevel(b)
      const title = cleanTitle(b)
      if (level === 1) {
        const text = renderInline(b.content) || escapeXml(section.title)
        body += `<h1 id="ch-${index}"${alignClass(b)}>${text}</h1>\n`
      } else if (title) {
        subN++
        const id = `sub-${index}-${subN}`
        subs.push({ level: level as 2 | 3, title, id })
        body += `<h${level} id="${id}"${alignClass(b)}>${renderInline(b.content)}</h${level}>\n`
      }
    } else if (b.type === 'paragraph') {
      if (isEmptyParagraph(b)) continue
      body += `<p${alignClass(b)}>${renderInline(b.content)}</p>\n`
    } else if (b.type === 'scene_break') {
      body += '<hr class="scene-break"/>\n'
    } else if (b.type !== 'page_break' && b.content && !isEmptyParagraph(b)) {
      body += `<p>${renderInline(b.content)}</p>\n`
    }
  }
  return { body, subs, title: section.title }
}

const CSS = `body { margin: 0; }
p { margin: 0; text-indent: 1.5em; }
h1 + p, h2 + p, h3 + p, hr + p, p.center, p.right { text-indent: 0; }
h1, h2, h3 { text-indent: 0; text-align: center; font-weight: bold; page-break-after: avoid; }
h1 { font-size: 1.5em; margin: 2em 0 1.5em; }
h2 { font-size: 1.25em; margin: 1.5em 0 1em; }
h3 { font-size: 1.1em; margin: 1.5em 0 1em; }
.center { text-align: center; }
.right { text-align: right; }
.justify { text-align: justify; }
.underline { text-decoration: underline; }
hr.scene-break { border: 0; border-top: 0.1em solid; width: 8em; margin: 1.5em auto; }
.cover { margin: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
`

function xhtmlDoc(title: string, lang: string, bodyAttrs: string, body: string): string {
  const l = escapeXml(lang)
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${l}" xml:lang="${l}">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body${bodyAttrs}>
${body}</body>
</html>
`
}

// -------------------------------------------------------------- TOC building

function buildToc(
  sections: EpubSection[],
  rendered: RenderedSection[],
  files: string[],
): TocEntry[] {
  // Single book section: exactly one TOC entry.
  if (sections.length === 1 && sections[0].kind === 'book') {
    return [{ title: sections[0].title, href: files[0], children: [] }]
  }
  return sections.map((s, i) => {
    const entry: TocEntry = { title: s.title, href: files[i], children: [] }
    let lastH2: TocEntry | null = null
    for (const sub of rendered[i].subs) {
      const child: TocEntry = { title: sub.title, href: `${files[i]}#${sub.id}`, children: [] }
      if (sub.level === 3 && lastH2) lastH2.children.push(child)
      else entry.children.push(child)
      if (sub.level === 2) lastH2 = child
    }
    return entry
  })
}

function navList(entries: TocEntry[], indent: string): string {
  const items = entries.map((e) => {
    const sub = e.children.length ? `\n${navList(e.children, indent + '    ')}\n${indent}  ` : ''
    return `${indent}  <li><a href="${escapeXml(e.href)}">${escapeXml(e.title)}</a>${sub}</li>`
  })
  return `${indent}<ol>\n${items.join('\n')}\n${indent}</ol>`
}

function tocDepth(entries: TocEntry[]): number {
  return entries.length ? 1 + Math.max(...entries.map((e) => tocDepth(e.children))) : 0
}

function ncxPoints(entries: TocEntry[], counter: { n: number }, indent: string): string {
  return entries
    .map((e) => {
      const n = ++counter.n
      const kids = e.children.length ? `\n${ncxPoints(e.children, counter, indent + '  ')}` : ''
      return `${indent}<navPoint id="np-${n}" playOrder="${n}">
${indent}  <navLabel><text>${escapeXml(e.title)}</text></navLabel>
${indent}  <content src="${escapeXml(e.href)}"/>${kids}
${indent}</navPoint>`
    })
    .join('\n')
}

// ------------------------------------------------------------------- export

function formatModified(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function makeIdentifier(id?: string): string {
  if (id && id.trim()) {
    const t = id.trim()
    return /^urn:/i.test(t) ? t : `urn:uuid:${t}`
  }
  return `urn:uuid:${globalThis.crypto.randomUUID()}`
}

/** Build the EPUB package as a Blob (`application/epub+zip`). */
export async function exportEpub(doc: ClackDocument, opts: EpubOptions): Promise<Blob> {
  const title = opts.title?.trim() || doc.title?.trim() || 'Untitled'
  const author = opts.author?.trim() || 'Unknown'
  const lang = opts.language?.trim() || 'en'
  const identifier = makeIdentifier(opts.identifier)
  const modified = formatModified(opts.modified ?? new Date())

  const sections = splitChapters({ ...doc, title })
  const rendered = sections.map((s, i) => renderSection(s, i))
  const files = sections.map((s, i) =>
    s.kind === 'book' ? 'book.xhtml' : s.kind === 'front' ? 'front-matter.xhtml' : `chapter-${String(i).padStart(3, '0')}.xhtml`,
  )
  const toc = buildToc(sections, rendered, files)

  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`,
    { compression: 'DEFLATE' },
  )

  const oebps = zip.folder('OEBPS')!
  oebps.file('style.css', CSS)
  sections.forEach((s, i) => {
    oebps.file(files[i], xhtmlDoc(s.title, lang, '', rendered[i].body))
  })

  // Cover
  let coverFile: string | undefined
  if (opts.cover) {
    const ext = opts.cover.mediaType === 'image/png' ? 'png' : 'jpg'
    coverFile = `images/cover.${ext}`
    oebps.file(coverFile, opts.cover.data, { binary: true })
    oebps.file(
      'cover.xhtml',
      xhtmlDoc(
        'Cover',
        lang,
        ' class="cover"',
        `<section epub:type="cover" class="cover">\n<img src="${coverFile}" alt="${escapeXml(`Cover of ${title}`)}"/>\n</section>\n`,
      ),
    )
  }

  // Navigation documents
  const landmarks: string[] = []
  if (coverFile) landmarks.push(`      <li><a epub:type="cover" href="cover.xhtml">Cover</a></li>`)
  const firstBody = sections.find((s) => s.kind !== 'front') ? files[sections.findIndex((s) => s.kind !== 'front')] : files[0]
  landmarks.push(`      <li><a epub:type="bodymatter" href="${firstBody}">Start of Content</a></li>`)
  const l = escapeXml(lang)
  oebps.file(
    'nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${l}" xml:lang="${l}">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Contents</h1>
${navList(toc, '    ')}
  </nav>
  <nav epub:type="landmarks" id="landmarks" hidden="hidden">
    <h2>Landmarks</h2>
    <ol>
${landmarks.join('\n')}
    </ol>
  </nav>
</body>
</html>
`,
  )
  oebps.file(
    'toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="${l}">
  <head>
    <meta name="dtb:uid" content="${escapeXml(identifier)}"/>
    <meta name="dtb:depth" content="${tocDepth(toc)}"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle><text>${escapeXml(title)}</text></docTitle>
  <navMap>
${ncxPoints(toc, { n: 0 }, '    ')}
  </navMap>
</ncx>
`,
  )

  // Package document
  const manifest: string[] = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    `    <item id="css" href="style.css" media-type="text/css"/>`,
  ]
  const spine: string[] = []
  if (coverFile) {
    manifest.push(`    <item id="cover-image" href="${coverFile}" media-type="${opts.cover!.mediaType}" properties="cover-image"/>`)
    manifest.push(`    <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>`)
    spine.push(`    <itemref idref="cover"/>`)
  }
  sections.forEach((_, i) => {
    manifest.push(`    <item id="s${i}" href="${files[i]}" media-type="application/xhtml+xml"/>`)
    spine.push(`    <itemref idref="s${i}"/>`)
  })

  oebps.file(
    'content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="${l}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">${escapeXml(identifier)}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>${l}</dc:language>
    <meta property="dcterms:modified">${modified}</meta>${coverFile ? '\n    <meta name="cover" content="cover-image"/>' : ''}
  </metadata>
  <manifest>
${manifest.join('\n')}
  </manifest>
  <spine toc="ncx">
${spine.join('\n')}
  </spine>
</package>
`,
  )

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
    compression: 'DEFLATE',
    streamFiles: false,
  })
}
