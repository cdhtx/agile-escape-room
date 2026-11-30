// Writes sample EPUBs for running EPUBCheck.
// Usage: npx tsx scripts/clack-sample-epub.ts <outDir>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { exportEpub } from '../lib/clack/export/epub'
import type { ClackDocument, PMNode } from '../lib/clack/types'

function crc32(buf: Buffer): number {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function solidPng(w: number, h: number, rgb: [number, number, number]): Uint8Array {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())])
  const raw = Buffer.concat(Array.from({ length: h }, () => row))
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
}

const t = (text: string, marks?: PMNode['marks']): PMNode => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...c: PMNode[]): PMNode => ({ type: 'paragraph', content: c })
const h = (level: number, text: string): PMNode => ({ type: 'heading', attrs: { level }, content: [t(text)] })

function mkdoc(content: PMNode[]): ClackDocument {
  return {
    id: 'sample',
    title: 'Sample & Co.',
    content: { type: 'doc', content },
    pageSetup: { size: 'letter', margins: { top: 1, right: 1, bottom: 1, left: 1 } },
    defaultFont: { family: 'Courier Prime', size: 12 },
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
  }
}

const full = mkdoc([
  p(t('By the Author')),
  { type: 'page_break' },
  h(1, 'Chapter One'),
  p(t('It was a '), t('dark', [{ type: 'italic' }]), t(' & stormy <night>.')),
  h(2, 'Part A'),
  p(t('Line one'), { type: 'hard_break' }, t('line two', [{ type: 'bold' }, { type: 'underline' }])),
  h(3, 'Detail'),
  { type: 'scene_break' },
  { type: 'paragraph', attrs: { align: 'center' }, content: [t('Centered')] },
  h(1, 'Chapter Two'),
  p(t('The end.')),
])
const single = mkdoc([p(t('No headings here.')), { type: 'scene_break' }, p(t('Still one section.'))])

const dir = process.argv[2]
if (!dir) {
  console.error('Usage: npx tsx scripts/clack-sample-epub.ts <outDir>')
  process.exit(1)
}
mkdirSync(dir, { recursive: true })
const opts = { title: 'Sample & Co.', author: 'A. Writer', language: 'en' }
async function main() {
  const cover = { data: solidPng(600, 800, [40, 60, 120]), mediaType: 'image/png' as const }
  const jobs: [string, ClackDocument, boolean][] = [
    ['with-cover.epub', full, true],
    ['no-cover.epub', full, false],
    ['single-section.epub', single, false],
  ]
  for (const [name, doc, withCover] of jobs) {
    const blob = await exportEpub(doc, { ...opts, ...(withCover ? { cover } : {}) })
    writeFileSync(join(dir, name), Buffer.from(await blob.arrayBuffer()))
    console.log('wrote', join(dir, name))
  }
}
main()
