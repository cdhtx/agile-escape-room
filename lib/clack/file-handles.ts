/* File System Access API helpers with download / <input> fallbacks. */
import { CLACK_EXT, CLACK_MIME } from './format'

const DB_NAME = 'clack-handles'
const STORE = 'handles'

/* Minimal typings for the File System Access API (not in all TS lib versions). */
interface FSPermissionDescriptor { mode?: 'read' | 'readwrite' }
interface FSWritable { write(data: Blob | string): Promise<void>; close(): Promise<void> }
interface FSFileHandle {
  name: string
  getFile(): Promise<File>
  createWritable(): Promise<FSWritable>
  queryPermission?(d?: FSPermissionDescriptor): Promise<PermissionState>
  requestPermission?(d?: FSPermissionDescriptor): Promise<PermissionState>
}
type PickerWindow = Window & {
  showSaveFilePicker?: (o?: unknown) => Promise<FSFileHandle>
  showOpenFilePicker?: (o?: unknown) => Promise<FSFileHandle[]>
}

const PICKER_TYPES = [{ description: 'Clack document', accept: { [CLACK_MIME]: [CLACK_EXT] } }]

export function supportsFilePicker(): boolean {
  try {
    if (typeof window === 'undefined') return false
    return 'showSaveFilePicker' in window && typeof (window as PickerWindow).showSaveFilePicker === 'function'
  } catch {
    return false
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'))
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'))
  })
}

async function putHandle(handle: FSFileHandle): Promise<string | null> {
  try {
    const key =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : 'h-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(handle, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    return key
  } catch {
    return null
  }
}

async function getHandle(key: string): Promise<FSFileHandle | null> {
  try {
    const db = await openDb()
    const h = await new Promise<FSFileHandle | null>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
      req.onsuccess = () => resolve((req.result as FSFileHandle) ?? null)
      req.onerror = () => reject(req.error)
    })
    db.close()
    return h
  } catch {
    return null
  }
}

function errName(e: unknown): string {
  return (e as { name?: string } | null)?.name ?? ''
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => {
    a.remove()
    URL.revokeObjectURL(url)
  }, 4000)
}

export type FileSaveOutcome =
  | { kind: 'picked'; name: string; handleKey: string }
  | { kind: 'downloaded'; name: string }
  | { kind: 'cancelled' }

export async function saveAsFile(text: string, suggestedName: string): Promise<FileSaveOutcome> {
  const w = typeof window === 'undefined' ? null : (window as PickerWindow)
  if (w && typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({ suggestedName, types: PICKER_TYPES })
      const writable = await handle.createWritable()
      await writable.write(new Blob([text], { type: CLACK_MIME }))
      await writable.close()
      const handleKey = await putHandle(handle)
      if (handleKey) return { kind: 'picked', name: handle.name, handleKey }
      // Saved, but the handle could not be remembered; treat as a one-off pick.
      return { kind: 'downloaded', name: handle.name }
    } catch (e) {
      if (errName(e) === 'AbortError') return { kind: 'cancelled' }
      // SecurityError, NotAllowedError, TypeError, etc: fall back to download.
    }
  }
  downloadBlob(new Blob([text], { type: CLACK_MIME }), suggestedName)
  return { kind: 'downloaded', name: suggestedName }
}

export async function saveToHandle(
  handleKey: string,
  text: string,
): Promise<{ ok: true; name: string } | { ok: false; error: string; needsPicker?: boolean }> {
  const handle = await getHandle(handleKey)
  if (!handle) return { ok: false, error: 'The linked file is no longer available.', needsPicker: true }
  try {
    const opts = { mode: 'readwrite' as const }
    let perm: PermissionState = 'granted'
    if (handle.queryPermission) perm = await handle.queryPermission(opts)
    if (perm !== 'granted' && handle.requestPermission) perm = await handle.requestPermission(opts)
    if (perm !== 'granted') {
      return { ok: false, error: 'Permission to write to the file was not granted.', needsPicker: true }
    }
    const writable = await handle.createWritable()
    await writable.write(new Blob([text], { type: CLACK_MIME }))
    await writable.close()
    return { ok: true, name: handle.name }
  } catch (e) {
    const n = errName(e)
    const needsPicker = n === 'NotFoundError' || n === 'NotAllowedError' || n === 'SecurityError' || n === 'InvalidStateError'
    return { ok: false, error: e instanceof Error ? e.message || 'Could not write the file.' : 'Could not write the file.', needsPicker }
  }
}

export async function openClackFile(): Promise<{ text: string; name: string; handleKey?: string } | null> {
  const w = typeof window === 'undefined' ? null : (window as PickerWindow)
  if (w && typeof w.showOpenFilePicker === 'function') {
    try {
      const [handle] = await w.showOpenFilePicker({ types: PICKER_TYPES, multiple: false })
      if (!handle) return null
      const file = await handle.getFile()
      const text = await file.text()
      const handleKey = (await putHandle(handle)) ?? undefined
      return { text, name: file.name, handleKey }
    } catch (e) {
      if (errName(e) === 'AbortError') return null
      // fall through to <input>
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = `${CLACK_EXT},application/json`
    input.style.display = 'none'
    let done = false
    const finish = (v: { text: string; name: string } | null) => {
      if (done) return
      done = true
      input.remove()
      resolve(v)
    }
    input.addEventListener('change', async () => {
      const f = input.files?.[0]
      if (!f) return finish(null)
      try {
        finish({ text: await f.text(), name: f.name })
      } catch {
        finish(null)
      }
    })
    input.addEventListener('cancel', () => finish(null))
    document.body.appendChild(input)
    input.click()
  })
}
