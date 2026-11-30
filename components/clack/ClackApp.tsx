'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EditorView } from 'prosemirror-view'
import { Plugin, PluginKey, TextSelection, type Transaction } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { undo, redo } from 'prosemirror-history'
import type { Command } from 'prosemirror-state'

import { FONT_CHOICES, SIZE_CHOICES, type Align } from '@/lib/clack/schema'
import { createEditorState } from '@/lib/clack/editor-setup'
import {
  BLOCK_STYLES,
  currentAlign,
  currentBlockStyle,
  currentFont,
  insertPageBreak,
  insertSceneBreak,
  markActive,
  outlineOf,
  setAlign,
  setBlockStyle,
  setFont,
  toggleBold,
  toggleItalic,
  toggleUnderline,
  wordCount,
  type BlockStyle,
} from '@/lib/clack/commands'
import { geometryFor, pageOfPos, pageStartPos, paginationPlugin, type LayoutInfo, type PageGeometry } from '@/lib/clack/pagination'
import { fontFaceCss, manuscriptCss, manuscriptVars } from '@/lib/clack/manuscript-css'
import { buildPrintHtml, cloneManuscript, inEmbeddedHost, openPrintWindow, printViaIframe } from '@/lib/clack/print'
import {
  createBlankDocument,
  duplicateDocument,
  getLastOpenId,
  listRecent,
  loadDraft,
  saveDraft,
  setLastOpenId,
  type DocSummary,
} from '@/lib/clack/storage'
import { ClackFormatError, fileNameFor, parseClack, sanitizeFileName, serializeClack } from '@/lib/clack/format'
import { downloadBlob, openClackFile, saveAsFile, saveToHandle, supportsFilePicker } from '@/lib/clack/file-handles'
import { TypewriterAudio, loadSoundSettings, saveSoundSettings, shouldPlayForKey, type SoundProfile, type SoundSettings } from '@/lib/clack/audio'
import * as drive from '@/lib/clack/drive'
import type { ClackDocument, Destination, FontSetting, PageSetup } from '@/lib/clack/types'
import { detectUnavailableFont } from '@/lib/clack/fonts'

import { FileMenu, type MenuItem } from './FileMenu'
import { Sidebar, type SidebarTab } from './Sidebar'
import { ExportDialog, MessageDialog, OpenDialog, PageSetupDialog, PromptDialog, formatWhen, type EpubFormValues, type ExportFormat, type MessageAction } from './dialogs'
import { Icon } from './icons'

const MANUSCRIPT_STYLE = fontFaceCss() + manuscriptCss('.clack-app .clack-ms')

/* ------------------------------------------------------------------ prefs */

type Theme = 'daylight' | 'night'
interface UiPrefs {
  theme: Theme
  zoom: number
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  typewriterScroll: boolean
}
const UI_KEY = 'clack.ui.v1'
const DEFAULT_UI: UiPrefs = { theme: 'daylight', zoom: 1, sidebarOpen: true, sidebarTab: 'pages', typewriterScroll: false }
const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2]

