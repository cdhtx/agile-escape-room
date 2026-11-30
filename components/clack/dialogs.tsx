'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { DocSummary } from '@/lib/clack/storage'
import { FONT_CHOICES, SIZE_CHOICES } from '@/lib/clack/schema'
import { PAGE_SIZES_IN, type ClackDocument, type FontSetting, type PageSetup, type PageSize } from '@/lib/clack/types'

/** Modal built on <dialog>: native focus trap, Escape to close, focus restored to the opener. */
export function Modal(props: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; describedBy?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const opener = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => {
      if (d.open) d.close()
      // Focus restoration is handled by the app (usually back to the editor).
      void opener
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={'clack-dialog' + (props.wide ? ' clack-dialog-wide' : '')}
      aria-labelledby={titleId}
      aria-describedby={props.describedBy}
      onCancel={(e) => {
        e.preventDefault()
        props.onClose()
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) props.onClose()
      }}
    >
      <div className="clack-dialog-inner">
        <h2 id={titleId} className="clack-dialog-title">
          {props.title}
        </h2>
        {props.children}
      </div>
    </dialog>
  )
}

export function PromptDialog(props: {
  title: string
  label: string
  initial: string
  confirm: string
  hint?: string
  onSubmit: (value: string) => void
  onClose: () => void
}) {
  const [value, setValue] = useState(props.initial)
  const id = useId()
  return (
    <Modal title={props.title} onClose={props.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const v = value.trim()
          if (v) props.onSubmit(v)
        }}
      >
        <label htmlFor={id} className="clack-field-label">
          {props.label}
        </label>
        <input
          id={id}
          className="clack-input"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        {props.hint && <p className="clack-hint">{props.hint}</p>}
        <div className="clack-dialog-actions">
          <button type="button" className="clack-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="clack-btn clack-btn-primary" disabled={!value.trim()}>
            {props.confirm}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export interface MessageAction {
  label: string
  primary?: boolean
  run: () => void
}

export function MessageDialog(props: { title: string; body: ReactNode; actions?: MessageAction[]; onClose: () => void }) {
  const bodyId = useId()
  const actions = props.actions?.length ? props.actions : [{ label: 'OK', primary: true, run: props.onClose }]
  return (
    <Modal title={props.title} onClose={props.onClose} describedBy={bodyId}>
      <div id={bodyId} className="clack-dialog-body">
        {props.body}
      </div>
      <div className="clack-dialog-actions">
        {actions.map((a, i) => (
          <button
            key={a.label}
            type="button"
            autoFocus={i === actions.length - 1}
            className={'clack-btn' + (a.primary ? ' clack-btn-primary' : '')}
            onClick={a.run}
          >
            {a.label}
          </button>
        ))}
      </div>
    </Modal>
  )
}

export function PageSetupDialog(props: {
  pageSetup: PageSetup
  defaultFont: FontSetting
  onApply: (setup: PageSetup, font: FontSetting) => void
  onClose: () => void
}) {
  const [size, setSize] = useState<PageSize>(props.pageSetup.size)
  const [m, setM] = useState({ ...props.pageSetup.margins })
  const [font, setFont] = useState<FontSetting>({ ...props.defaultFont })
  const dims = PAGE_SIZES_IN[size]
  const usableW = dims.width - m.left - m.right
  const usableH = dims.height - m.top - m.bottom
  const valid = [m.top, m.right, m.bottom, m.left].every((v) => Number.isFinite(v) && v >= 0.25 && v <= 3) && usableW >= 2 && usableH >= 2
  const field = (key: keyof typeof m, label: string) => (
    <label className="clack-margin-field">
      <span>{label}</span>
      <input
        type="number"
        className="clack-input"
        min={0.25}
        max={3}
        step={0.05}
        value={m[key]}
        onChange={(e) => setM({ ...m, [key]: parseFloat(e.target.value) })}
      />
      <span aria-hidden="true">in</span>
    </label>
  )
  return (
    <Modal title="Page Setup" onClose={props.onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) props.onApply({ size, margins: m }, font)
        }}
      >
        <fieldset className="clack-fieldset">
          <legend>Paper</legend>
          {(['letter', 'a4'] as PageSize[]).map((s) => (
            <label key={s} className="clack-radio">
              <input type="radio" name="size" checked={size === s} onChange={() => setSize(s)} />
              {PAGE_SIZES_IN[s].label} <span className="clack-hint-inline">({PAGE_SIZES_IN[s].width} × {PAGE_SIZES_IN[s].height} in, portrait)</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="clack-fieldset">
          <legend>Margins</legend>
          <div className="clack-margin-grid">
            {field('top', 'Top')}
            {field('bottom', 'Bottom')}
            {field('left', 'Left')}
            {field('right', 'Right')}
          </div>
          {!valid && <p className="clack-error-text">Margins must be 0.25–3 in and leave at least 2 in of writing space.</p>}
        </fieldset>
        <fieldset className="clack-fieldset">
          <legend>Default writing font</legend>
          <div className="clack-row">
            <select className="clack-select" aria-label="Default font family" value={font.family} onChange={(e) => setFont({ ...font, family: e.target.value })}>
              {FONT_CHOICES.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.family}
                </option>
              ))}
            </select>
            <select className="clack-select" aria-label="Default font size" value={font.size} onChange={(e) => setFont({ ...font, size: Number(e.target.value) })}>
              {SIZE_CHOICES.map((s) => (
                <option key={s} value={s}>
                  {s} pt
                </option>
              ))}
            </select>
          </div>
        </fieldset>
        <div className="clack-dialog-actions">
          <button type="button" className="clack-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="clack-btn clack-btn-primary" disabled={!valid}>
            Apply
          </button>
        </div>
      </form>
    </Modal>
  )
}

