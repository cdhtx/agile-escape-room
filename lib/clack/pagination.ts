import { Plugin, PluginKey, type EditorState, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import type { Node as PMNodeT } from 'prosemirror-model'
import { PAGE_SIZES_IN, PX_PER_IN, type PageSetup } from './types'

/**
 * Pagination for a single continuous ProseMirror document.
 *
 * The manuscript is one editable flow, so typing, selection, paste and undo all
 * work across page boundaries. Page boundaries are *view decorations*: a "gap"
 * widget placed at the start of the first line of each new page, tall enough to
 * push that line to the top of the next page's content area. Gaps are never
 * part of the document.
 *
 * Layout pass:
 *  1. hide all gap widgets (CSS class on an ancestor; no DOM mutation inside the editor)
 *  2. measure block and line boxes in "flow" coordinates (unpaginated)
 *  3. greedily fill pages of height `contentHeight`
 *  4. if the break list changed, dispatch new decorations
 */

export const PAGE_GAP = 28

export interface PageGeometry {
  pageWidth: number
  pageHeight: number
  marginTop: number
  marginRight: number
  marginBottom: number
  marginLeft: number
  contentWidth: number
  contentHeight: number
  gap: number
}

export function geometryFor(setup: PageSetup): PageGeometry {
  const size = PAGE_SIZES_IN[setup.size]
  const pageWidth = Math.round(size.width * PX_PER_IN)
  const pageHeight = Math.round(size.height * PX_PER_IN)
  const m = setup.margins
  const marginTop = Math.round(m.top * PX_PER_IN)
  const marginRight = Math.round(m.right * PX_PER_IN)
  const marginBottom = Math.round(m.bottom * PX_PER_IN)
  const marginLeft = Math.round(m.left * PX_PER_IN)
  return {
    pageWidth,
    pageHeight,
    marginTop,
    marginRight,
    marginBottom,
    marginLeft,
    contentWidth: pageWidth - marginLeft - marginRight,
    contentHeight: pageHeight - marginTop - marginBottom,
    gap: PAGE_GAP,
  }
}

export interface PageBreak {
  /** Doc position the next page starts at. */
  pos: number
  /** True if the break falls inside a textblock (between two lines). */
  inline: boolean
  /** True if caused by an explicit page_break node. */
  manual: boolean
  /** Height of the gap widget in px (zoom 1). */
  height: number
}

export interface LayoutInfo {
  breaks: PageBreak[]
  pageCount: number
}

interface PagState {
  decos: DecorationSet
  breaks: PageBreak[]
}

export const paginationKey = new PluginKey<PagState>('clackPagination')

const META = 'clackPagination'

/**
 * Negative tolerance: a line must fit with 1px to spare, so sub-pixel rounding in
 * a print engine never pushes it onto an extra page.
 */
const EPS = -1

function gapWidget(b: PageBreak, index: number) {
  return Decoration.widget(
    b.pos,
    () => {
      const el = document.createElement(b.inline ? 'span' : 'div')
      el.className = 'clack-gap' + (b.manual ? ' clack-gap-manual' : '')
      el.setAttribute('contenteditable', 'false')
      el.setAttribute('aria-hidden', 'true')
      el.dataset.page = String(index + 2)
      el.style.height = `${b.height}px`
      return el
    },
    {
      side: -1,
      ignoreSelection: true,
      key: `gap:${index}:${b.inline ? 'i' : 'b'}:${b.height.toFixed(2)}`,
    },
  )
}

function buildDecos(doc: PMNodeT, breaks: PageBreak[]) {
  return DecorationSet.create(
    doc,
    breaks.map((b, i) => gapWidget(b, i)),
  )
}

function sameBreaks(a: PageBreak[], b: PageBreak[]) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i].pos !== b[i].pos || a[i].inline !== b[i].inline || Math.abs(a[i].height - b[i].height) > 0.25) return false
  }
  return true
}

interface Line {
  top: number
  bottom: number
  /** client coords used for posAtCoords */
  cx: number
  cy: number
}

