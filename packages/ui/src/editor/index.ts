// The Markdown editor: its own entry (`@ideaf/ui/editor`), so a page that doesn't write anything
// doesn't load it.
export {
  MarkdownEditor,
  type MarkdownEditorHandle,
  type MarkdownEditorProps,
  preloadMarkdownEditor,
} from './MarkdownEditor.tsx'
export type { Action, Flavor, PageMark, WholeBlockAt, WordsAt } from './milkdown.ts'
export { shrinkToFit, UploadRefused } from './uploads.ts'
export { editorLocator } from './locator.ts'
