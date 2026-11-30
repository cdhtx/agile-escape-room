import {
  DEFAULT_FONT,
  DEFAULT_PAGE_SETUP,
  type ClackDocument,
  type EpubMeta,
  type FontSetting,
  type PageSetup,
  type PageSize,
  type PMNode,
  type SelectionPos,
} from './types'
import { PAGE_SIZES_IN } from './types'
import { schema } from './schema'

export const CLACK_FORMAT = 'clack'
export const CLACK_VERSION = 1
export const CLACK_MIME = 'application/vnd.clack+json'
export const CLACK_EXT = '.clack'

export interface ClackFileV1 {
  format: 'clack'
  version: 1
  savedAt: string
  app: 'Clack'
  document: {
    title: string
    content: PMNode
    pageSetup: PageSetup
    defaultFont: FontSetting
    epub?: EpubMeta
    selection?: SelectionPos
  }
}

export type ClackFormatErrorCode =
  | 'not-json'
  | 'not-clack'
  | 'unsupported-version'
  | 'invalid-content'
  | 'too-large'

export class ClackFormatError extends Error {
  code: ClackFormatErrorCode
  constructor(code: ClackFormatErrorCode, message: string) {
    super(message)
    this.name = 'ClackFormatError'
    this.code = code
  }
}

export function serializeClack(doc: ClackDocument): string {
  const document: ClackFileV1['document'] = {
    title: doc.title,
    content: doc.content,
    pageSetup: doc.pageSetup,
    defaultFont: doc.defaultFont,
  }
  if (doc.epub) document.epub = doc.epub
  if (doc.selection) document.selection = doc.selection
  const file: ClackFileV1 = {
    format: CLACK_FORMAT,
    version: CLACK_VERSION,
    savedAt: new Date().toISOString(),
    app: 'Clack',
    document,
  }
  return JSON.stringify(file, null, 2)
}

const DEFAULT_MAX_BYTES = 50 * 1024 * 1024

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function bad(msg: string): never {
  throw new ClackFormatError('invalid-content', msg)
}

function parsePageSetup(raw: unknown): PageSetup {
  if (raw === undefined) return structuredClone(DEFAULT_PAGE_SETUP)
  if (!isObj(raw)) bad('The page setup in this file is not valid.')
  let size: PageSize = DEFAULT_PAGE_SETUP.size
  if (raw.size !== undefined) {
    if (raw.size !== 'letter' && raw.size !== 'a4') bad('The page size in this file must be "letter" or "a4".')
    size = raw.size
  }
  const margins = { ...DEFAULT_PAGE_SETUP.margins }
  if (raw.margins !== undefined) {
    if (!isObj(raw.margins)) bad('The page margins in this file are not valid.')
    for (const k of ['top', 'right', 'bottom', 'left'] as const) {
      const v = raw.margins[k]
      if (v === undefined) continue
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 3) {
        bad(`The ${k} margin must be a number between 0 and 3 inches.`)
      }
      margins[k] = v
    }
  }
  const dims = PAGE_SIZES_IN[size]
  if (dims.width - margins.left - margins.right < 2 || dims.height - margins.top - margins.bottom < 2) {
    bad('The page margins leave less than 2 inches of usable space.')
  }
  return { size, margins }
}

function parseFont(raw: unknown): FontSetting {
  if (raw === undefined) return { ...DEFAULT_FONT }
  if (!isObj(raw)) bad('The default font in this file is not valid.')
  let family = DEFAULT_FONT.family
  let size = DEFAULT_FONT.size
  if (raw.family !== undefined) {
    if (typeof raw.family !== 'string' || !raw.family.trim() || raw.family.length > 200) {
      bad('The default font family must be a non-empty string.')
    }
    family = raw.family
  }
  if (raw.size !== undefined) {
    if (typeof raw.size !== 'number' || !Number.isFinite(raw.size) || raw.size < 6 || raw.size > 72) {
      bad('The default font size must be a number between 6 and 72.')
    }
    size = raw.size
  }
  return { family, size }
}

export function parseClack(
  text: string,
  opts: { maxBytes?: number } = {},
): Omit<ClackDocument, 'id' | 'createdAt' | 'updatedAt' | 'destination'> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).length : text.length
  if (bytes > maxBytes) {
    throw new ClackFormatError(
      'too-large',
      `This file is too large (${(bytes / 1048576).toFixed(1)} MB; the limit is ${(maxBytes / 1048576).toFixed(0)} MB).`,
    )
  }
  let data: unknown
  try {
    data = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    throw new ClackFormatError('not-json', 'This file is not valid JSON, so it cannot be a Clack document.')
  }
  if (!isObj(data) || data.format !== CLACK_FORMAT) {
    throw new ClackFormatError('not-clack', 'This file is not a Clack document (missing or unknown format marker).')
  }
  const version = data.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new ClackFormatError('not-clack', 'This Clack file has a missing or invalid version number.')
  }
  if (version > CLACK_VERSION) {
    throw new ClackFormatError(
      'unsupported-version',
      `This file was made by a newer Clack (format version ${version}). Update Clack to open it.`,
    )
  }
  const d = data.document
  if (!isObj(d)) bad('This Clack file has no document section.')
  const title = d.title === undefined ? 'Untitled' : d.title
  if (typeof title !== 'string') bad('The document title must be text.')

  if (!isObj(d.content)) bad('The document content is missing.')
  try {
    const node = schema.nodeFromJSON(d.content)
    node.check()
    if (node.type.name !== 'doc') bad('The document content must be a "doc" node.')
  } catch (e) {
    if (e instanceof ClackFormatError) throw e
    const reason = e instanceof Error ? e.message : String(e)
    bad(`The document content is damaged or not valid (${reason}).`)
  }

  const pageSetup = parsePageSetup(d.pageSetup)
  const defaultFont = parseFont(d.defaultFont)

  const out: Omit<ClackDocument, 'id' | 'createdAt' | 'updatedAt' | 'destination'> = {
    title: title.trim() || 'Untitled',
    content: d.content as unknown as PMNode,
    pageSetup,
    defaultFont,
  }
  if (d.selection !== undefined) {
    const s = d.selection
    if (!isObj(s) || !Number.isInteger(s.anchor) || !Number.isInteger(s.head) || (s.anchor as number) < 0 || (s.head as number) < 0) {
      bad('The saved selection is not valid.')
    }
    out.selection = { anchor: s.anchor as number, head: s.head as number }
  }
  if (d.epub !== undefined) {
    if (!isObj(d.epub)) bad('The EPUB details are not valid.')
    const epub: EpubMeta = {}
    for (const k of ['title', 'author', 'language'] as const) {
      const v = d.epub[k]
      if (v === undefined) continue
      if (typeof v !== 'string') bad(`The EPUB ${k} must be text.`)
      epub[k] = v
    }
    out.epub = epub
  }
  return out
}

export function sanitizeFileName(title: string): string {
  let s = (title ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
  if (s.length > 80) s = s.slice(0, 80).trim().replace(/[. ]+$/, '')
  if (!s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = s ? `${s}_` : 'Untitled'
  return s
}

export function fileNameFor(title: string): string {
  return sanitizeFileName(title) + CLACK_EXT
}
