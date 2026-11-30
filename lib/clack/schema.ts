import { Schema, type NodeSpec, type MarkSpec, type DOMOutputSpec } from 'prosemirror-model'

/**
 * Clack manuscript schema.
 *
 * Structure is semantic and independent of pagination:
 *  - heading level 1 marks a chapter (FR-14); levels 2–3 are subheadings.
 *  - scene_break is a semantic scene break (kept in EPUB).
 *  - page_break is a print-only manual break (dropped from EPUB).
 * Automatic page breaks are never stored in the document; they are view decorations.
 */

export type Align = 'left' | 'center' | 'right' | 'justify'
const ALIGNS: Align[] = ['left', 'center', 'right', 'justify']

function alignFromDOM(dom: HTMLElement): Align {
  const a = (dom.style.textAlign || dom.getAttribute('align') || '').toLowerCase()
  if (a === 'start') return 'left'
  if (a === 'end') return 'right'
  return (ALIGNS as string[]).includes(a) ? (a as Align) : 'left'
}

function alignStyle(align: unknown): string | undefined {
  return align && align !== 'left' ? `text-align: ${align}` : undefined
}

const nodes: Record<string, NodeSpec> = {
  doc: { content: 'block+' },

  paragraph: {
    group: 'block',
    content: 'inline*',
    attrs: { align: { default: 'left' } },
    parseDOM: [{ tag: 'p', getAttrs: (dom) => ({ align: alignFromDOM(dom as HTMLElement) }) }],
    toDOM(node): DOMOutputSpec {
      const style = alignStyle(node.attrs.align)
      return ['p', style ? { style } : {}, 0]
    },
  },

  heading: {
    group: 'block',
    content: 'inline*',
    defining: true,
    attrs: { level: { default: 1 }, align: { default: 'left' } },
    parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
      tag: `h${level}`,
      getAttrs: (dom: HTMLElement) => ({ level: Math.min(level, 3), align: alignFromDOM(dom) }),
    })),
    toDOM(node): DOMOutputSpec {
      const style = alignStyle(node.attrs.align)
      return [`h${node.attrs.level}`, style ? { style } : {}, 0]
    },
  },

  scene_break: {
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [{ tag: 'hr' }, { tag: 'div[data-scene-break]' }],
    toDOM: () => ['div', { 'data-scene-break': '', class: 'clack-scene-break', contenteditable: 'false' }, '* * *'],
  },

  page_break: {
    group: 'block',
    atom: true,
    selectable: true,
    parseDOM: [
      { tag: 'div[data-page-break]' },
      // Word / Google Docs page breaks
      {
        tag: 'br',
        priority: 60,
        getAttrs: (dom) => {
          const s = (dom as HTMLElement).style
          return s.breakBefore === 'page' || s.pageBreakBefore === 'always' ? null : false
        },
      },
    ],
    toDOM: () => ['div', { 'data-page-break': '', class: 'clack-page-break', contenteditable: 'false' }],
  },

  text: { group: 'inline' },

  hard_break: {
    inline: true,
    group: 'inline',
    selectable: false,
    parseDOM: [{ tag: 'br' }],
    toDOM: () => ['br'],
  },
}

function parsePt(v: string): number | null {
  const m = /^([\d.]+)\s*(pt|px)?$/.exec(v.trim())
  if (!m) return null
  const n = parseFloat(m[1])
  if (!isFinite(n) || n <= 0) return null
  const pt = m[2] === 'px' ? n * 0.75 : n
  return Math.round(pt * 2) / 2
}

function cleanFamily(v: string): string | null {
  const first = v.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '')
  return first ? first : null
}

const marks: Record<string, MarkSpec> = {
  bold: {
    parseDOM: [
      { tag: 'strong' },
      { tag: 'b', getAttrs: (dom) => (dom as HTMLElement).style.fontWeight !== 'normal' && null },
      {
        style: 'font-weight',
        getAttrs: (v) => (/^(bold(er)?|[6-9]\d{2,})$/.test(v as string) ? null : false),
      },
    ],
    toDOM: () => ['strong', 0],
  },
  italic: {
    parseDOM: [{ tag: 'em' }, { tag: 'i' }, { style: 'font-style=italic' }],
    toDOM: () => ['em', 0],
  },
  underline: {
    parseDOM: [
      { tag: 'u' },
      { style: 'text-decoration', getAttrs: (v) => ((v as string).includes('underline') ? null : false) },
      { style: 'text-decoration-line', getAttrs: (v) => ((v as string).includes('underline') ? null : false) },
    ],
    toDOM: () => ['u', 0],
  },
  /** Font family / size override on a run of text. Sizes are in points. */
  font: {
    attrs: { family: { default: null }, size: { default: null } },
    parseDOM: [
      {
        tag: 'span',
        getAttrs: (dom) => {
          const el = dom as HTMLElement
          const family = el.style.fontFamily ? cleanFamily(el.style.fontFamily) : null
          const size = el.style.fontSize ? parsePt(el.style.fontSize) : null
          if (!family && !size) return false
          return { family, size }
        },
      },
      {
        tag: 'font',
        getAttrs: (dom) => {
          const face = (dom as HTMLElement).getAttribute('face')
          return face ? { family: cleanFamily(face), size: null } : false
        },
      },
    ],
    toDOM(mark): DOMOutputSpec {
      const parts: string[] = []
      if (mark.attrs.family) parts.push(`font-family: "${mark.attrs.family}"`)
      if (mark.attrs.size) parts.push(`font-size: ${mark.attrs.size}pt`)
      return ['span', { style: parts.join('; ') }, 0]
    },
  },
}

export const schema = new Schema({ nodes, marks })

export const FONT_CHOICES: { family: string; css: string; bundled: boolean }[] = [
  { family: 'Courier Prime', css: '"Courier Prime", "Courier New", monospace', bundled: true },
  { family: 'Courier New', css: '"Courier New", Courier, monospace', bundled: false },
  { family: 'Georgia', css: 'Georgia, serif', bundled: false },
  { family: 'Times New Roman', css: '"Times New Roman", Times, serif', bundled: false },
  { family: 'Helvetica', css: 'Helvetica, Arial, sans-serif', bundled: false },
]

export const SIZE_CHOICES = [9, 10, 11, 12, 13, 14, 16, 18, 20, 24]

export function emptyDocJSON() {
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}
