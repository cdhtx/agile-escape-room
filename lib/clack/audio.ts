// Clack typewriter audio engine (browser-only; every entry point fails silently).

export type SoundProfile = 'portable' | 'office' | 'quiet'
export interface SoundSettings {
  profile: SoundProfile
  muted: boolean
  volume: number // 0..1
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = { profile: 'portable', muted: false, volume: 0.6 }

const STORAGE_KEY = 'clack.sound.v1'
const PROFILES: readonly SoundProfile[] = ['portable', 'office', 'quiet']
const KEY_VARIANTS = 4
const MAX_VOICES = 8
const BASE_URL = '/clack/sounds'

function isProfile(v: unknown): v is SoundProfile {
  return typeof v === 'string' && (PROFILES as readonly string[]).includes(v)
}

function sanitize(raw: unknown): SoundSettings {
  const d = DEFAULT_SOUND_SETTINGS
  if (!raw || typeof raw !== 'object') return { ...d }
  const o = raw as Record<string, unknown>
  const vol = typeof o.volume === 'number' && Number.isFinite(o.volume) ? Math.min(1, Math.max(0, o.volume)) : d.volume
  return {
    profile: isProfile(o.profile) ? o.profile : d.profile,
    muted: typeof o.muted === 'boolean' ? o.muted : d.muted,
    volume: vol,
  }
}

export function loadSoundSettings(): SoundSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_SOUND_SETTINGS }
  try {
    const s = window.localStorage.getItem(STORAGE_KEY)
    if (!s) return { ...DEFAULT_SOUND_SETTINGS }
    return sanitize(JSON.parse(s))
  } catch {
    return { ...DEFAULT_SOUND_SETTINGS }
  }
}

export function saveSoundSettings(s: SoundSettings): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(s)))
  } catch {
    /* storage unavailable */
  }
}

/** Policy: which keydown events make a typewriter sound. */
export function shouldPlayForKey(e: KeyboardEvent): 'key' | 'backspace' | null {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return null
  if (e.key === 'Backspace' || e.key === 'Delete') return 'backspace'
  if (e.key === 'Enter' || e.key === 'Tab') return 'key'
  if (e.key.length === 1) return 'key'
  return null
}

interface ProfileBuffers {
  keys: (AudioBuffer | null)[]
  backspace: AudioBuffer | null
}

export class TypewriterAudio {
  private settings: SoundSettings
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private buffers = new Map<SoundProfile, ProfileBuffers>()
  private loading = new Map<SoundProfile, Promise<void>>()
  private voices = new Set<AudioBufferSourceNode>()
  private lastVariant = -1
  private disposed = false

  constructor(settings: SoundSettings) {
    this.settings = sanitize(settings)
    this.getContext()
    if (!this.settings.muted) void this.ensureLoaded(this.settings.profile)
  }

  setSettings(s: SoundSettings): void {
    this.settings = sanitize(s)
    if (this.master) this.master.gain.value = this.settings.volume
    if (!this.settings.muted) void this.ensureLoaded(this.settings.profile)
  }

  playKey(): void {
    this.play(false)
  }

  playBackspace(): void {
    this.play(true)
  }

  dispose(): void {
    this.disposed = true
    for (const v of this.voices) {
      try {
        v.stop()
      } catch {
        /* already stopped */
      }
    }
    this.voices.clear()
    this.buffers.clear()
    this.loading.clear()
    try {
      void this.ctx?.close()
    } catch {
      /* ignore */
    }
    this.ctx = null
    this.master = null
  }

  private getContext(): AudioContext | null {
    if (this.ctx || this.disposed || typeof window === 'undefined') return this.ctx
    try {
      const w = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
      const Ctor = w.AudioContext ?? w.webkitAudioContext
      if (!Ctor) return null
      this.ctx = new Ctor()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.settings.volume
      this.master.connect(this.ctx.destination)
    } catch {
      this.ctx = null
      this.master = null
    }
    return this.ctx
  }

  private ensureLoaded(profile: SoundProfile): Promise<void> {
    const existing = this.loading.get(profile)
    if (existing) return existing
    const ctx = this.getContext()
    if (!ctx || typeof fetch === 'undefined') return Promise.resolve()
    const load = async (name: string): Promise<AudioBuffer | null> => {
      try {
        const res = await fetch(`${BASE_URL}/${profile}-${name}.wav`)
        if (!res.ok) return null
        const data = await res.arrayBuffer()
        return await new Promise<AudioBuffer | null>((resolve) => {
          try {
            const p = ctx.decodeAudioData(data, resolve, () => resolve(null))
            if (p && typeof p.catch === 'function') p.catch(() => resolve(null))
          } catch {
            resolve(null)
          }
        })
      } catch {
        return null
      }
    }
    const p = (async () => {
      const [keys, backspace] = await Promise.all([
        Promise.all(Array.from({ length: KEY_VARIANTS }, (_, i) => load(`key-${i + 1}`))),
        load('backspace'),
      ])
      if (!this.disposed) this.buffers.set(profile, { keys, backspace })
    })().catch(() => {
      this.loading.delete(profile) // allow retry
    })
    this.loading.set(profile, p)
    return p
  }

  private play(backspace: boolean): void {
    try {
      if (this.settings.muted || this.disposed) return
      const ctx = this.getContext()
      if (!ctx || !this.master) return
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
      const bufs = this.buffers.get(this.settings.profile)
      if (!bufs) {
        void this.ensureLoaded(this.settings.profile)
        return
      }
      const avail = bufs.keys.map((b, i) => (b ? i : -1)).filter((i) => i >= 0)
      let buffer: AudioBuffer | null = backspace ? bufs.backspace : null
      if (!buffer) {
        if (avail.length === 0) return
        const choices = avail.length > 1 ? avail.filter((i) => i !== this.lastVariant) : avail
        const idx = choices[Math.floor(Math.random() * choices.length)]
        this.lastVariant = idx
        buffer = bufs.keys[idx]
      }
      if (!buffer) return
      if (this.voices.size >= MAX_VOICES) {
        const oldest = this.voices.values().next().value
        if (oldest) {
          try {
            oldest.stop()
          } catch {
            /* ignore */
          }
          this.voices.delete(oldest)
        }
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * 0.03
      src.connect(this.master)
      src.onended = () => {
        this.voices.delete(src)
        try {
          src.disconnect()
        } catch {
          /* ignore */
        }
      }
      this.voices.add(src)
      src.start()
    } catch {
      /* fail silently */
    }
  }
}
