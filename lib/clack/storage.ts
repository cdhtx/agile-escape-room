import { DEFAULT_FONT, DEFAULT_PAGE_SETUP, type ClackDocument, type Destination } from './types'
import { emptyDocJSON } from './schema'

export interface DocSummary {
  id: string
  title: string
  updatedAt: string
  destination?: Destination
}

export type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string }

const INDEX_KEY = 'clack.index.v1'
const LAST_KEY = 'clack.last.v1'
const docKey = (id: string) => `clack.doc.${id}`
const bakKey = (id: string) => `clack.doc.${id}.bak`

function ls(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function newDocId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  } catch {
    /* fall through */
  }
  return 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)
}

export function createBlankDocument(title = 'Untitled'): ClackDocument {
  const now = new Date().toISOString()
  return {
    id: newDocId(),
    title,
    content: emptyDocJSON(),
    pageSetup: structuredClone(DEFAULT_PAGE_SETUP),
    defaultFont: { ...DEFAULT_FONT },
    createdAt: now,
    updatedAt: now,
  }
}

export function duplicateDocument(doc: ClackDocument, newTitle: string): ClackDocument {
  const now = new Date().toISOString()
  const copy: ClackDocument = {
    id: newDocId(),
    title: newTitle,
    content: structuredClone(doc.content),
    pageSetup: structuredClone(doc.pageSetup),
    defaultFont: { ...doc.defaultFont },
    createdAt: now,
    updatedAt: now,
  }
  if (doc.selection) copy.selection = { ...doc.selection }
  if (doc.epub) copy.epub = { ...doc.epub }
  return copy
}

function isQuota(e: unknown): boolean {
  const err = e as { name?: string; code?: number } | null
  return !!err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014)
}

function readIndex(s: Storage): DocSummary[] {
  try {
    const raw = s.getItem(INDEX_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr.filter(
      (x): x is DocSummary => !!x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.updatedAt === 'string',
    )
  } catch {
    return []
  }
}

function writeIndex(s: Storage, items: DocSummary[]) {
  s.setItem(INDEX_KEY, JSON.stringify(items))
}

function validDoc(x: unknown): x is ClackDocument {
  if (!x || typeof x !== 'object') return false
  const d = x as Record<string, unknown>
  const c = d.content as Record<string, unknown> | undefined
  const ps = d.pageSetup as Record<string, unknown> | undefined
  const f = d.defaultFont as Record<string, unknown> | undefined
  return (
    typeof d.id === 'string' &&
    typeof d.title === 'string' &&
    !!c && typeof c === 'object' && c.type === 'doc' && Array.isArray(c.content) &&
    !!ps && typeof ps === 'object' && !!ps.margins &&
    !!f && typeof f.family === 'string' && typeof f.size === 'number' &&
    typeof d.createdAt === 'string' &&
    typeof d.updatedAt === 'string'
  )
}

function parseDoc(raw: string | null): ClackDocument | null {
  if (!raw) return null
  try {
    const d = JSON.parse(raw)
    return validDoc(d) ? d : null
  } catch {
    return null
  }
}

export function saveDraft(doc: ClackDocument): SaveResult {
  const s = ls()
  if (!s) return { ok: false, error: 'Local storage is unavailable in this browser.' }
  const savedAt = new Date().toISOString()
  const toSave: ClackDocument = { ...doc, updatedAt: savedAt }
  try {
    const json = JSON.stringify(toSave)
    const key = docKey(doc.id)
    let previous: string | null = null
    try {
      previous = s.getItem(key)
    } catch {
      /* ignore */
    }
    // Backup of previous value (best effort).
    if (previous && parseDoc(previous)) {
      try {
        s.setItem(bakKey(doc.id), previous)
      } catch {
        /* ignore backup failure */
      }
    }
    s.setItem(key, json)
    if (s.getItem(key) !== json) {
      return { ok: false, error: 'Could not verify the saved draft; changes may not be stored.' }
    }
    const idx = readIndex(s).filter((i) => i.id !== doc.id)
    const entry: DocSummary = { id: doc.id, title: doc.title, updatedAt: savedAt }
    if (doc.destination) entry.destination = doc.destination
    idx.push(entry)
    writeIndex(s, idx)
    return { ok: true, savedAt }
  } catch (e) {
    if (isQuota(e)) {
      return { ok: false, error: 'Browser storage is full. Save a copy to a file to avoid losing work.' }
    }
    return { ok: false, error: e instanceof Error ? `Could not save draft: ${e.message}` : 'Could not save draft.' }
  }
}

export function loadDraft(id: string): ClackDocument | null {
  const s = ls()
  if (!s) return null
  try {
    const main = parseDoc(s.getItem(docKey(id)))
    if (main) return main
  } catch {
    /* fall to backup */
  }
  try {
    return parseDoc(s.getItem(bakKey(id)))
  } catch {
    return null
  }
}

export function listRecent(limit = 20): DocSummary[] {
  const s = ls()
  if (!s) return []
  return readIndex(s)
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
    .slice(0, limit)
}

export function deleteDraft(id: string): void {
  const s = ls()
  if (!s) return
  try {
    s.removeItem(docKey(id))
    s.removeItem(bakKey(id))
    writeIndex(s, readIndex(s).filter((i) => i.id !== id))
    if (s.getItem(LAST_KEY) === id) s.removeItem(LAST_KEY)
  } catch {
    /* ignore */
  }
}

export function getLastOpenId(): string | null {
  try {
    return ls()?.getItem(LAST_KEY) ?? null
  } catch {
    return null
  }
}

export function setLastOpenId(id: string): void {
  try {
    ls()?.setItem(LAST_KEY, id)
  } catch {
    /* ignore */
  }
}

export function renameDraft(id: string, title: string): void {
  const s = ls()
  if (!s) return
  try {
    const doc = parseDoc(s.getItem(docKey(id)))
    if (doc) {
      doc.title = title
      s.setItem(docKey(id), JSON.stringify(doc))
    }
    writeIndex(s, readIndex(s).map((i) => (i.id === id ? { ...i, title } : i)))
  } catch {
    /* ignore */
  }
}
