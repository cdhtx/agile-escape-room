import { setBlockType, toggleMark } from 'prosemirror-commands'
import { TextSelection, type Command, type EditorState } from 'prosemirror-state'
import { schema, type Align } from './schema'

export type BlockStyle = 'paragraph' | 'h1' | 'h2' | 'h3'

export const BLOCK_STYLES: { id: BlockStyle; label: string }[] = [
  { id: 'paragraph', label: 'Body' },
  { id: 'h1', label: 'Chapter (Heading 1)' },
  { id: 'h2', label: 'Heading 2' },
  { id: 'h3', label: 'Heading 3' },
]

export function setBlockStyle(style: BlockStyle): Command {
  return (state, dispatch) => {
    const align = state.selection.$from.parent.attrs.align ?? 'left'
    if (style === 'paragraph') return setBlockType(schema.nodes.paragraph, { align })(state, dispatch)
    const level = Number(style.slice(1))
    return setBlockType(schema.nodes.heading, { level, align })(state, dispatch)
  }
}

export function currentBlockStyle(state: EditorState): BlockStyle | null {
  const { $from, $to } = state.selection
  const a = $from.parent
  const b = $to.parent
  const id = (n: typeof a): BlockStyle | null =>
    n.type === schema.nodes.heading ? (`h${n.attrs.level}` as BlockStyle) : n.type === schema.nodes.paragraph ? 'paragraph' : null
  return id(a) === id(b) ? id(a) : null
}

export function setAlign(align: Align): Command {
  return (state, dispatch) => {
    const { from, to } = state.selection
    let tr = state.tr
    let changed = false
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (node.isTextblock && 'align' in node.attrs) {
        if (node.attrs.align !== align) {
          tr = tr.setNodeMarkup(pos, undefined, { ...node.attrs, align })
          changed = true
        }
        return false
      }
      return true
    })
    if (!changed) return false
    dispatch?.(tr.scrollIntoView())
    return true
  }
}

export function currentAlign(state: EditorState): Align {
  return (state.selection.$from.parent.attrs.align as Align) ?? 'left'
}

export const toggleBold = toggleMark(schema.marks.bold)
export const toggleItalic = toggleMark(schema.marks.italic)
export const toggleUnderline = toggleMark(schema.marks.underline)

export function markActive(state: EditorState, name: 'bold' | 'italic' | 'underline'): boolean {
  const type = schema.marks[name]
  const { from, $from, to, empty } = state.selection
  if (empty) return !!type.isInSet(state.storedMarks || $from.marks())
  return state.doc.rangeHasMark(from, to, type)
}

/** Set (or clear with null) the font family / size on the selection. */
export function setFont(attrs: { family?: string | null; size?: number | null }): Command {
  return (state, dispatch) => {
    const type = schema.marks.font
    const { from, to, empty, $from } = state.selection
    const existing = type.isInSet(empty ? state.storedMarks || $from.marks() : state.doc.resolve(from).marks())
    const next = {
      family: attrs.family !== undefined ? attrs.family : (existing?.attrs.family ?? null),
      size: attrs.size !== undefined ? attrs.size : (existing?.attrs.size ?? null),
    }
    if (!dispatch) return true
    if (empty) {
      const marks = (state.storedMarks || $from.marks()).filter((m) => m.type !== type)
      dispatch(state.tr.setStoredMarks(next.family || next.size ? [...marks, type.create(next)] : marks))
      return true
    }
    let tr = state.tr
    // Apply per-run so a size change keeps each run's family (and vice versa).
    state.doc.nodesBetween(from, to, (node, pos) => {
      if (!node.isText) return
      const s = Math.max(from, pos)
      const e = Math.min(to, pos + node.nodeSize)
      const cur = type.isInSet(node.marks)
      const merged = {
        family: attrs.family !== undefined ? attrs.family : (cur?.attrs.family ?? null),
        size: attrs.size !== undefined ? attrs.size : (cur?.attrs.size ?? null),
      }
      tr = tr.removeMark(s, e, type)
      if (merged.family || merged.size) tr = tr.addMark(s, e, type.create(merged))
    })
    dispatch(tr)
    return true
  }
}

export function currentFont(state: EditorState): { family: string | null; size: number | null } {
  const type = schema.marks.font
  const { empty, $from, from } = state.selection
  const m = type.isInSet(empty ? state.storedMarks || $from.marks() : state.doc.resolve(Math.min(from + 1, state.doc.content.size)).marks())
  return { family: (m?.attrs.family as string) ?? null, size: (m?.attrs.size as number) ?? null }
}

function insertAtomBlock(typeName: 'page_break' | 'scene_break'): Command {
  return (state, dispatch) => {
    const type = schema.nodes[typeName]
    const { $from, $to } = state.selection
    if (!dispatch) return true
    let tr = state.tr.deleteSelection()
    const $pos = tr.doc.resolve(tr.mapping.map($to.pos))
    const parent = $pos.parent
    if (!parent.isTextblock) return false
    // Split the current block at the caret, then insert the atom between the halves.
    const atStart = $pos.parentOffset === 0
    const atEnd = $pos.parentOffset === parent.content.size
    let insertPos: number
    if (atStart && parent.content.size > 0) {
      insertPos = $pos.before()
    } else if (atEnd) {
      insertPos = $pos.after()
    } else {
      tr = tr.split($pos.pos)
      insertPos = tr.mapping.map($pos.pos) - 1
    }
    tr = tr.insert(insertPos, type.create())
    let after = insertPos + 1
    if (after >= tr.doc.content.size || !tr.doc.resolve(after).nodeAfter?.isTextblock) {
      tr = tr.insert(after, schema.nodes.paragraph.create())
    }
    after = Math.min(after + 1, tr.doc.content.size)
    tr = tr.setSelection(TextSelection.near(tr.doc.resolve(after)))
    void $from
    dispatch(tr.scrollIntoView())
    return true
  }
}

export const insertPageBreak = insertAtomBlock('page_break')
export const insertSceneBreak = insertAtomBlock('scene_break')

export interface OutlineEntry {
  level: number
  text: string
  pos: number
}

export function outlineOf(state: EditorState): OutlineEntry[] {
  const out: OutlineEntry[] = []
  state.doc.forEach((node, pos) => {
    if (node.type === schema.nodes.heading) out.push({ level: node.attrs.level as number, text: node.textContent, pos })
  })
  return out
}

export function wordCount(state: EditorState): number {
  const text = state.doc.textBetween(0, state.doc.content.size, '\n', ' ')
  const m = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu)
  return m ? m.length : 0
}
