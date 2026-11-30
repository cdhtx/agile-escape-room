#!/usr/bin/env node
// Synthesizes original typewriter sounds for Clack (no dependencies, deterministic).
// Usage: node scripts/generate-clack-sounds.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SR = 44100
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'clack', 'sounds')

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const buf = (ms) => new Float32Array(Math.round((SR * ms) / 1000))
const rand = (r, lo, hi) => lo + (hi - lo) * r()

// one-pole filters
function lowpass(x, fc) {
  const a = 1 - Math.exp((-2 * Math.PI * fc) / SR)
  let y = 0
  return x.map((v) => (y += a * (v - y)))
}
function highpass(x, fc) {
  const lp = lowpass(x, fc)
  return x.map((v, i) => v - lp[i])
}
function bandpass(x, lo, hi) {
  return lowpass(highpass(x, lo), hi)
}

// noise burst with exponential decay (tau in ms) starting at offset (ms)
function noiseBurst(out, r, startMs, tauMs, amp, filt) {
  const n = out.length
  const s = Math.round((SR * startMs) / 1000)
  const len = Math.min(n - s, Math.round(SR * tauMs * 8 / 1000))
  if (len <= 0) return
  let seg = new Float32Array(len)
  for (let i = 0; i < len; i++) seg[i] = (r() * 2 - 1) * Math.exp(-i / ((SR * tauMs) / 1000))
  if (filt) seg = filt(seg)
  addEnv(out, seg, s, amp)
}
function addEnv(out, seg, s, amp) {
  const att = Math.round(SR * 0.0004) // ~0.4ms attack
  for (let i = 0; i < seg.length && s + i < out.length; i++) {
    out[s + i] += seg[i] * amp * Math.min(1, (i + 1) / att)
  }
}
// damped sinusoid
function ring(out, startMs, freq, tauMs, amp, phase = 0) {
  const s = Math.round((SR * startMs) / 1000)
  const att = Math.round(SR * 0.0005)
  for (let i = 0; s + i < out.length; i++) {
    const t = i / SR
    const env = Math.exp(-t / (tauMs / 1000))
    if (env < 1e-4) break
    out[s + i] += amp * env * Math.min(1, (i + 1) / att) * Math.sin(2 * Math.PI * freq * t + phase)
  }
}

const PROFILES = {
  portable: {
    peakDb: -3,
    key(r, v) {
      const p = 1 + (v - 2.5) * 0.04 + rand(r, -0.02, 0.02) // pitch factor
      const o = buf(75)
      noiseBurst(o, r, rand(r, 0, 0.4), 1.2, 1.0, (x) => highpass(x, 3200))
      noiseBurst(o, r, 0.2, 3, 0.35, (x) => bandpass(x, 1500, 7000))
      ring(o, 0, 1050 * p, 9, 0.5, rand(r, 0, 1))
      ring(o, 0, 4300 * p, 7, 0.28)
      ring(o, 0, 6800 * p, 4, 0.14)
      // light bottom-out tick
      noiseBurst(o, r, rand(r, 9, 12), 1.5, 0.3, (x) => bandpass(x, 800, 4000))
      return o
    },
    backspace(r) {
      const o = buf(110)
      for (const [t, p, a] of [[0, 0.82, 0.85], [34, 0.7, 1]]) {
        noiseBurst(o, r, t, 1.5, a, (x) => highpass(x, 2400))
        ring(o, t, 820 * p, 11, 0.5 * a)
        ring(o, t, 3400 * p, 7, 0.25 * a)
      }
      ring(o, 34, 240, 25, 0.4)
      return o
    },
  },
  office: {
    peakDb: -3,
    key(r, v) {
      const p = 1 + (v - 2.5) * 0.035 + rand(r, -0.02, 0.02)
      const o = buf(150)
      noiseBurst(o, r, rand(r, 0, 0.5), 3, 0.7, (x) => bandpass(x, 300, 3500))
      noiseBurst(o, r, 0.3, 1.2, 0.5, (x) => highpass(x, 2000))
      ring(o, 0, 165 * p, 38, 1.0, rand(r, 0, 1))
      ring(o, 0, 410 * p, 22, 0.55)
      ring(o, 0, 780 * p, 14, 0.25)
      // metallic ring tail (inharmonic partials)
      ring(o, 1, 2310 * p, 55, 0.2)
      ring(o, 1, 3170 * p, 48, 0.16)
      ring(o, 1, 5230 * p, 34, 0.1)
      // carriage/bottom-out thunk
      const t2 = rand(r, 13, 17)
      noiseBurst(o, r, t2, 5, 0.45, (x) => lowpass(x, 1400))
      ring(o, t2, 110 * p, 30, 0.5)
      return o
    },
    backspace(r) {
      const o = buf(170)
      for (const [t, p, a] of [[0, 0.8, 0.8], [46, 0.62, 1]]) {
        noiseBurst(o, r, t, 3, 0.6 * a, (x) => bandpass(x, 300, 3000))
        ring(o, t, 150 * p, 40, 0.9 * a)
        ring(o, t, 390 * p, 22, 0.45 * a)
        ring(o, t + 1, 1900 * p, 60, 0.18 * a)
        ring(o, t + 1, 2750 * p, 50, 0.12 * a)
      }
      ring(o, 46, 90, 50, 0.6)
      return o
    },
  },
  quiet: {
    peakDb: -12,
    key(r, v) {
      const p = 1 + (v - 2.5) * 0.04 + rand(r, -0.02, 0.02)
      const o = buf(55)
      noiseBurst(o, r, rand(r, 0, 0.4), 2.2, 1.0, (x) => lowpass(x, 1300))
      ring(o, 0, 240 * p, 11, 0.7, rand(r, 0, 1))
      ring(o, 0, 520 * p, 7, 0.25)
      return lowpass(o, 2200)
    },
    backspace(r) {
      const o = buf(85)
      for (const [t, p, a] of [[0, 0.85, 0.7], [26, 0.7, 1]]) {
        noiseBurst(o, r, t, 2.5, a, (x) => lowpass(x, 1000))
        ring(o, t, 200 * p, 12, 0.7 * a)
      }
      return lowpass(o, 1800)
    },
  },
}

function normalize(x, peakDb) {
  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  const g = peak > 0 ? Math.pow(10, peakDb / 20) / peak : 1
  // 2ms fade-out to avoid end clicks
  const f = Math.round(SR * 0.002)
  return x.map((v, i) => {
    const fo = i >= x.length - f ? (x.length - 1 - i) / f : 1
    return v * g * fo
  })
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2))
  const h = Buffer.alloc(44)
  h.write('RIFF', 0)
  h.writeUInt32LE(36 + data.length, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20) // PCM
  h.writeUInt16LE(1, 22) // mono
  h.writeUInt32LE(SR, 24)
  h.writeUInt32LE(SR * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}

mkdirSync(OUT, { recursive: true })
let pi = 0
for (const [name, prof] of Object.entries(PROFILES)) {
  pi++
  for (let v = 1; v <= 4; v++) {
    const r = mulberry32(pi * 1000 + v * 37)
    writeFileSync(join(OUT, `${name}-key-${v}.wav`), wav(normalize(prof.key(r, v), prof.peakDb)))
  }
  const r = mulberry32(pi * 1000 + 999)
  writeFileSync(join(OUT, `${name}-backspace.wav`), wav(normalize(prof.backspace(r), prof.peakDb)))
}
console.log(`Wrote sounds to ${OUT}`)
