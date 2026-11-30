import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  createBlankDocument, duplicateDocument, saveDraft, loadDraft, listRecent, deleteDraft,
  renameDraft, getLastOpenId, setLastOpenId, newDocId,
} from '@/lib/clack/storage'
import { supportsFilePicker, downloadBlob } from '@/lib/clack/file-handles'

// vitest.setup.ts replaces localStorage with an inert mock; install a real in-memory one.
class MemStorage {
  private m = new Map<string, string>()
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null }
  setItem(k: string, v: string) { this.m.set(k, String(v)) }
  removeItem(k: string) { this.m.delete(k) }
  clear() { this.m.clear() }
  get length() { return this.m.size }
  key(i: number) { return [...this.m.keys()][i] ?? null }
}
let mem: MemStorage
beforeEach(() => {
  vi.restoreAllMocks()
  mem = new MemStorage()
  Object.defineProperty(window, 'localStorage', { value: mem, configurable: true, writable: true })
})

describe('clack storage', () => {
  it('saves, loads, lists', async () => {
    const a = createBlankDocument('A')
    const b = createBlankDocument('B')
    expect(saveDraft(a).ok).toBe(true)
    await new Promise((r) => setTimeout(r, 5))
    expect(saveDraft(b).ok).toBe(true)
    expect(loadDraft(a.id)?.title).toBe('A')
    expect(listRecent().map((d) => d.title)).toEqual(['B', 'A'])
    expect(listRecent(1)).toHaveLength(1)
    expect(newDocId()).not.toBe(newDocId())
  })

  it('duplicates without destination', () => {
    const a = createBlankDocument('A')
    a.destination = { kind: 'file', name: 'a.clack' }
    a.selection = { anchor: 1, head: 1 }
    const c = duplicateDocument(a, 'A copy')
    expect(c.id).not.toBe(a.id)
    expect(c.destination).toBeUndefined()
    expect(c.title).toBe('A copy')
    expect(c.selection).toEqual({ anchor: 1, head: 1 })
    expect(c.content).toEqual(a.content)
  })

  it('renames and deletes', () => {
    const a = createBlankDocument('A')
    saveDraft(a)
    setLastOpenId(a.id)
    expect(getLastOpenId()).toBe(a.id)
    renameDraft(a.id, 'Z')
    expect(loadDraft(a.id)?.title).toBe('Z')
    expect(listRecent()[0].title).toBe('Z')
    deleteDraft(a.id)
    expect(loadDraft(a.id)).toBeNull()
    expect(listRecent()).toHaveLength(0)
    expect(getLastOpenId()).toBeNull()
  })

  it('falls back to backup when main is corrupt', () => {
    const a = createBlankDocument('A')
    saveDraft(a)
    a.title = 'A2'
    saveDraft(a)
    localStorage.setItem(`clack.doc.${a.id}`, '{corrupt')
    expect(loadDraft(a.id)?.title).toBe('A')
    localStorage.setItem(`clack.doc.${a.id}.bak`, 'x')
    expect(loadDraft(a.id)).toBeNull()
  })

  it('reports quota failure', () => {
    const a = createBlankDocument('A')
    vi.spyOn(mem, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    const r = saveDraft(a)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/full/i)
  })
})

describe('file handles', () => {
  it('no picker in jsdom', () => {
    expect(supportsFilePicker()).toBe(false)
  })
  it('downloadBlob clicks an anchor', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    downloadBlob(new Blob(['x']), 'a.clack')
    expect(click).toHaveBeenCalled()
  })
})