export type ExportFormat = 'pdf' | 'docx' | 'epub'

export interface EpubFormValues {
  title: string
  author: string
  language: string
  cover?: { data: Uint8Array; mediaType: 'image/jpeg' | 'image/png'; name: string }
}

export function ExportDialog(props: {
  doc: ClackDocument
  busy: boolean
  initialFormat?: ExportFormat
  onExport: (format: ExportFormat, epub: EpubFormValues) => void
  onClose: () => void
}) {
  const [format, setFormat] = useState<ExportFormat>(props.initialFormat ?? 'pdf')
  const [title, setTitle] = useState(props.doc.epub?.title || props.doc.title)
  const [author, setAuthor] = useState(props.doc.epub?.author ?? '')
  const [language, setLanguage] = useState(props.doc.epub?.language || 'en')
  const [cover, setCover] = useState<EpubFormValues['cover']>()
  const [coverError, setCoverError] = useState<string | null>(null)
  const langOk = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language.trim())
  const epubOk = !!title.trim() && !!author.trim() && langOk
  return (
    <Modal title="Export" onClose={props.onClose} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (format === 'epub' && !epubOk) return
          props.onExport(format, { title: title.trim(), author: author.trim(), language: language.trim(), cover })
        }}
      >
        <fieldset className="clack-fieldset">
          <legend>Format</legend>
          <label className="clack-radio">
            <input type="radio" name="fmt" checked={format === 'pdf'} onChange={() => setFormat('pdf')} />
            PDF <span className="clack-hint-inline">— matches your page setup and page breaks</span>
          </label>
          <label className="clack-radio">
            <input type="radio" name="fmt" checked={format === 'docx'} onChange={() => setFormat('docx')} />
            Word (DOCX) <span className="clack-hint-inline">— editable; other apps may paginate differently</span>
          </label>
          <label className="clack-radio">
            <input type="radio" name="fmt" checked={format === 'epub'} onChange={() => setFormat('epub')} />
            EPUB 3 ebook <span className="clack-hint-inline">— reflowable, chapters from Heading 1</span>
          </label>
        </fieldset>
        {format === 'epub' && (
          <fieldset className="clack-fieldset">
            <legend>Book details</legend>
            <label className="clack-field-label">
              Book title
              <input className="clack-input" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </label>
            <label className="clack-field-label">
              Author
              <input className="clack-input" value={author} onChange={(e) => setAuthor(e.target.value)} required autoComplete="name" />
            </label>
            <label className="clack-field-label">
              Language
              <input className="clack-input clack-input-short" value={language} onChange={(e) => setLanguage(e.target.value)} aria-invalid={!langOk} />
              {!langOk && <span className="clack-error-text"> Use a language code such as en, en-US or fr.</span>}
            </label>
            <label className="clack-field-label">
              Cover image (optional, JPEG or PNG)
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="clack-file"
                onChange={async (e) => {
                  setCoverError(null)
                  const f = e.target.files?.[0]
                  if (!f) return setCover(undefined)
                  const type = f.type === 'image/png' ? 'image/png' : f.type === 'image/jpeg' ? 'image/jpeg' : null
                  if (!type) {
                    setCover(undefined)
                    setCoverError('Choose a JPEG or PNG image.')
                    return
                  }
                  setCover({ data: new Uint8Array(await f.arrayBuffer()), mediaType: type, name: f.name })
                }}
              />
              {cover && (
                <span className="clack-hint-inline">
                  {' '}
                  {cover.name}{' '}
                  <button type="button" className="clack-link" onClick={() => setCover(undefined)}>
                    Remove
                  </button>
                </span>
              )}
              {coverError && <span className="clack-error-text"> {coverError}</span>}
            </label>
            <p className="clack-hint">
              Page size, page numbers and print-only page breaks are left out; the e-reader controls type size and layout. Scene breaks and chapters are kept.
            </p>
          </fieldset>
        )}
        <p className="clack-hint">Exporting creates a separate file. Your draft and its save location are not changed.</p>
        <div className="clack-dialog-actions">
          <button type="button" className="clack-btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="clack-btn clack-btn-primary" disabled={props.busy || (format === 'epub' && !epubOk)}>
            {props.busy ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function OpenDialog(props: {
  recent: DocSummary[]
  currentId: string
  driveAvailable: boolean
  onOpenRecent: (id: string) => void
  onOpenFile: () => void
  onOpenDrive: () => void
  onClose: () => void
}) {
  return (
    <Modal title="Open" onClose={props.onClose} wide>
      <div className="clack-open-actions">
        <button type="button" className="clack-btn" onClick={props.onOpenFile} autoFocus>
          Open a .clack file…
        </button>
        <button type="button" className="clack-btn" onClick={props.onOpenDrive} aria-disabled={!props.driveAvailable}>
          Open from Google Drive…
        </button>
      </div>
      <h3 className="clack-subhead">Recent documents</h3>
      {props.recent.length === 0 ? (
        <p className="clack-hint">No recent documents yet.</p>
      ) : (
        <ul className="clack-recent" role="list">
          {props.recent.map((d) => (
            <li key={d.id}>
              <button type="button" className="clack-recent-item" onClick={() => props.onOpenRecent(d.id)} aria-current={d.id === props.currentId ? 'true' : undefined}>
                <span className="clack-recent-title">{d.title || 'Untitled'}</span>
                <span className="clack-recent-meta">
                  {d.destination?.kind === 'drive' ? 'Google Drive · ' : d.destination?.kind === 'file' ? `${d.destination.name} · ` : ''}
                  {formatWhen(d.updatedAt)}
                  {d.id === props.currentId ? ' · open now' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="clack-dialog-actions">
        <button type="button" className="clack-btn" onClick={props.onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}

export function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}