/** Group a textblock's client rects into visual lines (flow coordinates). */
function linesOf(dom: HTMLElement, originTop: number, scale: number): Line[] {
  const range = document.createRange()
  range.selectNodeContents(dom)
  const rects = Array.from(range.getClientRects()).filter((r) => r.height > 0)
  range.detach?.()
  rects.sort((a, b) => a.top - b.top || a.left - b.left)
  const lines: { top: number; bottom: number; left: number }[] = []
  for (const r of rects) {
    const mid = (r.top + r.bottom) / 2
    const last = lines[lines.length - 1]
    if (last && mid >= last.top && mid <= last.bottom) {
      last.top = Math.min(last.top, r.top)
      last.bottom = Math.max(last.bottom, r.bottom)
      last.left = Math.min(last.left, r.left)
    } else if (last && r.top < last.bottom - 1 && r.bottom > last.top + 1) {
      last.top = Math.min(last.top, r.top)
      last.bottom = Math.max(last.bottom, r.bottom)
      last.left = Math.min(last.left, r.left)
    } else {
      lines.push({ top: r.top, bottom: r.bottom, left: r.left })
    }
  }
  return lines.map((l) => ({
    top: (l.top - originTop) / scale,
    bottom: (l.bottom - originTop) / scale,
    cx: l.left + 1,
    cy: (l.top + l.bottom) / 2,
  }))
}

export function measureBreaks(view: EditorView, geom: PageGeometry, measuringHost: HTMLElement): PageBreak[] {
  const root = view.dom as HTMLElement
  measuringHost.classList.add('clack-measuring')
  try {
    const rootRect = root.getBoundingClientRect()
    const scale = root.offsetHeight > 0 ? rootRect.height / root.offsetHeight || 1 : 1
    const originTop = rootRect.top
    const H = geom.contentHeight
    const breaks: Omit<PageBreak, 'height'>[] = []
    const starts: number[] = [] // flow y at which each break's page starts
    let pageStart = 0
    let firstOnPage = true
    // Previous block if it was a heading that started on the current page (keep-with-next).
    let pendingHeading: { pos: number; top: number } | null = null

    const pushBreak = (pos: number, y: number, inline: boolean, manual: boolean) => {
      breaks.push({ pos, inline, manual })
      starts.push(y)
      pageStart = y
      firstOnPage = true
    }

    const doc = view.state.doc
    doc.forEach((node, offset) => {
      const pos = offset
      const dom = view.nodeDOM(pos) as HTMLElement | null
      if (!dom || !(dom instanceof HTMLElement)) return
      const r = dom.getBoundingClientRect()
      const top = (r.top - originTop) / scale
      const bottom = (r.bottom - originTop) / scale

      if (node.type.name === 'page_break') {
        if (bottom - pageStart > H + EPS && !firstOnPage) pushBreak(pos, top, false, false)
        pushBreak(pos + node.nodeSize, bottom, false, true)
        pendingHeading = null
        return
      }

      if (bottom - pageStart <= H + EPS) {
        firstOnPage = false
        pendingHeading = node.type.name === 'heading' ? { pos, top } : null
        return
      }

      // Overflows the current page.
      if (!node.isTextblock) {
        if (!firstOnPage) pushBreak(pos, top, false, false)
        firstOnPage = false
        pendingHeading = null
        return
      }

      let lines = linesOf(dom, originTop, scale)
      if (lines.length === 0) lines = [{ top, bottom, cx: r.left + 1, cy: (r.top + r.bottom) / 2 }]
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        if (line.bottom - pageStart <= H + EPS) {
          firstOnPage = false
          continue
        }
        if (firstOnPage) {
          // A single line taller than the page: nothing we can do.
          firstOnPage = false
          continue
        }
        if (i === 0) {
          // Break before the whole block; keep a heading with the paragraph that follows it.
          if (pendingHeading && pendingHeading.top > pageStart + 1) {
            pushBreak(pendingHeading.pos, pendingHeading.top, false, false)
            // Re-check this block's lines against the new page.
            i = -1
            firstOnPage = false
            pendingHeading = null
            continue
          }
          pushBreak(pos, top, false, false)
        } else {
          let at = view.posAtCoords({ left: line.cx, top: line.cy })?.pos
          const min = pos + 1
          const max = pos + node.nodeSize - 1
          if (at == null || at <= min || at > max) {
            // Fall back: break before the block.
            pushBreak(pos, top, false, false)
            i = -1
            continue
          }
          // posAtCoords may land after the first character of the line; walk back to the line start.
          const prevLine = lines[i - 1]
          while (at > min) {
            const c = view.coordsAtPos(at - 1, 1)
            const cy = (c.top + c.bottom) / 2
            if ((cy - originTop) / scale <= prevLine.bottom) break
            at--
          }
          pushBreak(at, line.top, true, false)
        }
        firstOnPage = false
      }
      pendingHeading = node.type.name === 'heading' ? { pos, top } : null
    })

    // Convert break positions to gap heights.
    const result: PageBreak[] = []
    let prevStart = 0
    for (let i = 0; i < breaks.length; i++) {
      const y = starts[i]
      const remaining = Math.max(0, prevStart + H - y)
      result.push({ ...breaks[i], height: remaining + geom.marginBottom + geom.gap + geom.marginTop })
      prevStart = y
    }
    return result
  } finally {
    measuringHost.classList.remove('clack-measuring')
  }
}

