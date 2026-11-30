import type { EditorView } from 'prosemirror-view'
import { fontFaceCss, manuscriptCss, manuscriptVars } from './manuscript-css'
import { PAGE_SIZES_IN, type ClackDocument } from './types'

/**
 * Clean print output. The editor's measured page breaks become forced CSS
 * breaks, and @page uses the document's paper size and margins, so the print
 * engine's content box equals the editor's content box and no extra breaks occur.
 */

function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
}

/** Clone the editor DOM without editing affordances. */
export function cloneManuscript(view: EditorView, mode: 'print' | 'thumb'): HTMLElement {
  const clone = view.dom.cloneNode(true) as HTMLElement
  clone.removeAttribute('contenteditable')
  clone.removeAttribute('role')
  clone.removeAttribute('aria-label')
  clone.removeAttribute('aria-multiline')
  clone.removeAttribute('id')
  clone.removeAttribute('tabindex')
  clone.className = 'clack-ms'
  clone.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'))
  clone.querySelectorAll('.ProseMirror-separator, .ProseMirror-gapcursor').forEach((el) => el.remove())
  if (mode === 'print') {
    clone.querySelectorAll('.clack-gap').forEach((gap) => {
      const brk = document.createElement(gap.tagName === 'SPAN' ? 'span' : 'div')
      brk.className = 'clack-print-break'
      gap.replaceWith(brk)
    })
  }
  return clone
}

export function buildPrintHtml(view: EditorView, doc: ClackDocument, opts: { base: string; standalone: boolean }): string {
  const size = PAGE_SIZES_IN[doc.pageSetup.size]
  const m = doc.pageSetup.margins
  const vars = manuscriptVars(doc.defaultFont)
  const varCss = Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(';')
  const body = cloneManuscript(view, 'print')
  const width = size.width - m.left - m.right
  const css = `
${fontFaceCss(opts.base)}
@page{size:${size.width}in ${size.height}in;margin:${m.top}in ${m.right}in ${m.bottom}in ${m.left}in}
html,body{margin:0;padding:0;background:#fff}
.clack-ms{${varCss};--clack-ink:#000;width:${width}in}
${manuscriptCss('.clack-ms')}
.clack-ms .clack-print-break{display:block;height:0;break-before:page;page-break-before:always}
.clack-ms .clack-page-break{display:block;height:0;margin:0;visibility:hidden}
@media screen{
  body{background:#e9e6df;font-family:system-ui,sans-serif}
  .bar{position:sticky;top:0;display:flex;gap:12px;align-items:center;padding:10px 16px;background:#fff;border-bottom:1px solid #ccc;z-index:1}
  .bar button{font:inherit;padding:6px 14px;border-radius:6px;border:1px solid #888;background:#1b1a17;color:#fff;cursor:pointer}
  .paper{background:#fff;margin:24px auto;padding:${m.top}in ${m.right}in ${m.bottom}in ${m.left}in;width:${width}in;box-shadow:0 1px 6px rgba(0,0,0,.2)}
  .clack-ms .clack-print-break{height:${m.bottom + m.top}in;margin:0 -${m.left + 0.5}in;border-top:1px dashed #bbb}
}
@media print{.bar{display:none}.paper{padding:0;margin:0;box-shadow:none}}
`
  const bar = opts.standalone
    ? `<div class="bar"><button type="button" onclick="window.print()">Print…</button><span>${escapeHtml(doc.title)} — print view. Choose a printer and page range in the print dialog.</span></div>`
    : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title><style>${css}</style></head><body>${bar}<div class="paper">${body.outerHTML}</div></body></html>`
}

/** Print via a hidden iframe so the app's chrome never reaches the printer. Resolves when the dialog closes. */
export function printViaIframe(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    frame.srcdoc = html
    frame.onload = async () => {
      try {
        const w = frame.contentWindow
        if (!w) throw new Error('Print frame unavailable')
        await w.document.fonts?.ready
        w.focus()
        w.print()
        resolve()
      } catch (e) {
        reject(e)
      } finally {
        setTimeout(() => frame.remove(), 1000)
      }
    }
    document.body.appendChild(frame)
  })
}

/** Standalone print view in a new tab/window (fallback when the host blocks printing). */
export function openPrintWindow(html: string): boolean {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
  const w = window.open(url, '_blank')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return !!w
}

export function inEmbeddedHost(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}
