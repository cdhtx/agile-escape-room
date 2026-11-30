// Google Drive integration for Clack (FR-10 / FR-13).
// Google Identity Services token model (no client secret) + Google Picker,
// scope drive.file. Scripts are loaded lazily, only when a Drive action runs.

export type DriveErrorKind =
  | 'not-configured'
  | 'popup-closed'
  | 'auth'
  | 'offline'
  | 'permission'
  | 'not-found'
  | 'conflict'
  | 'network'
  | 'unknown'

export interface DriveFileMeta {
  id: string
  name: string
  version: string
  modifiedTime: string
  parents?: string[]
  trashed?: boolean
}

export class DriveError extends Error {
  kind: DriveErrorKind
  status?: number
  /** Present on 'conflict': the current remote metadata. */
  remote?: DriveFileMeta
  constructor(kind: DriveErrorKind, message?: string, extra: { status?: number; remote?: DriveFileMeta } = {}) {
    super(message ?? kind)
    this.name = 'DriveError'
    this.kind = kind
    this.status = extra.status
    this.remote = extra.remote
  }
}

export const CLACK_MIME = 'application/vnd.clack+json'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const META_FIELDS = 'id,name,version,modifiedTime,parents,trashed'

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export interface DriveClientDeps {
  /** Returns a valid access token or null. */
  getToken: () => string | null
  clearToken: () => void
  fetch: FetchLike
}

export class DriveClient {
  constructor(private deps: DriveClientDeps) {}

  private async request(url: string, init: RequestInit = {}): Promise<Response> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new DriveError('offline', 'You are offline.')
    }
    const token = this.deps.getToken()
    if (!token) throw new DriveError('auth', 'Not connected to Google Drive.', { status: 401 })
    let res: Response
    try {
      res = await this.deps.fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` },
      })
    } catch (e) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new DriveError('offline', 'You are offline.')
      }
      throw new DriveError('network', e instanceof Error ? e.message : 'Network error')
    }
    if (res.ok) return res
    throw await this.toError(res)
  }

  private async toError(res: Response): Promise<DriveError> {
    let reason = ''
    let message = res.statusText || `HTTP ${res.status}`
    try {
      const body = await res.json()
      reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? ''
      message = body?.error?.message ?? message
    } catch {
      /* non-JSON body */
    }
    const status = res.status
    if (status === 401) {
      this.deps.clearToken()
      return new DriveError('auth', message, { status })
    }
    if (status === 403) {
      if (/rateLimit|quota|userRateLimit/i.test(reason)) return new DriveError('network', message, { status })
      return new DriveError('permission', message, { status })
    }
    if (status === 404) return new DriveError('not-found', message, { status })
    if (status === 409 || status === 412) return new DriveError('conflict', message, { status })
    if (status >= 500 || status === 429) return new DriveError('network', message, { status })
    return new DriveError('unknown', message, { status })
  }

  async createFile(folderId: string | undefined, name: string, text: string): Promise<DriveFileMeta> {
    const metadata: Record<string, unknown> = { name, mimeType: CLACK_MIME, appProperties: { clack: '1' } }
    if (folderId) metadata.parents = [folderId]
    const boundary = `clack_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${CLACK_MIME}\r\n\r\n${text}\r\n--${boundary}--`
    const res = await this.request(`${UPLOAD}/files?uploadType=multipart&fields=${META_FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    return (await res.json()) as DriveFileMeta
  }

  async getMeta(fileId: string): Promise<DriveFileMeta> {
    const res = await this.request(`${API}/files/${encodeURIComponent(fileId)}?fields=${META_FIELDS}`)
    return (await res.json()) as DriveFileMeta
  }

  async updateFile(
    fileId: string,
    text: string,
    opts: { expectedVersion?: string; force?: boolean } = {},
  ): Promise<DriveFileMeta> {
    const meta = await this.getMeta(fileId)
    if (meta.trashed) throw new DriveError('not-found', 'The file is in the Drive trash.', { remote: meta })
    if (opts.expectedVersion && meta.version !== opts.expectedVersion && !opts.force) {
      throw new DriveError('conflict', 'The file changed in Drive since it was last loaded.', { remote: meta })
    }
    const res = await this.request(
      `${UPLOAD}/files/${encodeURIComponent(fileId)}?uploadType=media&fields=${META_FIELDS}`,
      { method: 'PATCH', headers: { 'Content-Type': CLACK_MIME }, body: text },
    )
    return (await res.json()) as DriveFileMeta
  }

  async downloadFile(fileId: string): Promise<{ text: string; meta: DriveFileMeta }> {
    const meta = await this.getMeta(fileId)
    if (meta.trashed) throw new DriveError('not-found', 'The file is in the Drive trash.', { remote: meta })
    const res = await this.request(`${API}/files/${encodeURIComponent(fileId)}?alt=media`)
    return { text: await res.text(), meta }
  }
}

// ---------------------------------------------------------------- config / auth

function clientId() {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
}
function apiKey() {
  return process.env.NEXT_PUBLIC_GOOGLE_API_KEY
}
function appId() {
  return process.env.NEXT_PUBLIC_GOOGLE_APP_ID
}

