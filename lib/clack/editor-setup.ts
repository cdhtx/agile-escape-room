import { EditorState, Plugin, TextSelection, Selection } from 'prosemirror-state'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, chainCommands, exitCode } from 'prosemirror-commands'
import { schema } from './schema'
import type { PMNode, SelectionPos } from './types'
import {
  insertPageBreak,
  insertSceneBreak,
  setAlign,
  setBlockStyle,
  toggleBold,
  toggleItalic,
  toggleUnderline,
} from './commands'

const insertHardBreak = chainCommands(exitCode, (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView())
  return true
})

export function editorKeymap() {
  return keymap({
    'Mod-z': undo,
    'Shift-Mod-z': redo,
    'Mod-y': redo,
    'Mod-b': toggleBold,
    'Mod-i': toggleItalic,
    'Mod-u': toggleUnderline,
    'Shift-Enter': insertHardBreak,
    'Mod-Enter': insertPageBreak,
    'Shift-Mod-Enter': insertSceneBreak,
    'Mod-Alt-0': setBlockStyle('paragraph'),
    'Mod-Alt-1': setBlockStyle('h1'),
    'Mod-Alt-2': setBlockStyle('h2'),
    'Mod-Alt-3': setBlockStyle('h3'),
    'Shift-Mod-l': setAlign('left'),
    'Shift-Mod-e': setAlign('center'),
    'Shift-Mod-r': setAlign('right'),
    'Shift-Mod-j': setAlign('justify'),
  })
}

/** Clamp a stored selection to the nearest valid position in `doc`. */
export function restoreSelection(doc: EditorState['doc'], sel?: SelectionPos): Selection {
  if (!sel) return Selection.atStart(doc)
  const max = doc.content.size
  const clamp = (n: number) => Math.max(0, Math.min(max, Math.floor(Number(n) || 0)))
  try {
    const $a = doc.resolve(clamp(sel.anchor))
    const $h = doc.resolve(clamp(sel.head))
    const near = TextSelection.between($a, $h)
    return near
  } catch {
    return Selection.atStart(doc)
  }
}

export function createEditorState(content: PMNode, selection: SelectionPos | undefined, plugins: Plugin[]) {
  let doc
  try {
    doc = schema.nodeFromJSON(content)
    doc.check()
  } catch {
    doc = schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph' }] })
  }
  const state = EditorState.create({
    doc,
    plugins: [history(), editorKeymap(), keymap(baseKeymap), ...plugins],
  })
  return state.apply(state.tr.setSelection(restoreSelection(doc, selection)).setMeta('addToHistory', false))
}
