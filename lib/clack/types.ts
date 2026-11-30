// Shared Clack types. This file is the contract between the editor, storage,
// file format, exporters and Drive. Keep it dependency-free.

export type PageSize = 'letter' | 'a4'

/** Margins in inches. */
export interface Margins {
  top: number
  right: number
  bottom: number
  left: number
}

export interface PageSetup {
  size: PageSize
  margins: Margins
}

export interface FontSetting {
  /** CSS family name, e.g. "Courier Prime". */
  family: string
  /** Size in points. */
  size: number
}

export interface EpubMeta {
  title?: string
  author?: string
  /** BCP 47 language tag, e.g. "en". */
  language?: string
}

/** Where explicit saves go. Autosave always goes to the local draft store. */
export type Destination =
  | {
      kind: 'file'
      name: string
      /** Key into the IndexedDB store of FileSystemFileHandle objects, when the host supports them. */
      handleKey?: string
    }
  | {
      kind: 'drive'
      fileId: string
      name: string
      folderId?: string
      folderName?: string
      /** Drive headRevisionId / version at our last successful read or write, used for conflict detection. */
      version?: string
      modifiedTime?: string
    }

/** ProseMirror JSON (node.toJSON()). */
export interface PMMark {
  type: 'bold' | 'italic' | 'underline' | 'font' | string
  attrs?: Record<string, unknown>
}

export interface PMNode {
  type: 'doc' | 'paragraph' | 'heading' | 'scene_break' | 'page_break' | 'text' | 'hard_break' | string
  attrs?: Record<string, unknown>
  content?: PMNode[]
  marks?: PMMark[]
  text?: string
}

export interface SelectionPos {
  anchor: number
  head: number
}

export interface ClackDocument {
  id: string
  title: string
  /** ProseMirror doc JSON. */
  content: PMNode
  pageSetup: PageSetup
  defaultFont: FontSetting
  /** Last caret / selection, restored on reopen (clamped to a valid position). */
  selection?: SelectionPos
  epub?: EpubMeta
  destination?: Destination
  createdAt: string
  updatedAt: string
}

export const PAGE_SIZES_IN: Record<PageSize, { width: number; height: number; label: string }> = {
  letter: { width: 8.5, height: 11, label: 'US Letter' },
  a4: { width: 8.27, height: 11.69, label: 'A4' },
}

export const DEFAULT_PAGE_SETUP: PageSetup = {
  size: 'letter',
  margins: { top: 1, right: 1, bottom: 1, left: 1 },
}

export const DEFAULT_FONT: FontSetting = { family: 'Courier Prime', size: 12 }

/** CSS px per inch. All on-screen layout uses CSS px at zoom 1. */
export const PX_PER_IN = 96