export function driveConfigured(): boolean {
  return Boolean(clientId() && apiKey() && appId())
}

// Access token lives in memory only (never localStorage).
let token: { value: string; expiresAt: number } | null = null

function currentToken(): string | null {
  if (token && Date.now() < token.expiresAt - 5000) return token.value
  token = null
  return null
}

export function isConnected(): boolean {
  return currentToken() !== null
}

let fetchImpl: FetchLike = (input, init) => fetch(input, init)
/** Test hook: replace the fetch implementation of the default client. */
export function __setFetch(f: FetchLike | null) {
  fetchImpl = f ?? ((input, init) => fetch(input, init))
}
/** Test hook: set or clear the in-memory token. */
export function __setToken(value: string | null, ttlMs = 3600_000) {
  token = value ? { value, expiresAt: Date.now() + ttlMs } : null
}

const defaultClient = new DriveClient({
  getToken: currentToken,
  clearToken: () => {
    token = null
  },
  fetch: (i, init) => fetchImpl(i, init),
})

// ---------------------------------------------------------------- script loading

/* eslint-disable @typescript-eslint/no-explicit-any */
const scriptPromises = new Map<string, Promise<void>>()
function loadScript(src: string): Promise<void> {
  let p = scriptPromises.get(src)
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.src = src
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => {
        scriptPromises.delete(src)
        s.remove()
        reject(new DriveError(navigator.onLine === false ? 'offline' : 'network', `Could not load ${src}`))
      }
      document.head.appendChild(s)
    })
    scriptPromises.set(src, p)
  }
  return p
}

function requireConfigured() {
  if (!driveConfigured()) throw new DriveError('not-configured', 'Google Drive is not configured for this build.')
}

export async function connect(): Promise<void> {
  requireConfigured()
  await loadScript('https://accounts.google.com/gsi/client')
  const g = (window as any).google
  await new Promise<void>((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId(),
      scope: SCOPE,
      callback: (resp: any) => {
        if (resp.error || !resp.access_token) {
          reject(new DriveError(resp.error === 'access_denied' ? 'permission' : 'auth', resp.error_description ?? resp.error))
          return
        }
        token = { value: resp.access_token, expiresAt: Date.now() + Number(resp.expires_in ?? 3600) * 1000 }
        resolve()
      },
      error_callback: (err: any) => {
        reject(
          err?.type === 'popup_closed' || err?.type === 'popup_failed_to_open'
            ? new DriveError('popup-closed', 'The Google sign-in window was closed.')
            : new DriveError('auth', err?.message ?? 'Google sign-in failed'),
        )
      },
    })
    client.requestAccessToken({ prompt: isConnected() ? '' : undefined })
  })
}

export function disconnect(): void {
  const t = token?.value
  token = null
  try {
    const g = typeof window !== 'undefined' ? (window as any).google : undefined
    if (t && g?.accounts?.oauth2?.revoke) g.accounts.oauth2.revoke(t, () => {})
  } catch {
    /* best effort */
  }
}

// ---------------------------------------------------------------- picker

async function ensureToken(): Promise<string> {
  if (!isConnected()) await connect()
  return currentToken()!
}

async function runPicker(
  configure: (g: any) => any,
): Promise<{ id: string; name: string } | null> {
  requireConfigured()
  const oauth = await ensureToken()
  await loadScript('https://apis.google.com/js/api.js')
  await new Promise<void>((resolve, reject) => {
    ;(window as any).gapi.load('picker', { callback: resolve, onerror: () => reject(new DriveError('network', 'Could not load Google Picker')) })
  })
  const g = (window as any).google
  return new Promise((resolve) => {
    const picker = new g.picker.PickerBuilder()
      .addView(configure(g))
      .setOAuthToken(oauth)
      .setDeveloperKey(apiKey())
      .setAppId(appId())
      .setCallback((data: any) => {
        if (data.action === g.picker.Action.PICKED) {
          const d = data.docs?.[0]
          resolve(d ? { id: d.id, name: d.name } : null)
        } else if (data.action === g.picker.Action.CANCEL) {
          resolve(null)
        }
      })
      .build()
    picker.setVisible(true)
  })
}

export function pickFolder() {
  return runPicker((g) =>
    new g.picker.DocsView(g.picker.ViewId.FOLDERS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(true)
      .setMimeTypes('application/vnd.google-apps.folder'),
  )
}

export function pickClackFile() {
  return runPicker((g) => new g.picker.DocsView().setIncludeFolders(true).setMimeTypes(CLACK_MIME))
}

// ---------------------------------------------------------------- convenience wrappers

export const createFile = (folderId: string | undefined, name: string, text: string) =>
  defaultClient.createFile(folderId, name, text)
export const getMeta = (fileId: string) => defaultClient.getMeta(fileId)
export const updateFile = (fileId: string, text: string, opts: { expectedVersion?: string; force?: boolean } = {}) =>
  defaultClient.updateFile(fileId, text, opts)
export const downloadFile = (fileId: string) => defaultClient.downloadFile(fileId)