function loadUi(): UiPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(UI_KEY) || '{}')
    return {
      theme: raw.theme === 'night' ? 'night' : 'daylight',
      zoom: ZOOMS.includes(raw.zoom) ? raw.zoom : 1,
      sidebarOpen: typeof raw.sidebarOpen === 'boolean' ? raw.sidebarOpen : true,
      sidebarTab: raw.sidebarTab === 'outline' ? 'outline' : 'pages',
      typewriterScroll: !!raw.typewriterScroll,
    }
  } catch {
    return DEFAULT_UI
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const MOD = isMac ? '⌘' : 'Ctrl+'
const SHIFT = isMac ? '⇧' : 'Shift+'
const ALT = isMac ? '⌥' : 'Alt+'

/* ------------------------------------------------- inactive selection plugin */

/** Keep the selection visible when focus moves to the toolbar, sidebar or a dialog. */
const inactiveKey = new PluginKey<boolean>('clackInactiveSel')
const inactiveSelectionPlugin = new Plugin<boolean>({
  key: inactiveKey,
  state: {
    init: () => false,
    apply: (tr, v) => {
      const m = tr.getMeta(inactiveKey)
      return m === undefined ? v : (m as boolean)
    },
  },
  props: {
    decorations(state) {
      if (!inactiveKey.getState(state)) return null
      const { from, to, empty } = state.selection
      if (empty) return null
      return DecorationSet.create(state.doc, [Decoration.inline(from, to, { class: 'clack-inactive-sel' })])
    },
    handleDOMEvents: {
      blur(view) {
        view.dispatch(view.state.tr.setMeta(inactiveKey, true).setMeta('addToHistory', false))
        return false
      },
      focus(view) {
        view.dispatch(view.state.tr.setMeta(inactiveKey, false).setMeta('addToHistory', false))
        return false
      },
    },
  },
})

/* ------------------------------------------------------------- status types */

type LocalStatus = { state: 'idle' | 'saving' | 'saved' | 'failed'; at?: string; error?: string }
interface DestStatus {
  state: 'pending' | 'ok' | 'error' | 'info'
  text: string
  actions?: MessageAction[]
}

type DialogState =
  | { kind: 'prompt'; title: string; label: string; initial: string; confirm: string; hint?: string; onSubmit: (v: string) => void }
  | { kind: 'message'; title: string; body: React.ReactNode; actions?: MessageAction[] }
  | { kind: 'pageSetup' }
  | { kind: 'export'; format?: ExportFormat }
  | { kind: 'open'; recent: DocSummary[] }

function initialDocument(): ClackDocument {
  const last = getLastOpenId()
  const fromLast = last ? loadDraft(last) : null
  if (fromLast) return fromLast
  const recent = listRecent(1)[0]
  const fromRecent = recent ? loadDraft(recent.id) : null
  if (fromRecent) return fromRecent
  const blank = createBlankDocument('Untitled')
  saveDraft(blank)
  return blank
}

function destLabel(d?: Destination): string | null {
  if (!d) return null
  return d.kind === 'drive' ? `Drive · ${d.name}` : `File · ${d.name}`
}

/* ===================================================================== app */

export default function ClackApp() {
  const [ui, setUi] = useState<UiPrefs>(loadUi)
  const [sound, setSound] = useState<SoundSettings>(loadSoundSettings)
  const [meta, setMetaState] = useState<ClackDocument>(initialDocument)
  const metaRef = useRef(meta)
  const setMeta = useCallback((next: ClackDocument) => {
    metaRef.current = next
    setMetaState(next)
  }, [])

  const geom = useMemo(() => geometryFor(meta.pageSetup), [meta.pageSetup])
  const geomRef = useRef<PageGeometry>(geom)
  geomRef.current = geom

  const [layout, setLayout] = useState<LayoutInfo>({ breaks: [], pageCount: 1 })
  const layoutRef = useRef(layout)
  const [, setTick] = useState(0)
  const [local, setLocal] = useState<LocalStatus>({ state: 'saved', at: meta.updatedAt })
  const [dest, setDest] = useState<DestStatus | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [visiblePage, setVisiblePage] = useState(1)
  const [thumbHtml, setThumbHtml] = useState('')
  const [titleDraft, setTitleDraft] = useState(meta.title)
  const [fontWarning, setFontWarning] = useState<string | null>(null)

  const viewRef = useRef<EditorView | null>(null)
  const mountRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const audioRef = useRef<TypewriterAudio | null>(null)
  const lastTypedRef = useRef(0)
  const centerPendingRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const thumbTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const uiRef = useRef(ui)
  uiRef.current = ui
  const soundRef = useRef(sound)
  soundRef.current = sound

  /* ---------------------------------------------------------- persistence */

  useEffect(() => {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify(ui))
    } catch {
      /* preferences are a convenience */
    }
  }, [ui])

  useEffect(() => {
    saveSoundSettings(sound)
    audioRef.current?.setSettings(sound)
  }, [sound])

  const snapshot = useCallback((): ClackDocument => {
    const view = viewRef.current
    const m = metaRef.current
    if (!view) return m
    const { anchor, head } = view.state.selection
    return { ...m, content: view.state.doc.toJSON(), selection: { anchor, head } }
  }, [])

  const flushSave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const doc = snapshot()
    const res = saveDraft(doc)
    if (res.ok) {
      metaRef.current = { ...metaRef.current, updatedAt: res.savedAt }
      setLocal({ state: 'saved', at: res.savedAt })
    } else {
      setLocal({ state: 'failed', error: res.error })
    }
    return res.ok
  }, [snapshot])

  const scheduleSave = useCallback(
    (showSaving: boolean) => {
      if (showSaving) setLocal((l) => (l.state === 'saving' ? l : { state: 'saving' }))
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(flushSave, showSaving ? 450 : 1200)
    },
    [flushSave],
  )

  useEffect(() => {
    const onHide = () => {
      if (saveTimer.current) flushSave()
    }
    const onVis = () => document.visibilityState === 'hidden' && onHide()
    window.addEventListener('pagehide', onHide)
    window.addEventListener('beforeunload', onHide)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('beforeunload', onHide)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [flushSave])

  /* ---------------------------------------------------------- thumbnails */

  const refreshThumbs = useCallback(() => {
    if (thumbTimer.current) clearTimeout(thumbTimer.current)
    thumbTimer.current = setTimeout(() => {
      const view = viewRef.current
      if (!view || !uiRef.current.sidebarOpen || uiRef.current.sidebarTab !== 'pages') return
      setThumbHtml(cloneManuscript(view, 'thumb').innerHTML)
    }, 250)
  }, [])

  /* ---------------------------------------------------------- editor view */

  const centerCaret = useCallback(() => {
    const view = viewRef.current
    const sc = scrollerRef.current
    if (!view || !sc) return
    const c = view.coordsAtPos(view.state.selection.head)
    const r = sc.getBoundingClientRect()
    const delta = (c.top + c.bottom) / 2 - (r.top + r.height / 2)
    if (Math.abs(delta) > 2) sc.scrollTop += delta
  }, [])

  const paginationRef = useRef<ReturnType<typeof paginationPlugin> | null>(null)
  if (!paginationRef.current) {
    paginationRef.current = paginationPlugin({
      getGeometry: () => geomRef.current,
      getHost: () => sheetRef.current,
      onLayout: (info) => {
        const prev = layoutRef.current
        const changed = prev.pageCount !== info.pageCount || prev.breaks.length !== info.breaks.length || prev.breaks.some((b, i) => b.pos !== info.breaks[i].pos || b.height !== info.breaks[i].height)
        if (changed) {
          layoutRef.current = info
          setLayout(info)
        }
        refreshThumbs()
        if (centerPendingRef.current) {
          centerPendingRef.current = false
          requestAnimationFrame(centerCaret)
        }
      },
    })
  }

  const makeState = useCallback(
    (doc: ClackDocument) => createEditorState(doc.content, doc.selection, [paginationRef.current!.plugin, inactiveSelectionPlugin]),
    [],
  )

  useEffect(() => {
    if (!mountRef.current || viewRef.current) return
    audioRef.current = new TypewriterAudio(soundRef.current)
    const view = new EditorView(mountRef.current, {
      state: makeState(metaRef.current),
      attributes: {
        class: 'clack-ms',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Manuscript',
        spellcheck: 'true',
        id: 'clack-manuscript',
      },
      scrollMargin: { top: 120, bottom: 120, left: 20, right: 20 },
      scrollThreshold: { top: 60, bottom: 60, left: 0, right: 0 },
      handleKeyDown(_v, e) {
        const kind = shouldPlayForKey(e)
        if (kind) {
          lastTypedRef.current = performance.now()
          if (kind === 'key') audioRef.current?.playKey()
          else audioRef.current?.playBackspace()
        }
        return false
      },
      dispatchTransaction(tr: Transaction) {
        const v = viewRef.current!
        v.updateState(v.state.apply(tr))
        if (tr.docChanged) {
          scheduleSave(true)
          if (uiRef.current.typewriterScroll && performance.now() - lastTypedRef.current < 250) centerPendingRef.current = true
        } else if (tr.selectionSet) {
          scheduleSave(false)
        }
        if (tr.docChanged || tr.selectionSet || tr.storedMarksSet) setTick((t) => t + 1)
      },
    })
    viewRef.current = view
    setTick((t) => t + 1)
    // Restore the caret and bring it into view once the first layout is done.
    requestAnimationFrame(() => {
      view.focus()
      requestAnimationFrame(() => {
        try {
          const c = view.coordsAtPos(view.state.selection.head)
          const sc = scrollerRef.current
          if (sc) sc.scrollTop += c.top - sc.getBoundingClientRect().top - sc.clientHeight / 3
        } catch {
          /* ignore */
        }
      })
    })
    // Repaginate once webfonts are ready, and whenever more fonts finish loading.
    const relayout = () => paginationRef.current?.relayout()
    document.fonts?.ready.then(relayout)
    document.fonts?.addEventListener?.('loadingdone', relayout)
    return () => {
      document.fonts?.removeEventListener?.('loadingdone', relayout)
      view.destroy()
      viewRef.current = null
      audioRef.current?.dispose()
      audioRef.current = null
    }
  }, [makeState, scheduleSave])

  // Page geometry or document changes require a fresh layout before paint.
  useLayoutEffect(() => {
    paginationRef.current?.relayout()
  }, [geom, meta.id, meta.defaultFont.family, meta.defaultFont.size])

  useEffect(() => {
    if (ui.sidebarOpen && ui.sidebarTab === 'pages') refreshThumbs()
  }, [ui.sidebarOpen, ui.sidebarTab, refreshThumbs, layout])

  // Font availability (FR-12): communicate fallbacks.
  useEffect(() => {
    const check = () => setFontWarning(detectUnavailableFont(viewRef.current?.state.doc, meta.defaultFont.family))
    check()
    document.fonts?.ready.then(check)
  }, [meta.defaultFont.family, layout])

  /* ------------------------------------------------------------- helpers */

  const view = viewRef.current
  const state = view?.state

  const focusEditor = useCallback(() => {
    requestAnimationFrame(() => viewRef.current?.focus())
  }, [])

  const run = useCallback(
    (cmd: Command) => {
      const v = viewRef.current
      if (!v) return
      cmd(v.state, v.dispatch, v)
      v.focus()
    },
    [],
  )

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 5000)
  }, [])

  const closeDialog = useCallback(() => {
    setDialog(null)
    focusEditor()
  }, [focusEditor])

  const updateMeta = useCallback(
    (patch: Partial<ClackDocument>) => {
      setMeta({ ...metaRef.current, ...patch })
      scheduleSave(true)
    },
    [setMeta, scheduleSave],
  )

  const scrollToPos = useCallback((pos: number, where: 'top' | 'page', page?: number) => {
    const v = viewRef.current
    const sc = scrollerRef.current
    if (!v || !sc) return
    const z = uiRef.current.zoom
    if (where === 'page' && page) {
      const sheetTop = sheetRef.current!.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
      sc.scrollTo({ top: sheetTop + (page - 1) * (geomRef.current.pageHeight + geomRef.current.gap) * z - 16 })
    } else {
      const c = v.coordsAtPos(pos)
      sc.scrollTop += c.top - sc.getBoundingClientRect().top - 72 * z
    }
  }, [])

  const goToPage = useCallback(
    (page: number) => {
      const v = viewRef.current
      if (!v) return
      const pos = Math.min(pageStartPos(layoutRef.current.breaks, page), v.state.doc.content.size)
      const sel = TextSelection.near(v.state.doc.resolve(pos), 1)
      v.dispatch(v.state.tr.setSelection(sel).setMeta('addToHistory', false))
      v.focus()
      scrollToPos(pos, 'page', page)
    },
    [scrollToPos],
  )

  const goToHeading = useCallback(
    (pos: number) => {
      const v = viewRef.current
      if (!v) return
      const sel = TextSelection.near(v.state.doc.resolve(Math.min(pos + 1, v.state.doc.content.size)))
      v.dispatch(v.state.tr.setSelection(sel).setMeta('addToHistory', false))
      v.focus()
      scrollToPos(sel.head, 'top')
    },
    [scrollToPos],
  )

  const onScroll = useCallback(() => {
    const sc = scrollerRef.current
    const sheet = sheetRef.current
    if (!sc || !sheet) return
    const z = uiRef.current.zoom
    const g = geomRef.current
    const sheetTop = sheet.getBoundingClientRect().top - sc.getBoundingClientRect().top
    const mid = sc.clientHeight / 2 - sheetTop
    const page = Math.max(1, Math.min(layoutRef.current.pageCount, Math.floor(mid / ((g.pageHeight + g.gap) * z)) + 1))
    setVisiblePage((p) => (p === page ? p : page))
  }, [])

  useEffect(onScroll, [layout, ui.zoom, onScroll])

  /* ------------------------------------------------------ document ops */

  const openDocument = useCallback(
    (doc: ClackDocument) => {
      if (viewRef.current && metaRef.current.id !== doc.id) flushSave()
      setLastOpenId(doc.id)
      setMeta(doc)
      setTitleDraft(doc.title)
      geomRef.current = geometryFor(doc.pageSetup)
      setDest(null)
      setLocal({ state: 'saved', at: doc.updatedAt })
      const v = viewRef.current
      if (v) {
        v.updateState(makeState(doc))
        setTick((t) => t + 1)
        requestAnimationFrame(() => {
          v.focus()
          scrollToPos(v.state.selection.head, 'top')
        })
      }
    },
    [flushSave, makeState, setMeta, scrollToPos],
  )

  const newDocument = useCallback(() => {
    flushSave()
    const d = createBlankDocument('Untitled')
    const res = saveDraft(d)
    if (!res.ok) setLocal({ state: 'failed', error: res.error })
    openDocument(d)
    showToast('New document created.')
  }, [flushSave, openDocument, showToast])

  const commitTitle = useCallback(
    (raw: string) => {
      const title = raw.trim() || 'Untitled'
      setTitleDraft(title)
      if (title !== metaRef.current.title) updateMeta({ title })
    },
    [updateMeta],
  )

  const duplicate = useCallback(() => {
    setDialog({
      kind: 'prompt',
      title: 'Duplicate document',
      label: 'Name for the copy',
      initial: `${metaRef.current.title} (copy)`,
      confirm: 'Duplicate',
      hint: 'The copy is a separate document with no save location until you save it.',
      onSubmit: (name) => {
        flushSave()
        const copy = duplicateDocument(snapshot(), name)
        const res = saveDraft(copy)
        if (!res.ok) {
          setDialog({ kind: 'message', title: 'Could not duplicate', body: res.error })
          return
        }
        setDialog(null)
        openDocument(copy)
        showToast(`Now editing “${name}”.`)
      },
    })
  }, [flushSave, snapshot, openDocument, showToast])

  const rename = useCallback(() => {
    const el = document.getElementById('clack-title') as HTMLInputElement | null
    el?.focus()
    el?.select()
  }, [])

  const importText = useCallback(
    (text: string, name: string, destination?: Destination): ClackDocument | null => {
      try {
        const parsed = parseClack(text)
        const base = createBlankDocument(parsed.title)
        const doc: ClackDocument = { ...base, ...parsed, destination }
        return doc
      } catch (e) {
        const msg = e instanceof ClackFormatError ? e.message : 'The file could not be read.'
        setDialog({
          kind: 'message',
          title: `Can’t open “${name}”`,
          body: (
            <>
              <p>{msg}</p>
              <p className="clack-hint">Your open draft has not been changed.</p>
            </>
          ),
        })
        return null
      }
    },
    [],
  )

  const openFromDisk = useCallback(async () => {
    setDialog(null)
    try {
      const res = await openClackFile()
      if (!res) return focusEditor()
      const doc = importText(res.text, res.name, { kind: 'file', name: res.name, handleKey: res.handleKey })
      if (!doc) return
      const saved = saveDraft(doc)
      if (!saved.ok) setLocal({ state: 'failed', error: saved.error })
      openDocument(doc)
      setDest({ state: 'ok', text: `Opened ${res.name}` })
    } catch (e) {
      setDialog({ kind: 'message', title: 'Could not open file', body: String((e as Error)?.message || e) })
    }
  }, [importText, openDocument, focusEditor])

  /* ------------------------------------------------------ local file save */

  const saveAs = useCallback(async () => {
    const doc = snapshot()
    const text = serializeClack(doc)
    const doSave = async (name: string) => {
      setDest({ state: 'pending', text: `Saving ${name}…` })
      const out = await saveAsFile(text, name)
      if (out.kind === 'cancelled') {
        setDest(null)
        return focusEditor()
      }
      const destination: Destination = out.kind === 'picked' ? { kind: 'file', name: out.name, handleKey: out.handleKey } : { kind: 'file', name: out.name }
      updateMeta({ destination })
      flushSave()
      if (out.kind === 'picked') setDest({ state: 'ok', text: `Saved to ${out.name} · ${formatWhen(new Date().toISOString())}` })
      else
        setDest({
          state: 'info',
          text: `Downloaded ${out.name}`,
          actions: [],
        })
      if (out.kind === 'downloaded')
        showToast(`This browser can’t save to a chosen folder here, so “${out.name}” was downloaded to your Downloads folder instead.`)
      focusEditor()
    }
    if (supportsFilePicker() && !inEmbeddedHost()) {
      await doSave(fileNameFor(doc.title))
    } else {
      setDialog({
        kind: 'prompt',
        title: 'Save As',
        label: 'File name',
        initial: fileNameFor(doc.title),
        confirm: 'Download',
        hint: 'This browser or host can’t open a folder picker, so the editable .clack file will be downloaded. You can move it anywhere and reopen it with File → Open.',
        onSubmit: (name) => {
          setDialog(null)
          const n = name.toLowerCase().endsWith('.clack') ? name : `${sanitizeFileName(name)}.clack`
          void doSave(n)
        },
      })
    }
  }, [snapshot, updateMeta, flushSave, showToast, focusEditor])

  /* ------------------------------------------------------ Google Drive */

  const driveErrorStatus = useCallback(
    (e: unknown, retry: () => void, newDestination: () => void): void => {
      const err = e instanceof drive.DriveError ? e : null
      const kind = err?.kind ?? 'unknown'
      const keep = 'Your local draft is safe.'
      const reconnect: MessageAction = {
        label: 'Reconnect',
        run: async () => {
          try {
            await drive.connect()
            retry()
          } catch (er) {
            driveErrorStatus(er, retry, newDestination)
          }
        },
      }
      const retryA: MessageAction = { label: 'Retry', primary: true, run: retry }
      const newDest: MessageAction = { label: 'Save to new location…', run: newDestination }
      switch (kind) {
        case 'not-configured':
          setDest(null)
          setDialog({ kind: 'message', title: 'Google Drive isn’t set up', body: <DriveSetupBody /> })
          return
        case 'popup-closed':
          setDest({ state: 'info', text: 'Drive sign-in cancelled' })
          return
        case 'auth':
          setDest({ state: 'error', text: `Drive sign-in expired. ${keep}`, actions: [reconnect] })
          return
        case 'offline':
        case 'network':
          setDest({ state: 'error', text: `Can’t reach Google Drive${kind === 'offline' ? ' (offline)' : ''}. ${keep}`, actions: [retryA] })
          return
        case 'permission':
          setDest({ state: 'error', text: `Clack no longer has permission to this Drive file. ${keep}`, actions: [reconnect, newDest] })
          return
        case 'not-found':
          setDest({ state: 'error', text: `The Drive file was deleted or moved to the trash. ${keep}`, actions: [newDest] })
          return
        default:
          setDest({ state: 'error', text: `Drive save failed: ${err?.message || String(e)}. ${keep}`, actions: [retryA] })
      }
    },
    [],
  )

  const driveSaveNewRef = useRef<() => void>(() => {})

  const setDriveDestination = useCallback(
    (m: drive.DriveFileMeta, folder?: { id?: string; name?: string }) => {
      const prev = metaRef.current.destination
      const destination: Destination = {
        kind: 'drive',
        fileId: m.id,
        name: m.name,
        folderId: folder?.id ?? (prev?.kind === 'drive' ? prev.folderId : undefined),
        folderName: folder?.name ?? (prev?.kind === 'drive' ? prev.folderName : undefined),
        version: m.version,
        modifiedTime: m.modifiedTime,
      }
      updateMeta({ destination })
      flushSave()
    },
    [updateMeta, flushSave],
  )

  const driveCreate = useCallback(
    async (folder: { id: string; name: string } | null, name: string) => {
      const text = serializeClack(snapshot())
      setDest({ state: 'pending', text: `Saving to Drive${folder ? ` · ${folder.name}` : ''}…` })
      try {
        const m = await drive.createFile(folder?.id, name, text)
        setDriveDestination(m, folder ?? undefined)
        setDest({ state: 'ok', text: `Saved to Drive · ${formatWhen(m.modifiedTime || new Date().toISOString())}` })
      } catch (e) {
        driveErrorStatus(e, () => void driveCreate(folder, name), () => driveSaveNewRef.current())
      }
    },
    [snapshot, setDriveDestination, driveErrorStatus],
  )

  const driveSaveNew = useCallback(async () => {
    if (!drive.driveConfigured()) {
      setDialog({ kind: 'message', title: 'Google Drive isn’t set up', body: <DriveSetupBody /> })
      return
    }
    try {
      setDest({ state: 'pending', text: 'Connecting to Google Drive…' })
      if (!drive.isConnected()) await drive.connect()
      setDest({ state: 'pending', text: 'Choose a Drive folder…' })
      const folder = await drive.pickFolder()
      if (!folder) {
        setDest(null)
        return focusEditor()
      }
      setDest(null)
      setDialog({
        kind: 'prompt',
        title: 'Save to Google Drive',
        label: `File name in “${folder.name}”`,
        initial: fileNameFor(metaRef.current.title),
        confirm: 'Save',
        onSubmit: (name) => {
          setDialog(null)
          focusEditor()
          const n = name.toLowerCase().endsWith('.clack') ? name : `${sanitizeFileName(name)}.clack`
          void driveCreate(folder, n)
        },
      })
    } catch (e) {
      driveErrorStatus(e, () => void driveSaveNew(), () => void driveSaveNew())
    }
  }, [driveCreate, driveErrorStatus, focusEditor])
  driveSaveNewRef.current = () => void driveSaveNew()

  const driveUpdate = useCallback(
    async (force = false): Promise<void> => {
      const d = metaRef.current.destination
      if (d?.kind !== 'drive') return
      const text = serializeClack(snapshot())
      setDest({ state: 'pending', text: 'Saving to Drive…' })
      try {
        if (!drive.isConnected()) await drive.connect()
        const m = await drive.updateFile(d.fileId, text, { expectedVersion: d.version, force })
        setDriveDestination(m)
        setDest({ state: 'ok', text: `Saved to Drive · ${formatWhen(m.modifiedTime || new Date().toISOString())}` })
      } catch (e) {
        if (e instanceof drive.DriveError && e.kind === 'conflict') {
          setDest({ state: 'error', text: 'A newer version is on Drive. Your local draft is safe.', actions: [{ label: 'Resolve…', primary: true, run: () => showConflict(e.remote) }] })
          showConflict(e.remote)
          return
        }
        driveErrorStatus(e, () => void driveUpdate(force), () => driveSaveNewRef.current())
      }
    },
    // showConflict is defined below and stable via ref
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot, setDriveDestination, driveErrorStatus],
  )

  const openDriveVersion = useCallback(
    async (fileId: string) => {
      setDest({ state: 'pending', text: 'Opening Drive version…' })
      try {
        if (!drive.isConnected()) await drive.connect()
        const { text, meta: m } = await drive.downloadFile(fileId)
        const current = metaRef.current
        const existing = current.destination?.kind === 'drive' && current.destination.fileId === m.id ? current : listRecent(200).map((s) => (s.destination?.kind === 'drive' && s.destination.fileId === m.id ? loadDraft(s.id) : null)).find(Boolean) ?? null
        const imported = importText(text, m.name, {
          kind: 'drive',
          fileId: m.id,
          name: m.name,
          folderId: m.parents?.[0],
          version: m.version,
          modifiedTime: m.modifiedTime,
        })
        if (!imported) return setDest(null)
        let doc = imported
        if (existing) {
          // Keep the local draft as its own copy before replacing it with the Drive version.
          const localDoc = existing.id === current.id ? snapshot() : existing
          if (JSON.stringify(localDoc.content) !== JSON.stringify(imported.content)) {
            const backup = duplicateDocument(localDoc, `${localDoc.title} (local copy)`)
            saveDraft(backup)
            showToast(`Your local draft was kept as “${backup.title}”.`)
          }
          doc = { ...imported, id: existing.id, createdAt: existing.createdAt }
        }
        saveDraft(doc)
        openDocument(doc)
        setDest({ state: 'ok', text: `Opened from Drive · ${formatWhen(m.modifiedTime)}` })
      } catch (e) {
        driveErrorStatus(e, () => void openDriveVersion(fileId), () => driveSaveNewRef.current())
      }
    },
    [importText, openDocument, snapshot, showToast, driveErrorStatus],
  )

  const showConflictRef = useRef<(remote?: drive.DriveFileMeta) => void>(() => {})
  const showConflict = (remote?: drive.DriveFileMeta) => showConflictRef.current(remote)
  showConflictRef.current = (remote?: drive.DriveFileMeta) => {
    const d = metaRef.current.destination
    if (d?.kind !== 'drive') return
    setDialog({
      kind: 'message',
      title: 'Newer version on Google Drive',
      body: (
        <>
          <p>
            “{d.name}” was changed on Drive{remote?.modifiedTime ? ` (${new Date(remote.modifiedTime).toLocaleString()})` : ''} after your last save from Clack.
          </p>
          <p>Nothing has been overwritten. Your local draft is safe.</p>
        </>
      ),
      actions: [
        { label: 'Cancel', run: closeDialog },
        {
          label: 'Save my draft as a copy',
          run: () => {
            setDialog(null)
            const base = d.name.replace(/\.clack$/i, '')
            void driveCreate(d.folderId ? { id: d.folderId, name: d.folderName ?? 'Drive' } : null, `${base} (my copy).clack`)
          },
        },
        {
          label: 'Replace Drive version',
          run: () => {
            setDialog(null)
            void driveUpdate(true)
          },
        },
        {
          label: 'Open Drive version',
          primary: true,
          run: () => {
            setDialog(null)
            void openDriveVersion(d.fileId)
          },
        },
      ],
    })
  }

  const openFromDrive = useCallback(async () => {
    setDialog(null)
    if (!drive.driveConfigured()) {
      setDialog({ kind: 'message', title: 'Google Drive isn’t set up', body: <DriveSetupBody /> })
      return
    }
    try {
      if (!drive.isConnected()) await drive.connect()
      const f = await drive.pickClackFile()
      if (!f) return focusEditor()
      await openDriveVersion(f.id)
    } catch (e) {
      driveErrorStatus(e, () => void openFromDrive(), () => driveSaveNewRef.current())
    }
  }, [openDriveVersion, driveErrorStatus, focusEditor])

  const disconnectDrive = useCallback(() => {
    drive.disconnect()
    setDest({ state: 'info', text: 'Disconnected from Google Drive. Local drafts are unchanged.' })
  }, [])

  /* ------------------------------------------------------ Save dispatcher */

  const save = useCallback(async () => {
    flushSave()
    const d = metaRef.current.destination
    if (d?.kind === 'drive') return driveUpdate()
    if (d?.kind === 'file' && d.handleKey) {
      setDest({ state: 'pending', text: `Saving ${d.name}…` })
      const r = await saveToHandle(d.handleKey, serializeClack(snapshot()))
      if (r.ok) {
        setDest({ state: 'ok', text: `Saved to ${r.name} · ${formatWhen(new Date().toISOString())}` })
        return
      }
      if (r.needsPicker) return saveAs()
      setDest({ state: 'error', text: `Couldn’t write ${d.name}: ${r.error}. Your local draft is safe.`, actions: [{ label: 'Retry', primary: true, run: () => void save() }, { label: 'Save As…', run: () => void saveAs() }] })
      return
    }
    if (d?.kind === 'file') {
      // Download fallback destination: download a fresh copy, visibly.
      const name = d.name
      downloadBlob(new Blob([serializeClack(snapshot())], { type: 'application/vnd.clack+json' }), name)
      setDest({ state: 'info', text: `Downloaded ${name} · ${formatWhen(new Date().toISOString())}` })
      showToast(`Downloaded a new copy of “${name}”. This host can’t overwrite files in place.`)
      return
    }
    return saveAs()
  }, [flushSave, driveUpdate, snapshot, saveAs, showToast])

  /* ------------------------------------------------------ Print & export */

  const printHtml = useCallback(
    async (standalone: boolean) => {
      await document.fonts?.ready
      paginationRef.current?.relayout()
      await new Promise((r) => requestAnimationFrame(r))
      return buildPrintHtml(viewRef.current!, snapshot(), { base: window.location.origin, standalone })
    },
    [snapshot],
  )

  const openPrintView = useCallback(async () => {
    setDialog(null)
    const ok = openPrintWindow(await printHtml(true))
    if (!ok)
      setDialog({
        kind: 'message',
        title: 'Print view was blocked',
        body: <p>This host blocked opening a new window. Export a PDF instead and print it from your PDF viewer.</p>,
        actions: [
          { label: 'Cancel', run: closeDialog },
          { label: 'Export PDF…', primary: true, run: () => setDialog({ kind: 'export', format: 'pdf' }) },
        ],
      })
  }, [printHtml, closeDialog])

  const print = useCallback(async () => {
    if (inEmbeddedHost()) {
      setDialog({
        kind: 'message',
        title: 'Print',
        body: (
          <>
            <p>Clack is running inside another app, which may block the print dialog.</p>
            <p>Choose how to print. All options use your page setup and page breaks.</p>
          </>
        ),
        actions: [
          { label: 'Cancel', run: closeDialog },
          { label: 'Export PDF to print…', run: () => setDialog({ kind: 'export', format: 'pdf' }) },
          { label: 'Open print view', run: () => void openPrintView() },
          {
            label: 'Print here',
            primary: true,
            run: async () => {
              setDialog(null)
              await printViaIframe(await printHtml(false)).catch(() => openPrintView())
            },
          },
        ],
      })
      return
    }
    try {
      await printViaIframe(await printHtml(false))
    } catch {
      void openPrintView()
    }
    focusEditor()
  }, [printHtml, openPrintView, closeDialog, focusEditor])

  const doExport = useCallback(
    async (format: ExportFormat, epub: EpubFormValues) => {
      setBusy(true)
      const doc = snapshot()
      const base = sanitizeFileName(doc.title)
      try {
        if (format === 'docx') {
          const { exportDocx } = await import('@/lib/clack/export/docx')
          downloadBlob(await exportDocx(doc), `${base}.docx`)
          showToast(`Exported ${base}.docx`)
        } else if (format === 'epub') {
          const { exportEpub } = await import('@/lib/clack/export/epub')
          const blob = await exportEpub(doc, { title: epub.title, author: epub.author, language: epub.language, cover: epub.cover ? { data: epub.cover.data, mediaType: epub.cover.mediaType } : undefined })
          downloadBlob(blob, `${sanitizeFileName(epub.title)}.epub`)
          updateMeta({ epub: { title: epub.title, author: epub.author, language: epub.language } })
          showToast(`Exported ${sanitizeFileName(epub.title)}.epub`)
        } else {
          await document.fonts?.ready
          const { exportPdf } = await import('@/lib/clack/export/pdf')
          const res = await exportPdf({ view: viewRef.current!, doc, geom: geomRef.current, sheet: sheetRef.current!, zoom: uiRef.current.zoom })
          downloadBlob(res.blob, `${base}.pdf`)
          showToast(res.fallbacks.length ? `Exported ${base}.pdf. ${res.fallbacks.join(' ')}` : `Exported ${base}.pdf`)
        }
        setDialog(null)
        focusEditor()
      } catch (e) {
        setDialog({
          kind: 'message',
          title: 'Export failed',
          body: (
            <>
              <p>{String((e as Error)?.message || e)}</p>
              <p className="clack-hint">Your draft and its save location were not changed.</p>
            </>
          ),
        })
      } finally {
        setBusy(false)
      }
    },
    [snapshot, showToast, updateMeta, focusEditor],
  )

  /* ------------------------------------------------------ view toggles */

  const toggleSidebar = useCallback(() => setUi((u) => ({ ...u, sidebarOpen: !u.sidebarOpen })), [])
  const toggleTheme = useCallback(() => setUi((u) => ({ ...u, theme: u.theme === 'daylight' ? 'night' : 'daylight' })), [])
  const zoomBy = useCallback((dir: 1 | -1 | 0) => {
    setUi((u) => {
      if (dir === 0) return { ...u, zoom: 1 }
      const i = ZOOMS.indexOf(u.zoom)
      const next = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, (i < 0 ? 4 : i) + dir))]
      return { ...u, zoom: next }
    })
  }, [])

  // Keep the caret's on-screen anchor stable across zoom changes.
  const prevZoom = useRef(ui.zoom)
  useLayoutEffect(() => {
    const sc = scrollerRef.current
    if (sc && prevZoom.current !== ui.zoom) {
      const ratio = ui.zoom / prevZoom.current
      sc.scrollTop = (sc.scrollTop + sc.clientHeight / 2) * ratio - sc.clientHeight / 2
    }
    prevZoom.current = ui.zoom
  }, [ui.zoom])

  /* ------------------------------------------------------ global shortcuts */

  const openOpenDialog = useCallback(() => {
    flushSave()
    setDialog({ kind: 'open', recent: listRecent(30) })
  }, [flushSave])

  const shortcuts = useRef<Record<string, () => void>>({})
  shortcuts.current = {
    s: () => void save(),
    S: () => void saveAs(),
    p: () => void print(),
    o: openOpenDialog,
    '\\': toggleSidebar,
    '=': () => zoomBy(1),
    '+': () => zoomBy(1),
    '-': () => zoomBy(-1),
    '0': () => zoomBy(0),
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = isMac ? e.metaKey : e.ctrlKey
      if (!mod || e.altKey) return
      const key = e.key.length === 1 ? (e.shiftKey && e.key.toLowerCase() === 's' ? 'S' : e.key.toLowerCase() === 's' ? 's' : e.key.toLowerCase()) : e.key
      const fn = shortcuts.current[key]
      if (!fn) return
      if (document.querySelector('dialog[open]') && key !== 's') return
      e.preventDefault()
      fn()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /* ------------------------------------------------------ derived */

  const pageCount = layout.pageCount
  const caretPage = state ? Math.min(pageCount, pageOfPos(layout.breaks, state.selection.head)) : 1
  const words = useMemo(() => (state ? wordCount(state) : 0), [state])
  const outline = useMemo(() => (state ? outlineOf(state) : []), [state])
  const blockStyle = state ? currentBlockStyle(state) : 'paragraph'
  const align = state ? currentAlign(state) : 'left'
  const font = state ? currentFont(state) : { family: null, size: null }
  const vars = useMemo(() => manuscriptVars(meta.defaultFont), [meta.defaultFont])
  const totalHeight = pageCount * geom.pageHeight + (pageCount - 1) * geom.gap

  const menuItems: MenuItem[] = [
    { id: 'new', label: 'New Document', run: newDocument },
    { id: 'open', label: 'Open…', shortcut: `${MOD}O`, run: openOpenDialog },
    { id: 'rename', label: 'Rename…', run: rename },
    { id: 'dup', label: 'Duplicate…', run: duplicate },
    { id: 'save', label: 'Save', shortcut: `${MOD}S`, separatorBefore: true, run: () => void save() },
    { id: 'saveas', label: 'Save As…', shortcut: `${SHIFT}${MOD}S`, run: () => void saveAs() },
    { id: 'drive', label: 'Save to Google Drive…', run: () => void driveSaveNew() },
    ...(drive.isConnected() ? [{ id: 'drive-disc', label: 'Disconnect Google Drive', run: disconnectDrive }] : []),
    { id: 'setup', label: 'Page Setup…', separatorBefore: true, run: () => setDialog({ kind: 'pageSetup' }) },
    { id: 'print', label: 'Print…', shortcut: `${MOD}P`, run: () => void print() },
    { id: 'printview', label: 'Open Print View', run: () => void openPrintView() },
    { id: 'export', label: 'Export…', run: () => setDialog({ kind: 'export' }) },
  ]

  const btn = (label: string, onClick: () => void, opts: { pressed?: boolean; icon?: string; shortcut?: string; text?: string } = {}) => (
    <button
      type="button"
      className={'clack-tool' + (opts.pressed ? ' is-on' : '')}
      aria-label={label}
      title={opts.shortcut ? `${label} (${opts.shortcut})` : label}
      aria-pressed={opts.pressed}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {opts.icon ? <Icon name={opts.icon} /> : opts.text}
    </button>
  )

  const localText = local.state === 'saving' ? 'Saving' : local.state === 'failed' ? 'Save failed' : 'Saved locally'

  return (
    <div className="clack-app" data-theme={ui.theme}>
      <style>{MANUSCRIPT_STYLE}</style>
      <a href="#clack-manuscript" className="clack-skip" onClick={(e) => (e.preventDefault(), viewRef.current?.focus())}>
        Skip to manuscript
      </a>

      {/* ----------------------------------------------------------- top bar */}
      <header className="clack-topbar">
        <button
          type="button"
          className={'clack-chrome-btn clack-icon-btn' + (ui.sidebarOpen ? ' is-on' : '')}
          aria-label="Toggle sidebar"
          aria-pressed={ui.sidebarOpen}
          aria-keyshortcuts={isMac ? 'Meta+\\' : 'Control+\\'}
          title={`Toggle sidebar (${MOD}\\)`}
          onClick={toggleSidebar}
        >
          <Icon name="sidebar" />
        </button>
        <span className="clack-wordmark" role="img" aria-label="Clack" />
        <FileMenu items={menuItems} />
        <div className="clack-title-wrap">
          <label htmlFor="clack-title" className="sr-only">
            Document title
          </label>
          <input
            id="clack-title"
            className="clack-title"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={(e) => commitTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitTitle(e.currentTarget.value)
                viewRef.current?.focus()
              } else if (e.key === 'Escape') {
                setTitleDraft(metaRef.current.title)
                viewRef.current?.focus()
              }
            }}
            size={Math.max(8, Math.min(40, titleDraft.length + 1))}
          />
        </div>
        <div className="clack-status-group" aria-live="polite">
          <span className={`clack-save-status is-${local.state}`} title={local.error || (local.at ? `Last local save ${new Date(local.at).toLocaleTimeString()}` : undefined)}>
            <span className="clack-dot" aria-hidden="true" />
            {localText}
          </span>
          {(dest || meta.destination) && (
            <span className={`clack-dest-status is-${dest?.state ?? 'linked'}`}>
              <Icon name={meta.destination?.kind === 'drive' ? 'cloud' : 'file'} />
              <span>{dest?.text ?? destLabel(meta.destination)}</span>
              {dest?.actions?.map((a) => (
                <button key={a.label} type="button" className="clack-link" onClick={a.run}>
                  {a.label}
                </button>
              ))}
            </span>
          )}
        </div>
        <div className="clack-spacer" />
        <div className="clack-sound" role="group" aria-label="Typewriter sound">
          <div className="clack-segmented" role="radiogroup" aria-label="Machine">
            {(['portable', 'office', 'quiet'] as SoundProfile[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={sound.profile === p}
                className={'clack-seg' + (sound.profile === p ? ' is-on' : '')}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setSound({ ...sound, profile: p })}
              >
                {p === 'portable' ? 'Portable' : p === 'office' ? 'Office' : 'Quiet'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={'clack-chrome-btn clack-icon-btn' + (sound.muted ? ' is-on' : '')}
            aria-label={sound.muted ? 'Unmute typewriter sound' : 'Mute typewriter sound'}
            aria-pressed={sound.muted}
            title={sound.muted ? 'Unmute' : 'Mute'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setSound({ ...sound, muted: !sound.muted })}
          >
            <Icon name={sound.muted ? 'mute' : 'volume'} />
          </button>
          <input
            type="range"
            className="clack-volume"
            min={0}
            max={1}
            step={0.05}
            value={sound.volume}
            aria-label="Typewriter volume"
            aria-valuetext={`${Math.round(sound.volume * 100)}%`}
            onChange={(e) => setSound({ ...sound, volume: Number(e.target.value) })}
          />
        </div>
        <button
          type="button"
          className="clack-chrome-btn clack-icon-btn"
          aria-label={ui.theme === 'daylight' ? 'Switch to Night Desk theme' : 'Switch to Daylight Studio theme'}
          title={ui.theme === 'daylight' ? 'Night Desk' : 'Daylight Studio'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleTheme}
        >
          <Icon name={ui.theme === 'daylight' ? 'moon' : 'sun'} />
        </button>
      </header>

      {/* ----------------------------------------------------------- toolbar */}
      <div className="clack-toolbar" role="toolbar" aria-label="Formatting">
        <select
          className="clack-select clack-style-select"
          aria-label="Paragraph style"
          value={blockStyle ?? ''}
          onChange={(e) => run(setBlockStyle(e.target.value as BlockStyle))}
        >
          {blockStyle === null && <option value="">Mixed</option>}
          {BLOCK_STYLES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <select
          className="clack-select"
          aria-label="Font"
          value={font.family ?? meta.defaultFont.family}
          onChange={(e) => run(setFont({ family: e.target.value === meta.defaultFont.family ? null : e.target.value }))}
        >
          {FONT_CHOICES.map((f) => (
            <option key={f.family} value={f.family}>
              {f.family}
            </option>
          ))}
        </select>
        <select
          className="clack-select clack-size-select"
          aria-label="Font size"
          value={font.size ?? meta.defaultFont.size}
          onChange={(e) => run(setFont({ size: Number(e.target.value) === meta.defaultFont.size ? null : Number(e.target.value) }))}
        >
          {SIZE_CHOICES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <span className="clack-tool-sep" aria-hidden="true" />
        {btn('Bold', () => run(toggleBold), { pressed: !!state && markActive(state, 'bold'), icon: 'bold', shortcut: `${MOD}B` })}
        {btn('Italic', () => run(toggleItalic), { pressed: !!state && markActive(state, 'italic'), icon: 'italic', shortcut: `${MOD}I` })}
        {btn('Underline', () => run(toggleUnderline), { pressed: !!state && markActive(state, 'underline'), icon: 'underline', shortcut: `${MOD}U` })}
        <span className="clack-tool-sep" aria-hidden="true" />
        <div role="radiogroup" aria-label="Alignment" className="clack-tool-group">
          {(['left', 'center', 'right', 'justify'] as Align[]).map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={align === a}
              aria-label={`Align ${a}`}
              title={`Align ${a}`}
              className={'clack-tool' + (align === a ? ' is-on' : '')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(setAlign(a))}
            >
              <Icon name={`align-${a}`} />
            </button>
          ))}
        </div>
        <span className="clack-tool-sep" aria-hidden="true" />
        {btn('Insert page break', () => run(insertPageBreak), { icon: 'pagebreak', shortcut: `${MOD}↩` })}
        {btn('Insert scene break', () => run(insertSceneBreak), { icon: 'scenebreak', shortcut: `${SHIFT}${MOD}↩` })}
        <span className="clack-tool-sep" aria-hidden="true" />
        {btn('Undo', () => run(undo), { icon: 'undo', shortcut: `${MOD}Z` })}
        {btn('Redo', () => run(redo), { icon: 'redo', shortcut: `${SHIFT}${MOD}Z` })}
        <span className="clack-tool-sep" aria-hidden="true" />
        {btn(
          'Typewriter scrolling',
          () => {
            setUi((u) => ({ ...u, typewriterScroll: !u.typewriterScroll }))
            if (!ui.typewriterScroll) requestAnimationFrame(centerCaret)
            viewRef.current?.focus()
          },
          { pressed: ui.typewriterScroll, icon: 'center' },
        )}
      </div>

      {/* ----------------------------------------------------------- body */}
      <div className="clack-body">
        {ui.sidebarOpen && (
          <Sidebar
            tab={ui.sidebarTab}
            onTab={(t) => setUi((u) => ({ ...u, sidebarTab: t }))}
            pageCount={pageCount}
            visiblePage={visiblePage}
            geom={geom}
            thumbHtml={thumbHtml}
            vars={vars}
            outline={outline}
            onPage={goToPage}
            onHeading={goToHeading}
          />
        )}
        <main className="clack-scroller" ref={scrollerRef} onScroll={onScroll}>
          <div className="clack-zoom-sizer" style={{ width: geom.pageWidth * ui.zoom, height: totalHeight * ui.zoom }}>
            <div
              ref={sheetRef}
              className="clack-sheet"
              style={{ width: geom.pageWidth, height: totalHeight, transform: `scale(${ui.zoom})` }}
            >
              {Array.from({ length: pageCount }, (_, i) => (
                <div key={i} className="clack-page" style={{ top: i * (geom.pageHeight + geom.gap), width: geom.pageWidth, height: geom.pageHeight }} aria-hidden="true">
                  <span className="clack-page-num" style={{ bottom: Math.min(geom.marginBottom / 2, 40) }}>
                    {i + 1}
                  </span>
                </div>
              ))}
              <div
                ref={mountRef}
                className="clack-editor-host"
                style={{ ...vars, top: geom.marginTop, left: geom.marginLeft, width: geom.contentWidth } as React.CSSProperties}
              />
            </div>
          </div>
        </main>
      </div>

      {/* ----------------------------------------------------------- status bar */}
      <footer className="clack-statusbar">
        <span aria-live="polite">
          Page {caretPage} of {pageCount}
        </span>
        <span>
          {words.toLocaleString()} {words === 1 ? 'word' : 'words'}
        </span>
        {fontWarning && (
          <span className="clack-font-warning" role="status">
            {fontWarning}
          </span>
        )}
        <span className="clack-spacer" />
        <span className="clack-hint-inline">
          {meta.pageSetup.size === 'letter' ? 'US Letter' : 'A4'}
        </span>
        <div className="clack-zoom" role="group" aria-label="Zoom">
          <button type="button" className="clack-tool" aria-label="Zoom out" title={`Zoom out (${MOD}−)`} onClick={() => zoomBy(-1)} disabled={ui.zoom <= ZOOMS[0]}>
            −
          </button>
          <button type="button" className="clack-zoom-value" aria-label={`Zoom ${Math.round(ui.zoom * 100)}%, reset to 100%`} title="Reset zoom" onClick={() => zoomBy(0)}>
            {Math.round(ui.zoom * 100)}%
          </button>
          <button type="button" className="clack-tool" aria-label="Zoom in" title={`Zoom in (${MOD}+)`} onClick={() => zoomBy(1)} disabled={ui.zoom >= ZOOMS[ZOOMS.length - 1]}>
            +
          </button>
        </div>
      </footer>

      {toast && (
        <div className="clack-toast" role="status">
          {toast}
          <button type="button" className="clack-link" onClick={() => setToast(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {/* ----------------------------------------------------------- dialogs */}
      {dialog?.kind === 'prompt' && <PromptDialog {...dialog} onClose={closeDialog} />}
      {dialog?.kind === 'message' && <MessageDialog title={dialog.title} body={dialog.body} actions={dialog.actions} onClose={closeDialog} />}
      {dialog?.kind === 'pageSetup' && (
        <PageSetupDialog
          pageSetup={meta.pageSetup}
          defaultFont={meta.defaultFont}
          onClose={closeDialog}
          onApply={(setup: PageSetup, f: FontSetting) => {
            updateMeta({ pageSetup: setup, defaultFont: f })
            closeDialog()
          }}
        />
      )}
      {dialog?.kind === 'export' && <ExportDialog doc={meta} busy={busy} initialFormat={dialog.format} onExport={doExport} onClose={closeDialog} />}
      {dialog?.kind === 'open' && (
        <OpenDialog
          recent={dialog.recent}
          currentId={meta.id}
          driveAvailable={drive.driveConfigured()}
          onClose={closeDialog}
          onOpenFile={() => void openFromDisk()}
          onOpenDrive={() => void openFromDrive()}
          onOpenRecent={(id) => {
            if (id === metaRef.current.id) return closeDialog()
            flushSave()
            const d = loadDraft(id)
            if (!d) {
              setDialog({ kind: 'message', title: 'Can’t open document', body: 'This draft could not be read from local storage.' })
              return
            }
            setDialog(null)
            openDocument(d)
          }}
        />
      )}
    </div>
  )
}

function DriveSetupBody() {
  return (
    <>
      <p>To save to Google Drive, this Clack deployment needs a Google OAuth client ID, an API key and the Cloud project number.</p>
      <p className="clack-hint">
        Set <code>NEXT_PUBLIC_GOOGLE_CLIENT_ID</code>, <code>NEXT_PUBLIC_GOOGLE_API_KEY</code> and <code>NEXT_PUBLIC_GOOGLE_APP_ID</code>, then restart the app. See
        docs/clack/drive-setup.md. You can keep writing and saving locally in the meantime.
      </p>
    </>
  )
}
