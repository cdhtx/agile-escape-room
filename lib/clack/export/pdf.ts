import type { EditorView } from 'prosemirror-view'
import type { PDFDocument as PDFDocumentT, PDFFont, PDFPage } from 'pdf-lib'
import { paginationKey, type PageGeometry } from '../pagination'
import type { ClackDocument } from '../types'
import { fontAvailable } from '../fonts'

/**
 * PDF export (FR-11, FR-12).
 *
 * The PDF is drawn from the LIVE paginated editor: every word is measured with
 * Range.getClientRects() in the scaled .clack-sheet, mapped back to unscaled
 * sheet coordinates, assigned to a page by its y position, and drawn with
 * pdf-lib at the exact x and baseline. Line and page breaks are therefore the
 * ones the writer sees, even where a fallback font's advance widths differ.
 *
 * Only manuscript text is drawn: gap widgets, page-break markers (their label is
 * a CSS pseudo-element), page numbers, carets and selection highlights never
 * reach the PDF. Ink is always black on white paper.
 */

export interface PdfExportInput {
  view: EditorView
  doc: ClackDocument
  geom: PageGeometry
  /** The .clack-sheet element (page backgrounds + editor), scaled by `zoom`. */
  sheet: HTMLElement
  zoom: number
}

/** CSS px → PDF points. */
const PT = 0.75

// ---------------------------------------------------------------- font choice

export type StdFamily = 'Courier' | 'Times' | 'Helvetica'

export type FontPick =
  | { kind: 'embedded'; family: 'Courier Prime' }
  | { kind: 'standard'; family: StdFamily; requested: string }

const COURIER_PRIME = 'Courier Prime'

/** Split a CSS font-family list into bare family names. */
export function parseFamilies(stack: string): string[] {
  const out: string[] = []
  const re = /\s*("([^"]*)"|'([^']*)'|([^,]+))\s*(,|$)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(stack)) && m[0] !== '') {
    const name = (m[2] ?? m[3] ?? m[4] ?? '').trim()
    if (name) out.push(name)
    if (re.lastIndex >= stack.length) break
  }
  return out
}

const GENERIC: Record<string, StdFamily> = {
  monospace: 'Courier',
  serif: 'Times',
  'sans-serif': 'Helvetica',
  'system-ui': 'Helvetica',
  'ui-monospace': 'Courier',
  'ui-serif': 'Times',
  'ui-sans-serif': 'Helvetica',
}

/** Best standard-14 family for a (non-embeddable) font family name. */
export function standardFamilyFor(name: string): StdFamily {
  const n = name.toLowerCase()
  if (GENERIC[n]) return GENERIC[n]
  if (/courier|mono|consol|typewriter|menlo|monaco/.test(n)) return 'Courier'
  if (/helvetica|arial|sans|verdana|tahoma|calibri|segoe|inter|roboto|futura|gill|grotesk|franklin/.test(n)) return 'Helvetica'
  return 'Times'
}

/**
 * Decide which PDF font draws text whose computed font-family is `stack`.
 * `available` says whether the browser can render a non-bundled family.
 */
export function pickFont(stack: string, available: (family: string) => boolean = () => true): FontPick {
  const fams = parseFamilies(stack)
  // Name the family the writer chose in notices, even when the browser fell through to a generic.
  const requested = fams.find((f) => !GENERIC[f.toLowerCase()]) ?? fams[0] ?? 'This font'
  for (const f of fams) {
    if (f.toLowerCase() === COURIER_PRIME.toLowerCase()) return { kind: 'embedded', family: COURIER_PRIME }
    const generic = GENERIC[f.toLowerCase()]
    if (generic) return { kind: 'standard', family: generic, requested }
    // The browser falls through to the next family when this one is missing; so do we.
    if (available(f)) return { kind: 'standard', family: standardFamilyFor(f), requested: f }
  }
  // Nothing in the list is available: the browser uses its default (serif) font.
  if (fams.length) return { kind: 'standard', family: 'Times', requested }
  return { kind: 'embedded', family: COURIER_PRIME }
}

const STD_LABEL: Record<StdFamily, string> = { Courier: 'Courier', Times: 'Times', Helvetica: 'Helvetica' }

export function fallbackSentence(requested: string, family: StdFamily): string {
  return `${requested} isn’t embeddable, so the PDF uses ${STD_LABEL[family]} instead.`
}

/** Replace characters outside `charset` with '?'. Returns the text and whether anything changed. */
export function encodable(text: string, charset: Set<number>): { text: string; replaced: boolean } {
  let out = ''
  let replaced = false
  for (const ch of text) {
    const cp = ch.codePointAt(0)!
    if (charset.has(cp)) out += ch
    else {
      out += '?'
      replaced = true
    }
  }
  return { text: out, replaced }
}

/**
 * Baseline y for a text rect. Chromium reports the font's content area
 * (ascent + descent) as a text Range rect; if a rect is taller (line box), the
 * content area is centred in it, as CSS does with half-leading.
 */