export interface PaginationOptions {
  getGeometry: () => PageGeometry
  /** Element that is an ancestor of the editor (outside view.dom) used to toggle the measuring class. */
  getHost: () => HTMLElement | null
  onLayout: (info: LayoutInfo, view: EditorView) => void
}

export function paginationPlugin(opts: PaginationOptions) {
  let scheduled = false
  let viewRef: EditorView | null = null

  const run = () => {
    scheduled = false
    const view = viewRef
    const host = opts.getHost()
    if (!view || !host || !(view.dom as HTMLElement).isConnected) return
    const breaks = measureBreaks(view, opts.getGeometry(), host)
    const current = paginationKey.getState(view.state)?.breaks ?? []
    if (!sameBreaks(current, breaks)) {
      const tr = view.state.tr.setMeta(META, breaks).setMeta('addToHistory', false)
      view.dispatch(tr)
    }
    opts.onLayout({ breaks, pageCount: breaks.length + 1 }, view)
  }

  const schedule = () => {
    if (scheduled) return
    scheduled = true
    // Microtask: after ProseMirror has updated the DOM but before the browser paints.
    queueMicrotask(run)
  }

  return {
    plugin: new Plugin<PagState>({
      key: paginationKey,
      state: {
        init: () => ({ decos: DecorationSet.empty, breaks: [] }),
        apply(tr: Transaction, prev: PagState, _old: EditorState, next: EditorState): PagState {
          const meta = tr.getMeta(META) as PageBreak[] | undefined
          if (meta) return { breaks: meta, decos: buildDecos(next.doc, meta) }
          if (!tr.docChanged) return prev
          // Keep stale gaps roughly in place until the next layout pass replaces them.
          const breaks = prev.breaks.map((b) => ({ ...b, pos: tr.mapping.map(b.pos, -1) }))
          return { breaks, decos: prev.decos.map(tr.mapping, tr.doc) }
        },
      },
      props: {
        decorations(state) {
          return paginationKey.getState(state)?.decos
        },
      },
      view(view) {
        viewRef = view
        schedule()
        return {
          update(v, prevState) {
            viewRef = v
            if (v.state.doc !== prevState.doc) schedule()
          },
          destroy() {
            viewRef = null
          },
        }
      },
    }),
    /** Force a relayout (fonts loaded, page setup changed, theme changed…). */
    relayout: schedule,
  }
}

/** 1-based page number that contains document position `pos`. */
export function pageOfPos(breaks: PageBreak[], pos: number): number {
  let page = 1
  for (const b of breaks) {
    if (b.pos <= pos) page++
    else break
  }
  return page
}

/** Doc position at which a 1-based page starts. */
export function pageStartPos(breaks: PageBreak[], page: number): number {
  if (page <= 1) return 1
  return breaks[page - 2]?.pos ?? breaks[breaks.length - 1]?.pos ?? 1
}
