import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DriveClient, DriveError, driveConfigured } from '@/lib/clack/drive'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const meta = (over = {}) => ({ id: 'f1', name: 'a.clack', version: '5', modifiedTime: 't', ...over })

let token: string | null
let fetchMock: ReturnType<typeof vi.fn>
let client: DriveClient

beforeEach(() => {
  token = 'tok'
  fetchMock = vi.fn()
  client = new DriveClient({ getToken: () => token, clearToken: () => (token = null), fetch: fetchMock as never })
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})

describe('drive', () => {
  it('reports not configured without env', () => {
    expect(driveConfigured()).toBe(false)
  })

  it('creates with multipart body', async () => {
    fetchMock.mockResolvedValue(json(meta()))
    const r = await client.createFile('folder1', 'a.clack', '{"x":1}')
    expect(r.id).toBe('f1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('/upload/drive/v3/files?uploadType=multipart')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer tok')
    expect(init.headers['Content-Type']).toMatch(/^multipart\/related; boundary=/)
    const body = init.body as string
    expect(body).toContain('"parents":["folder1"]')
    expect(body).toContain('"mimeType":"application/vnd.clack+json"')
    expect(body).toContain('"appProperties":{"clack":"1"}')
    expect(body).toContain('{"x":1}')
  })

  it('updates when version matches', async () => {
    fetchMock.mockResolvedValueOnce(json(meta())).mockResolvedValueOnce(json(meta({ version: '6' })))
    const r = await client.updateFile('f1', 'text', { expectedVersion: '5' })
    expect(r.version).toBe('6')
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toContain('uploadType=media')
    expect(init.method).toBe('PATCH')
    expect(init.body).toBe('text')
  })

  it('throws conflict with remote meta on mismatch', async () => {
    fetchMock.mockResolvedValueOnce(json(meta({ version: '9' })))
    const err = await client.updateFile('f1', 't', { expectedVersion: '5' }).catch((e) => e)
    expect(err).toBeInstanceOf(DriveError)
    expect(err.kind).toBe('conflict')
    expect(err.remote.version).toBe('9')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('force overrides conflict', async () => {
    fetchMock.mockResolvedValueOnce(json(meta({ version: '9' }))).mockResolvedValueOnce(json(meta({ version: '10' })))
    const r = await client.updateFile('f1', 't', { expectedVersion: '5', force: true })
    expect(r.version).toBe('10')
  })

  it('trashed file is not-found', async () => {
    fetchMock.mockResolvedValueOnce(json(meta({ trashed: true })))
    const err = await client.updateFile('f1', 't', {}).catch((e) => e)
    expect(err.kind).toBe('not-found')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('401 maps to auth and clears token', async () => {
    fetchMock.mockResolvedValue(json({ error: { message: 'bad' } }, 401))
    const err = await client.getMeta('f1').catch((e) => e)
    expect(err.kind).toBe('auth')
    expect(err.status).toBe(401)
    expect(token).toBeNull()
  })

  it('missing token is auth', async () => {
    token = null
    expect((await client.getMeta('f1').catch((e) => e)).kind).toBe('auth')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('403 maps to permission', async () => {
    fetchMock.mockResolvedValue(json({ error: { errors: [{ reason: 'insufficientFilePermissions' }] } }, 403))
    expect((await client.getMeta('f1').catch((e) => e)).kind).toBe('permission')
  })

  it('404 maps to not-found', async () => {
    fetchMock.mockResolvedValue(json({ error: { message: 'nf' } }, 404))
    expect((await client.getMeta('f1').catch((e) => e)).kind).toBe('not-found')
  })

  it('offline maps to offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect((await client.getMeta('f1').catch((e) => e)).kind).toBe('offline')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('fetch TypeError maps to network', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    expect((await client.getMeta('f1').catch((e) => e)).kind).toBe('network')
  })

  it('downloads text and meta', async () => {
    fetchMock.mockResolvedValueOnce(json(meta())).mockResolvedValueOnce(new Response('hello'))
    const r = await client.downloadFile('f1')
    expect(r.text).toBe('hello')
    expect(fetchMock.mock.calls[1][0]).toContain('alt=media')
  })
})
