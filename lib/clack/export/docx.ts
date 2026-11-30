import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  PageBreak,
  Paragraph,
  TextRun,
  UnderlineType,
  type ISectionOptions,
} from 'docx'
import { PAGE_SIZES_IN, type ClackDocument, type PMMark, type PMNode } from '../types'

const TWIPS_PER_IN = 1440

const inToTwips = (inches: number): number => Math.round(inches * TWIPS_PER_IN)

const ALIGNMENTS: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]

function alignmentOf(node: PMNode) {
  const a = node.attrs?.align
  return typeof a === 'string' ? ALIGNMENTS[a] : undefined
}

function runsFor(node: PMNode): TextRun[] {
  const out: TextRun[] = []
  for (const child of node.content ?? []) {
    if (child.type === 'hard_break') {
      out.push(new TextRun({ break: 1 }))
      continue
    }
    if (child.type !== 'text' || !child.text) continue
    const marks: PMMark[] = child.marks ?? []
    const has = (t: string) => marks.some((m) => m.type === t)
    const font = marks.find((m) => m.type === 'font')?.attrs
    const family = typeof font?.family === 'string' && font.family ? font.family : undefined
    const size = typeof font?.size === 'number' && font.size > 0 ? font.size : undefined
    out.push(
      new TextRun({
        text: child.text,
        bold: has('bold') || undefined,
        italics: has('italic') || undefined,
        underline: has('underline') ? { type: UnderlineType.SINGLE } : undefined,
        font: family,
        size: size !== undefined ? Math.round(size * 2) : undefined,
      }),
    )
  }
  return out
}

function blockToParagraph(node: PMNode): Paragraph | null {
  switch (node.type) {
    case 'paragraph':
      return new Paragraph({ alignment: alignmentOf(node), children: runsFor(node) })
    case 'heading': {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level) || 1))
      return new Paragraph({
        heading: HEADINGS[level - 1],
        alignment: alignmentOf(node),
        children: runsFor(node),
      })
    }
    case 'scene_break':
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: '*   *   *' })],
      })
    case 'page_break':
      return new Paragraph({ children: [new PageBreak()] })
    default:
      return null
  }
}

/** Export a Clack document as an editable Word (.docx) file. */
export async function exportDocx(doc: ClackDocument): Promise<Blob> {
  const children = (doc.content.content ?? [])
    .map(blockToParagraph)
    .filter((p): p is Paragraph => p !== null)
  if (children.length === 0) children.push(new Paragraph({}))

  const { width, height } = PAGE_SIZES_IN[doc.pageSetup.size]
  const m = doc.pageSetup.margins
  const section: ISectionOptions = {
    properties: {
      page: {
        size: { width: inToTwips(width), height: inToTwips(height) },
        margin: {
          top: inToTwips(m.top),
          right: inToTwips(m.right),
          bottom: inToTwips(m.bottom),
          left: inToTwips(m.left),
        },
      },
    },
    children,
  }

  const { family, size } = doc.defaultFont
  const document = new Document({
    title: doc.title,
    creator: 'Clack',
    styles: {
      default: {
        document: { run: { font: family, size: Math.round(size * 2) } },
        heading1: { run: { font: family, size: Math.round(size * 2), bold: true, color: '000000' } },
        heading2: { run: { font: family, size: Math.round(size * 2), bold: true, color: '000000' } },
        heading3: { run: { font: family, size: Math.round(size * 2), bold: true, italics: true, color: '000000' } },
      },
    },
    sections: [section],
  })
  return Packer.toBlob(document)
}
