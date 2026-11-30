'use client'

import { useEffect, useRef, useState } from 'react'

export interface MenuItem {
  id: string
  label: string
  shortcut?: string
  disabled?: boolean
  separatorBefore?: boolean
  run: () => void
}

/** Accessible menu button: arrow keys, Home/End, type-ahead, Escape returns focus to the button. */
export function FileMenu({ items, onClosed }: { items: MenuItem[]; onClosed?: () => void }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i >= 0)

  const openMenu = (index: number) => {
    setActive(index)
    setOpen(true)
  }
  const close = (focusButton: boolean) => {
    setOpen(false)
    if (focusButton) btnRef.current?.focus()
  }

  useEffect(() => {
    if (open) itemRefs.current[active]?.focus()
  }, [open, active])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && !btnRef.current?.contains(e.target as Node)) close(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const move = (dir: 1 | -1) => {
    const pos = enabled.indexOf(active)
    const next = enabled[(pos + dir + enabled.length) % enabled.length]
    setActive(next)
  }

  return (
    <div className="clack-menu-wrap">
      <button
        ref={btnRef}
        type="button"
        className={'clack-chrome-btn clack-menu-btn' + (open ? ' is-open' : '')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="clack-file-menu"
        onClick={() => (open ? close(false) : openMenu(enabled[0] ?? 0))}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openMenu(enabled[0] ?? 0)
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            openMenu(enabled[enabled.length - 1] ?? 0)
          }
        }}
      >
        File
      </button>
      {open && (
        <div
          ref={menuRef}
          id="clack-file-menu"
          role="menu"
          aria-label="File"
          className="clack-menu"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              move(1)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              move(-1)
            } else if (e.key === 'Home') {
              e.preventDefault()
              setActive(enabled[0])
            } else if (e.key === 'End') {
              e.preventDefault()
              setActive(enabled[enabled.length - 1])
            } else if (e.key === 'Escape') {
              e.preventDefault()
              close(true)
            } else if (e.key === 'Tab') {
              close(false)
            } else if (e.key.length === 1 && /\S/.test(e.key)) {
              const k = e.key.toLowerCase()
              const start = enabled.indexOf(active)
              for (let n = 1; n <= enabled.length; n++) {
                const idx = enabled[(start + n) % enabled.length]
                if (items[idx].label.toLowerCase().startsWith(k)) {
                  setActive(idx)
                  break
                }
              }
            }
          }}
        >
          {items.map((it, i) => (
            <div key={it.id} role="none">
              {it.separatorBefore && <div role="separator" className="clack-menu-sep" />}
              <button
                ref={(el) => {
                  itemRefs.current[i] = el
                }}
                type="button"
                role="menuitem"
                className="clack-menu-item"
                tabIndex={i === active ? 0 : -1}
                aria-disabled={it.disabled || undefined}
                onMouseEnter={() => !it.disabled && setActive(i)}
                onClick={() => {
                  if (it.disabled) return
                  setOpen(false)
                  onClosed?.()
                  it.run()
                }}
              >
                <span>{it.label}</span>
                {it.shortcut && <kbd className="clack-kbd">{it.shortcut}</kbd>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
