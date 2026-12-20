// Where a selection and a table or diagram are in a page's editor, for the menu by a selection and the
// button beside a block (SelectionMenu): by block ID and the words, as the text has no source offsets
// while it's typed in. A brainstorm's comments are started this way, as people type.
import type { RefObject } from 'react'
import type { SelectionLocator } from '../comments/SelectionMenu.tsx'
import type { MarkdownEditorHandle } from './MarkdownEditor.tsx'

export function editorLocator(editor: RefObject<MarkdownEditorHandle | null>): SelectionLocator {
  return {
    selection: (_root, range) => {
      const words = editor.current?.wordsAt(range)
      return words
        ? {
            quote: words.quote,
            start: 0,
            end: 0,
            section: null,
            block: { id: words.block, from: words.from, to: words.to },
          }
        : null
    },
    block: (element) => {
      const whole = editor.current?.wholeBlockAt(element)
      if (!whole) {
        return null
      }
      const quote = (whole.element.textContent ?? '').replace(/\s+/g, ' ').trim()
      return {
        element: whole.element,
        selection: { quote, start: 0, end: 0, section: null },
        block: { start: 0, end: 0, label: whole.kind, id: whole.block },
      }
    },
  }
}
