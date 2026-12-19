// Comments in an idea with no version (a brainstorm, docs: Brainstorm mode). There's no version to
// anchor them in, and a range of a page's plain text would move with every keystroke above it, so a
// comment on words keeps its paragraph's ID, the paragraph as it read then, and where the words were
// in it. Placing it in the draft as it stands finds the paragraph by its ID (wherever it has moved, on
// whatever page) and follows the words from the paragraph as it read to the paragraph as it reads now
// through a diff of the two, as an upload follows an idea's comments (upload.ts): text that didn't
// change keeps its comments wherever the edits around it were, so typing at both ends of a paragraph
// leaves a comment between them on its words. The outcomes are an idea's (on its words, on what's
// left of them, or outdated), and undoing an edit brings the comment back.
// A comment on a page, a section or a paragraph is found by its ID.
import { applyBatch } from './apply.ts'
import { type Anchor, type Comment, type CommentOutcome, type Idea, locate } from './idea.ts'
import { parseMarkdown } from './markdown.ts'
import { suggestionCommand } from './suggest.ts'
import { applyUpload } from './upload.ts'

/** Where a comment in an idea with no version is, as stored. */
export type DraftAnchor =
  | { kind: 'idea' }
  | { kind: 'file'; file: string }
  | { kind: 'section'; file: string; section: string }
  | { kind: 'block'; file: string; block: string }
  /**
   * Words in a block: [start, end) of its plain text, `quote` the words, and `was` the block's
   * Markdown when the comment was made, which the range is in.
   */
  | { kind: 'words'; file: string; block: string; was: string; start: number; end: number; quote: string }

/** What a client sends to make a comment in an idea with no version: words by their block, and quoted. */
export type DraftAnchorInput =
  | { kind: 'idea' }
  | { kind: 'file'; file: string }
  | { kind: 'section'; section: string }
  | { kind: 'block'; block: string }
  /** Where they start in the block's plain text, for words that are in it more than once. */
  | { kind: 'words'; block: string; quote: string; start?: number }

/** A comment in an idea with no version: placed in the draft each time it's built. */
export interface LooseComment {
  id: string
  loose: DraftAnchor
}

/** A comment the draft carries: on the latest version's text, or (in an idea with no version) loose. */
export type DraftComment = Comment | LooseComment

export function isLoose(comment: DraftComment): comment is LooseComment {
  return 'loose' in comment
}

/** What a comment on words says when they aren't where the client saw them. */
export const WORDS_CHANGED = 'That text has changed. Select it again.'

/** Checks a new comment in the draft as it stands (`idea`), returning what's stored, or why it can't be. */
export function checkDraftAnchor(
  idea: Idea,
  input: DraftAnchorInput,
): { ok: true; anchor: DraftAnchor } | { ok: false; message: string } {
  if (input.kind === 'idea') {
    return { ok: true, anchor: { kind: 'idea' } }
  }
  if (input.kind === 'file') {
    return idea.files.some((f) => f.id === input.file)
      ? { ok: true, anchor: { kind: 'file', file: input.file } }
      : { ok: false, message: `${input.file} isn't a page in the draft` }
  }
  if (input.kind === 'section') {
    const at = input.section.startsWith('s') ? locate(idea, input.section) : null
    return at
      ? { ok: true, anchor: { kind: 'section', file: at.file.id, section: input.section } }
      : { ok: false, message: `${input.section} isn't a section in the draft` }
  }
  if (input.kind === 'block') {
    const at = input.block.startsWith('b') ? locate(idea, input.block) : null
    return at
      ? { ok: true, anchor: { kind: 'block', file: at.file.id, block: input.block } }
      : { ok: false, message: `${input.block} isn't a block in the draft` }
  }
  const at = locate(idea, input.block)
  if (!at || !input.quote) {
    return { ok: false, message: WORDS_CHANGED }
  }
  const u = at.parsed.units[at.unit]!
  const text = at.parsed.plain.text.slice(u.plainStart, u.plainEnd)
  const found = occurrencesIn(text, input.quote)
  const start =
    input.start !== undefined && text.startsWith(input.quote, input.start)
      ? input.start
      : found.length === 1
        ? found[0]!
        : null
  if (start === null) {
    return { ok: false, message: WORDS_CHANGED }
  }
  return {
    ok: true,
    anchor: {
      kind: 'words',
      file: at.file.id,
      block: input.block,
      was: at.file.source.slice(u.start, u.end),
      start,
      end: start + input.quote.length,
      quote: input.quote,
    },
  }
}

/** Where each loose comment is in the draft as it stands (`idea`), and how it fared since it was made. */
export function placeDraftComments(idea: Idea, comments: LooseComment[]): CommentOutcome[] {
  return comments.map(({ id, loose }) => {
    const placed = place(idea, loose)
    return { id, state: placed?.state ?? 'outdated', anchor: placed?.anchor ?? null }
  })
}

