import { describe, it, expect, beforeEach } from 'vitest'
import {
  shouldPlayForKey,
  loadSoundSettings,
  saveSoundSettings,
  DEFAULT_SOUND_SETTINGS,
} from '@/lib/clack/audio'

const ev = (key: string, init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key, ...init })

describe('shouldPlayForKey', () => {
  it('plays for printable characters and space', () => {
    expect(shouldPlayForKey(ev('a'))).toBe('key')
    expect(shouldPlayForKey(ev('A', { shiftKey: true }))).toBe('key')
    expect(shouldPlayForKey(ev(' '))).toBe('key')
    expect(shouldPlayForKey(ev('é'))).toBe('key')
  })
  it('plays key for Enter and Tab, backspace for Backspace/Delete', () => {
    expect(shouldPlayForKey(ev('Enter'))).toBe('key')
    expect(shouldPlayForKey(ev('Tab'))).toBe('key')
    expect(shouldPlayForKey(ev('Backspace'))).toBe('backspace')
    expect(shouldPlayForKey(ev('Delete'))).toBe('backspace')
  })
  it('allows repeat', () => {
    expect(shouldPlayForKey(ev('a', { repeat: true }))).toBe('key')
  })
  it('is silent for shortcuts', () => {
    expect(shouldPlayForKey(ev('s', { ctrlKey: true }))).toBeNull()
    expect(shouldPlayForKey(ev('s', { metaKey: true }))).toBeNull()
    expect(shouldPlayForKey(ev('b', { altKey: true }))).toBeNull()
    expect(shouldPlayForKey(ev('Backspace', { ctrlKey: true }))).toBeNull()
  })
  it('is silent for navigation, modifiers, F-keys, Escape', () => {
    for (const k of ['ArrowLeft', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown', 'Escape', 'F5', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Dead']) {
      expect(shouldPlayForKey(ev(k))).toBeNull()
    }
  })
  it('is silent while composing', () => {
    expect(shouldPlayForKey(ev('a', { isComposing: true }))).toBeNull()
  })
})

describe('sound settings persistence', () => {
  // vitest.setup.ts replaces localStorage with a no-op mock; install a real in-memory one.
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
      },
    })
  })

  it('returns defaults when nothing stored', () => {
    expect(loadSoundSettings()).toEqual(DEFAULT_SOUND_SETTINGS)
    expect(DEFAULT_SOUND_SETTINGS).toEqual({ profile: 'portable', muted: false, volume: 0.6 })
  })
  it('round-trips', () => {
    saveSoundSettings({ profile: 'office', muted: true, volume: 0.25 })
    expect(loadSoundSettings()).toEqual({ profile: 'office', muted: true, volume: 0.25 })
  })
  it('falls back on bad JSON', () => {
    localStorage.setItem('clack.sound.v1', '{not json')
    expect(loadSoundSettings()).toEqual(DEFAULT_SOUND_SETTINGS)
    localStorage.setItem('clack.sound.v1', '42')
    expect(loadSoundSettings()).toEqual(DEFAULT_SOUND_SETTINGS)
  })
  it('clamps out-of-range volume', () => {
    localStorage.setItem('clack.sound.v1', JSON.stringify({ profile: 'quiet', muted: false, volume: 7 }))
    expect(loadSoundSettings().volume).toBe(1)
    localStorage.setItem('clack.sound.v1', JSON.stringify({ profile: 'quiet', muted: false, volume: -2 }))
    expect(loadSoundSettings().volume).toBe(0)
  })
  it('uses defaults for unknown profile / wrong types', () => {
    localStorage.setItem('clack.sound.v1', JSON.stringify({ profile: 'jackhammer', muted: 'yes', volume: 'loud' }))
    expect(loadSoundSettings()).toEqual(DEFAULT_SOUND_SETTINGS)
  })
  it('clamps on save', () => {
    saveSoundSettings({ profile: 'portable', muted: false, volume: 3 })
    expect(JSON.parse(localStorage.getItem('clack.sound.v1')!).volume).toBe(1)
  })
})
