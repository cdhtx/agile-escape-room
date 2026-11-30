import type { Node as PMNodeT } from 'prosemirror-model'
import { FONT_CHOICES } from './schema'

const cache = new Map<string, boolean>()

/** True when the browser can render `family` (bundled webfont loaded, or installed system font). */
export function fontAvailable(family: string): boolean {
  if (typeof document === 'undefined') return true
  const known = FONT_CHOICES.find((f) => f.family === family)
  if (known?.bundled) {
    try {
      return document.fonts.check(`12px "${family}"`)
    } catch {
      return true
    }
  }
  if (cache.has(family)) return cache.get(family)!
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return true
  const sample = 'mmmmmmmmmmlliWW@#0O typewriter'
  let available = false
  for (const generic of ['monospace', 'serif', 'sans-serif']) {
    ctx.font = `72px ${generic}`
    const base = ctx.measureText(sample).width
    ctx.font = `72px "${family}", ${generic}`
    if (Math.abs(ctx.measureText(sample).width - base) > 0.5) {
      available = true
      break
    }
  }
  cache.set(family, available)
  return available
}

export function fontsUsed(doc: PMNodeT | undefined, defaultFamily: string): Set<string> {
  const used = new Set<string>([defaultFamily])
  doc?.descendants((n) => {
    for (const m of n.marks) if (m.type.name === 'font' && m.attrs.family) used.add(m.attrs.family as string)
    return true
  })
  return used
}

/** Human-readable fallback notice, or null when every font in use is available. */
export function detectUnavailableFont(doc: PMNodeT | undefined, defaultFamily: string): string | null {
  const missing = [...fontsUsed(doc, defaultFamily)].filter((f) => !fontAvailable(f))
  if (!missing.length) return null
  return `${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not available on this device; showing Courier Prime instead.`
}