function place(idea: Idea, loose: DraftAnchor): Pick<CommentOutcome, 'state' | 'anchor'> | null {
  switch (loose.kind) {
    case 'idea':
      return { state: 'exact', anchor: { kind: 'idea' } }
    case 'file':
      return idea.files.some((f) => f.id === loose.file) ? { state: 'exact', anchor: loose } : null
    case 'section': {
      const at = locate(idea, loose.section)
      return at ? { state: 'exact', anchor: { kind: 'section', file: at.file.id, section: loose.section } } : null
    }
    case 'block': {
      const at = locate(idea, loose.block)
      return at ? { state: 'exact', anchor: { kind: 'block', file: at.file.id, block: loose.block } } : null
    }
    case 'words':
      return placeWords(idea, loose)
  }
}

function placeWords(
  idea: Idea,
  loose: Extract<DraftAnchor, { kind: 'words' }>,
): Pick<CommentOutcome, 'state' | 'anchor'> | null {
  const at = locate(idea, loose.block)
  if (!at) {
    return null
  }
  const u = at.parsed.units[at.unit]!
  const now = at.file.source.slice(u.start, u.end)
  const text = at.parsed.plain.text
  const anchor = (start: number, end: number, quote: string): Anchor | null =>
    text.slice(u.plainStart + start, u.plainStart + end) === quote
      ? { kind: 'text', file: at.file.id, start: u.plainStart + start, end: u.plainStart + end, quote }
      : null
  if (now === loose.was) {
    const same = anchor(loose.start, loose.end, loose.quote)
    return same ? { state: 'exact', anchor: same } : null
  }
  // the block as it read then, on a page of its own, edited to read as it does now
  const then = { id: at.file.id, path: 'block.md', source: loose.was, unitIds: [loose.block] }
  const thenParsed = parseMarkdown(loose.was)
  if (thenParsed.units.length !== 1) {
    return null
  }
  const before: Idea = { files: [then], nextId: FAR }
  const offset = thenParsed.units[0]!.plainStart
  if (parseMarkdown(now).units.length !== 1) {
    return null
  }
  const comment: Comment = {
    id: 'c',
    anchor: {
      kind: 'text',
      file: at.file.id,
      start: offset + loose.start,
      end: offset + loose.end,
      quote: loose.quote,
    },
  }
  const applied = applyUpload(before, [comment], { files: [{ file: then.id, path: then.path, content: now }] })
  if (!applied.ok) {
    return null
  }
  const outcome = applied.comments[0]
  if (!outcome || outcome.state === 'outdated' || outcome.anchor?.kind !== 'text') {
    return null
  }
  const start = parseMarkdown(applied.idea.files[0]!.source).units[0]!.plainStart
  const moved = anchor(outcome.anchor.start - start, outcome.anchor.end - start, outcome.anchor.quote)
  return moved ? { state: outcome.state, anchor: moved } : null
}

/** IDs for a block on a page of its own, past any the idea has: none are ever kept. */
const FAR = 1_000_000_000

/**
 * Suggestions accepted in an idea with no version: each a change to its block in the draft as it
 * stands, made at once, since there's no version to wait for. Applied in order, so two in one block
 * both go in; one whose text has changed or gone is skipped, saying why. Each block's new source, and
 * its source before the first of them.
 */
export function acceptInDraft(
  idea: Idea,
  suggestions: Array<{ id: string; anchor: Anchor | null; old: string; new: string }>,
): {
  edits: Array<{ id: string; source: string; was: string }>
  accepted: string[]
  skipped: Array<{ id: string; message: string }>
} {
  let now = idea
  const edits = new Map<string, { source: string; was: string }>()
  const accepted: string[] = []
  const skipped: Array<{ id: string; message: string }> = []
  for (const s of suggestions) {
    const made = suggestionCommand(now, s.anchor, s, [])
    if (!made.ok) {
      skipped.push({ id: s.id, message: made.message })
      continue
    }
    // the block's new source: its text with the replacement in (which may make it more than one
    // block: the edit says so, and the draft splits it as an edit would)
    const replace = made.command.command === 'replace' ? made.command : null
    const was = replace ? unitText(now, replace.in) : null
    const at = was !== null ? was.indexOf(replace!.old) : -1
    const applied = applyBatch(now, [], { base: 1, steps: [made.command] })
    if (!replace || was === null || at < 0 || was.indexOf(replace.old, at + 1) >= 0 || !applied.ok) {
      skipped.push({ id: s.id, message: 'the text it changes has changed since' })
      continue
    }
    const earlier = edits.get(replace.in)
    if (earlier && parseMarkdown(earlier.source).units.length !== 1) {
      // an earlier one split its block: this one is accepted on its own, after it
      skipped.push({ id: s.id, message: 'another suggestion accepted with it splits its paragraph: accept it after' })
      continue
    }
    const source = was.slice(0, at) + replace.new + was.slice(at + replace.old.length)
    edits.set(replace.in, { source, was: edits.get(replace.in)?.was ?? was })
    accepted.push(s.id)
    now = applied.idea
  }
  return { edits: [...edits].map(([id, e]) => ({ id, ...e })), accepted, skipped }
}

function unitText(idea: Idea, id: string): string | null {
  const at = locate(idea, id)
  if (!at) {
    return null
  }
  const u = at.parsed.units[at.unit]!
  return at.file.source.slice(u.start, u.end)
}

function occurrencesIn(text: string, needle: string): number[] {
  const out: number[] = []
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + 1)) {
    out.push(i)
  }
  return out
}