export function baselineIn(rectTop: number, rectHeight: number, ascent: number, descent: number): number {
  return rectTop + (rectHeight - (ascent + descent)) / 2 + ascent
}

// ---------------------------------------------------------------- measuring

interface RunStyle {
  font: string // canvas font shorthand
  pick: FontPick
  bold: boolean
  italic: boolean
  sizePx: number
  underline: boolean
  ascent: number
  descent: number
}

interface Word {
  page: number
  x: number // page-local px
  baseline: number // page-local px
  width: number
  text: string
  style: RunStyle
}

const SKIP_SELECTOR = '.clack-gap, .clack-page-break, .ProseMirror-separator, .ProseMirror-gapcursor, [contenteditable="false"]'

function fontVariantKey(pick: FontPick, bold: boolean, italic: boolean) {
  return `${pick.kind === 'embedded' ? pick.family : pick.family}|${bold ? 'b' : ''}${italic ? 'i' : ''}`
}

export async function exportPdf(input: PdfExportInput): Promise<{ blob: Blob; fallbacks: string[] }> {
  const { view, doc, geom, sheet } = input
  try {
    await document.fonts?.ready
  } catch {
    /* ignore */
  }

  const { PDFDocument, StandardFonts, rgb, setCharacterSqueeze } = await import('pdf-lib')

  const root = view.dom as HTMLElement
  const sheetRect = sheet.getBoundingClientRect()
  // Effective scale from layout, falling back to the declared zoom.
  const zoom = sheet.offsetWidth > 0 ? sheetRect.width / sheet.offsetWidth || input.zoom || 1 : input.zoom || 1
  const stride = geom.pageHeight + geom.gap

  const pagState = paginationKey.getState(view.state)
  let pageCount = pagState ? pagState.breaks.length + 1 : sheet.querySelectorAll('.clack-page').length || 1

  // --- styles (cached per parent element) ---
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const metricsCache = new Map<string, { ascent: number; descent: number }>()
  const styleCache = new Map<Element, RunStyle>()
  const availCache = new Map<string, boolean>()
  const avail = (f: string) => {
    if (!availCache.has(f)) availCache.set(f, fontAvailable(f))
    return availCache.get(f)!
  }

  const styleOf = (el: Element): RunStyle => {
    const hit = styleCache.get(el)
    if (hit) return hit
    const cs = getComputedStyle(el)
    const sizePx = parseFloat(cs.fontSize) || 16
    const weight = parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400)
    const bold = weight >= 600
    const italic = cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique')
    let underline = false
    for (let a: Element | null = el; a && a !== root.parentElement; a = a.parentElement) {
      if (getComputedStyle(a).textDecorationLine.includes('underline')) {
        underline = true
        break
      }
      if (a === root) break
    }
    const font = `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${sizePx}px ${cs.fontFamily}`
    let m = metricsCache.get(font)
    if (!m) {
      let ascent = sizePx * 0.8
      let descent = sizePx * 0.2
      if (ctx) {
        ctx.font = font
        const tm = ctx.measureText('Hg')
        if (tm.fontBoundingBoxAscent != null && isFinite(tm.fontBoundingBoxAscent)) {
          ascent = tm.fontBoundingBoxAscent
          descent = tm.fontBoundingBoxDescent
        }
      }
      m = { ascent, descent }
      metricsCache.set(font, m)
    }
    const s: RunStyle = { font, pick: pickFont(cs.fontFamily, avail), bold, italic, sizePx, underline, ...m }
    styleCache.set(el, s)
    return s
  }

  // --- walk text nodes ---
  const words: Word[] = []
  const range = document.createRange()
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const p = n.parentElement
      if (!p || !n.nodeValue) return NodeFilter.FILTER_REJECT
      const skip = p.closest(SKIP_SELECTOR)
      if (skip && root.contains(skip) && !skip.classList.contains('clack-scene-break')) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })

  const place = (rect: DOMRect, text: string, style: RunStyle) => {
    const x = (rect.left - sheetRect.left) / zoom
    const top = (rect.top - sheetRect.top) / zoom
    const h = rect.height / zoom
    const page = Math.max(0, Math.floor((top + h / 2) / stride))
    const localTop = top - page * stride
    words.push({
      page,
      x,
      baseline: baselineIn(localTop, h, style.ascent, style.descent),
      width: rect.width / zoom,
      text,
      style,
    })
  }

  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const text = n.nodeValue!
    const style = styleOf(n.parentElement!)
    const re = /\S+/g
    let m: RegExpExecArray | null
    while ((m = re.exec(text))) {
      range.setStart(n, m.index)
      range.setEnd(n, m.index + m[0].length)
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 || r.height > 0)
      if (rects.length === 0) continue
      if (rects.length === 1) {
        place(rects[0], m[0], style)
        continue
      }
      // The word wraps (overflow-wrap) — place it character by character.
      let i = m.index
      for (const ch of m[0]) {
        range.setStart(n, i)
        range.setEnd(n, i + ch.length)
        const r = range.getClientRects()[0]
        if (r) place(r, ch, style)
        i += ch.length
      }
    }
  }
  range.detach?.()

  for (const w of words) pageCount = Math.max(pageCount, w.page + 1)

  // --- build the PDF ---
  const pdf: PDFDocumentT = await PDFDocument.create()
  pdf.setTitle(doc.title || 'Untitled', { showInWindowTitleBar: true })
  pdf.setCreator('Clack')
  pdf.setProducer('Clack (pdf-lib)')
  pdf.setCreationDate(new Date())
  pdf.setModificationDate(new Date())

  const fallbacks: string[] = []
  const fallbackSeen = new Set<string>()
  const fonts = new Map<string, PDFFont>()
  const charsets = new Map<PDFFont, Set<number>>()
  let fontkitRegistered = false

  const STD: Record<StdFamily, [string, string, string, string]> = {
    Courier: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
    Times: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
    Helvetica: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  }

  const embedStd = async (family: StdFamily, bold: boolean, italic: boolean) => {
    const variants = STD[family]
    return pdf.embedFont(variants[(bold ? 1 : 0) + (italic ? 2 : 0)])
  }

  const fontFor = async (s: RunStyle): Promise<PDFFont> => {
    const key = fontVariantKey(s.pick, s.bold, s.italic)
    const hit = fonts.get(key)
    if (hit) return hit
    let f: PDFFont
    if (s.pick.kind === 'embedded') {
      try {
        if (!fontkitRegistered) {
          const fontkit = (await import('@pdf-lib/fontkit')).default
          pdf.registerFontkit(fontkit)
          fontkitRegistered = true
        }
        const file = `courier-prime-latin-${s.bold ? 700 : 400}-${s.italic ? 'italic' : 'normal'}.woff`
        const res = await fetch(`/clack/fonts/${file}`)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        f = await pdf.embedFont(new Uint8Array(await res.arrayBuffer()), { subset: true })
      } catch {
        f = await embedStd('Courier', s.bold, s.italic)
        if (!fallbackSeen.has('cp-load')) {
          fallbackSeen.add('cp-load')
          fallbacks.push('Courier Prime couldn’t be loaded, so the PDF uses Courier instead.')
        }
      }
    } else {
      f = await embedStd(s.pick.family, s.bold, s.italic)
      const fk = `std:${s.pick.requested}`
      if (!fallbackSeen.has(fk)) {
        fallbackSeen.add(fk)
        fallbacks.push(fallbackSentence(s.pick.requested, s.pick.family))
      }
    }
    fonts.set(key, f)
    charsets.set(f, new Set(f.getCharacterSet()))
    return f
  }

  const pages: PDFPage[] = []
  const W = geom.pageWidth * PT
  const H = geom.pageHeight * PT
  for (let i = 0; i < pageCount; i++) pages.push(pdf.addPage([W, H]))

  const black = rgb(0, 0, 0)
  let replacedAny = false

  // Underline segments are merged across adjacent underlined words on the same line.
  let ul: { page: number; x0: number; x1: number; y: number; thick: number } | null = null
  const flushUl = () => {
    if (!ul) return
    pages[ul.page].drawLine({ start: { x: ul.x0 * PT, y: H - ul.y * PT }, end: { x: ul.x1 * PT, y: H - ul.y * PT }, thickness: ul.thick * PT, color: black })
    ul = null
  }

  for (const w of words) {
    const page = pages[w.page]
    if (!page) continue
    const font = await fontFor(w.style)
    const enc = encodable(w.text, charsets.get(font)!)
    if (enc.replaced) replacedAny = true
    const sizePt = w.style.sizePx * PT
    // A fallback font may be wider than what the browser rendered; squeeze the word into its
    // measured box so it never collides with the next one (never stretched).
    let squeeze = 100
    if (w.style.pick.kind === 'standard' && w.width > 0) {
      const pdfW = font.widthOfTextAtSize(enc.text, sizePt)
      if (pdfW > w.width * PT * 1.01) squeeze = Math.max(50, ((w.width * PT) / pdfW) * 100)
    }
    if (squeeze !== 100) page.pushOperators(setCharacterSqueeze(squeeze))
    page.drawText(enc.text, { x: w.x * PT, y: H - w.baseline * PT, size: sizePt, font, color: black })
    if (squeeze !== 100) page.pushOperators(setCharacterSqueeze(100))

    if (w.style.underline) {
      const y = w.baseline + w.style.sizePx * 0.15
      const thick = Math.max(0.5, w.style.sizePx / 16)
      if (ul && ul.page === w.page && Math.abs(ul.y - y) < 0.5 && w.x >= ul.x1 - 0.5 && w.x - ul.x1 < w.style.sizePx * 3) {
        ul.x1 = w.x + w.width
      } else {
        flushUl()
        ul = { page: w.page, x0: w.x, x1: w.x + w.width, y, thick }
      }
    } else {
      flushUl()
    }
  }
  flushUl()

  if (replacedAny) fallbacks.push('Some characters can’t be shown in the PDF font and were replaced with “?”.')

  const bytes = await pdf.save()
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  return { blob, fallbacks }
}
