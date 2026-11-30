'use client'

import { memo, useEffect, useRef } from 'react'
import type { OutlineEntry } from '@/lib/clack/commands'
import type { PageGeometry } from '@/lib/clack/pagination'

export type SidebarTab = 'pages' | 'outline'

const THUMB_WIDTH = 128

interface Props {
  tab: SidebarTab
  onTab: (t: SidebarTab) => void
  pageCount: number
  visiblePage: number
  geom: PageGeometry
  thumbHtml: string
  vars: Record<string, string>
  outline: OutlineEntry[]
  onPage: (page: number) => void
  onHeading: (pos: number) => void
}

export const Sidebar = memo(function Sidebar(p: Props) {
  const scale = THUMB_WIDTH / p.geom.pageWidth
  const listRef = useRef<HTMLOListElement>(null)

  // Keep the highlighted thumbnail in view as the writer scrolls the manuscript.
  useEffect(() => {
    if (p.tab !== 'pages') return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-page="${p.visiblePage}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [p.visiblePage, p.tab])

  const tabs: { id: SidebarTab; label: string }[] = [
    { id: 'pages', label: 'Pages' },
    { id: 'outline', label: 'Outline' },
  ]

  return (
    <aside className="clack-sidebar" aria-label="Navigation">
      <div className="clack-tabs" role="tablist" aria-label="Sidebar views">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`clack-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={p.tab === t.id}
            aria-controls={`clack-panel-${t.id}`}
            tabIndex={p.tab === t.id ? 0 : -1}
            className="clack-tab"
            onClick={() => p.onTab(t.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault()
                const next = p.tab === 'pages' ? 'outline' : 'pages'
                p.onTab(next)
                document.getElementById(`clack-tab-${next}`)?.focus()
              }
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {p.tab === 'pages' ? (
        <div id="clack-panel-pages" role="tabpanel" aria-labelledby="clack-tab-pages" className="clack-panel">
          <ol ref={listRef} className="clack-thumbs">
            {Array.from({ length: p.pageCount }, (_, i) => {
              const n = i + 1
              const top = i * (p.geom.pageHeight + p.geom.gap)
              const current = n === p.visiblePage
              return (
                <li key={n} data-page={n}>
                  <button
                    type="button"
                    className={'clack-thumb' + (current ? ' is-current' : '')}
                    aria-current={current ? 'page' : undefined}
                    aria-label={`Page ${n} of ${p.pageCount}`}
                    onClick={() => p.onPage(n)}
                  >
                    <span className="clack-thumb-paper" style={{ width: THUMB_WIDTH, height: p.geom.pageHeight * scale }} aria-hidden="true">
                      <span
                        className="clack-thumb-sheet"
                        style={{ width: p.geom.pageWidth, transform: `scale(${scale}) translateY(${-top}px)` }}
                      >
                        <span
                          className="clack-thumb-content clack-ms"
                          style={{ ...p.vars, left: p.geom.marginLeft, top: p.geom.marginTop, width: p.geom.contentWidth } as React.CSSProperties}
                          dangerouslySetInnerHTML={{ __html: p.thumbHtml }}
                        />
                      </span>
                    </span>
                    <span className="clack-thumb-num">{n}</span>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      ) : (
        <div id="clack-panel-outline" role="tabpanel" aria-labelledby="clack-tab-outline" className="clack-panel">
          {p.outline.length === 0 ? (
            <div className="clack-empty">
              <p className="clack-empty-title">No headings yet</p>
              <p>
                Choose <strong>Chapter (Heading 1)</strong>, Heading 2 or Heading 3 from the style menu, or press ⌘⌥1–3. Headings appear here, and Heading 1 marks chapters in
                your ebook.
              </p>
            </div>
          ) : (
            <ul className="clack-outline">
              {p.outline.map((h) => (
                <li key={h.pos} className={`clack-outline-l${h.level}`}>
                  <button type="button" className="clack-outline-item" onClick={() => p.onHeading(h.pos)}>
                    {h.text.trim() || <em className="clack-muted">Untitled heading</em>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  )
})
