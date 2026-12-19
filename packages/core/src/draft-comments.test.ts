import { describe, expect, test } from 'bun:test'
import { type DraftChange, type DraftEntry, buildDraft } from './draft.ts'
import {
  acceptInDraft,
  checkDraftAnchor,
  type DraftAnchorInput,
  type LooseComment,
  placeDraftComments,
  WORDS_CHANGED,
} from './draft-comments.ts'
import { createIdea, type Idea } from './idea.ts'

// f1 plan.md: s2 "Plan", b3 "The quick brown fox.", b4 "It jumps."; f5 notes.md: b6 "Notes."; next ID 7
const idea = createIdea([
  { path: 'plan.md', source: '# Plan\n\nThe quick brown fox.\n\nIt jumps.\n' },
  { path: 'notes.md', source: 'Notes.\n' },
])

function comment(input: DraftAnchorInput, on: Idea = idea, id = 'c1'): LooseComment {
  const checked = checkDraftAnchor(on, input)
  if (!checked.ok) {
    throw new Error(checked.message)
  }
  return { id, loose: checked.anchor }
}

/** The draft with these changes made, and where the comments are in it. */
function after(comments: LooseComment[], ...changes: DraftChange[]) {
  const entries: DraftEntry[] = changes.map((change, i) => ({ key: `k${i}`, change }))
  const built = buildDraft(idea, comments, entries)
  expect(built.problems).toEqual({})
  return built
}

const fox = () => comment({ kind: 'words', block: 'b3', quote: 'brown' })
const edit = (source: string, was = 'The quick brown fox.'): DraftChange => ({ kind: 'edit', id: 'b3', source, was })

describe('a comment on words in a brainstorm', () => {
  test('is kept with its paragraph as it read, and where the words were in it', () => {
    expect(fox().loose).toEqual({
      kind: 'words',
      file: 'f1',
      block: 'b3',
      was: 'The quick brown fox.',
      start: 10,
      end: 15,
      quote: 'brown',
    })
  })

  test('is placed on its words in the page’s text, as a comment on a version is', () => {
    const built = after([fox()])
    expect(built.comments).toEqual([
      { id: 'c1', state: 'exact', anchor: { kind: 'text', file: 'f1', start: 15, end: 20, quote: 'brown' } },
    ])
  })

  test('stays on its words when people type before or after them in the paragraph', () => {
    const built = after([fox()], edit('So the quick brown fox ran.'))
    expect(built.comments[0]).toMatchObject({ state: 'exact', anchor: { start: 18, end: 23, quote: 'brown' } })
  })

  test('stays on its words when people type in the paragraph above', () => {
    const built = after([fox()], { kind: 'insert', at: { before: 'b3' }, markdown: 'A new first paragraph.' })
    const placed = built.comments[0]!
    expect(placed.state).toBe('exact')
    expect(placed.anchor).toMatchObject({ file: 'f1', quote: 'brown', start: 15 + 'A new first paragraph.'.length + 1 })
  })

  test('stays on what’s left of its words when some of them are edited', () => {
    const wide = comment({ kind: 'words', block: 'b3', quote: 'quick brown' })
    const built = after([wide], edit('The quick red fox.'))
    expect(built.comments[0]).toMatchObject({ state: 'changed', anchor: { kind: 'text', file: 'f1' } })
    expect(built.comments[0]!.anchor).toMatchObject({ quote: expect.stringContaining('quick') })
  })

  test('goes with its paragraph to another page', () => {
    const built = after([fox()], { kind: 'move', id: 'b3', to: { end: 'f5' }, was: 'The quick brown fox.' })
    expect(built.comments[0]).toMatchObject({ state: 'exact', anchor: { file: 'f5', quote: 'brown' } })
  })

  test('is outdated when all its words are rewritten, its paragraph is deleted, or its page is', () => {
    expect(after([fox()], edit('A slow red dog.')).comments[0]).toEqual({ id: 'c1', state: 'outdated', anchor: null })
    expect(after([fox()], { kind: 'delete', id: 'b3', was: 'The quick brown fox.' }).comments[0]!.state).toBe(
      'outdated',
    )
    const onNotes = comment({ kind: 'words', block: 'b6', quote: 'Notes' })
    expect(after([onNotes], { kind: 'delete-file', file: 'f5' }).comments[0]!.state).toBe('outdated')
  })

  test('comes back when the change that outdated it is undone', () => {
    expect(after([fox()], edit('A slow red dog.')).comments[0]!.state).toBe('outdated')
    // undone: the draft built without it
    expect(after([fox()]).comments[0]).toMatchObject({ state: 'exact', anchor: { quote: 'brown' } })
  })

  test('is followed from the paragraph as it read when it was made, however many edits since', () => {
    // made on the paragraph as one edit left it
    const typed = buildDraft(idea, [], [{ key: 'k0', change: edit('The quick brown fox, again.') }]).idea
    const late = comment({ kind: 'words', block: 'b3', quote: 'again' }, typed)
    expect(late.loose).toMatchObject({ was: 'The quick brown fox, again.' })
    const built = after([late], edit('Now the quick brown fox, again and again.'))
    expect(built.comments[0]).toMatchObject({ state: 'exact', anchor: { quote: 'again' } })
  })
})

describe('checking a new comment in a brainstorm', () => {
  test('words that are in the paragraph more than once need where they start', () => {
    const twice = createIdea([{ path: 'a.md', source: 'A cat and a cat.\n' }])
    expect(checkDraftAnchor(twice, { kind: 'words', block: 'b2', quote: 'cat' })).toEqual({
      ok: false,
      message: WORDS_CHANGED,
    })
    expect(checkDraftAnchor(twice, { kind: 'words', block: 'b2', quote: 'cat', start: 12 })).toMatchObject({
      ok: true,
      anchor: { start: 12, end: 15 },
    })
  })

  test('words that aren’t in the paragraph any more are refused', () => {
    expect(checkDraftAnchor(idea, { kind: 'words', block: 'b3', quote: 'purple' })).toEqual({
      ok: false,
      message: WORDS_CHANGED,
    })
    expect(checkDraftAnchor(idea, { kind: 'words', block: 'b99', quote: 'fox' })).toEqual({
      ok: false,
      message: WORDS_CHANGED,
    })
  })

  test('a page, a section or a paragraph is found by its ID, wherever it is', () => {
    const page = comment({ kind: 'file', file: 'f5' }, idea, 'p')
    const section = comment({ kind: 'section', section: 's2' }, idea, 's')
    const block = comment({ kind: 'block', block: 'b4' }, idea, 'b')
    const whole = comment({ kind: 'idea' }, idea, 'i')
    const built = after([page, section, block, whole], {
      kind: 'move',
      id: 'b4',
      to: { end: 'f5' },
      was: 'It jumps.',
    })
    expect(built.comments).toEqual([
      { id: 'p', state: 'exact', anchor: { kind: 'file', file: 'f5' } },
      { id: 's', state: 'exact', anchor: { kind: 'section', file: 'f1', section: 's2' } },
      { id: 'b', state: 'exact', anchor: { kind: 'block', file: 'f5', block: 'b4' } },
      { id: 'i', state: 'exact', anchor: { kind: 'idea' } },
    ])
    expect(checkDraftAnchor(idea, { kind: 'section', section: 'b3' }).ok).toBe(false)
    expect(checkDraftAnchor(idea, { kind: 'file', file: 'f9' }).ok).toBe(false)
  })

  test('loose and versioned comments are placed together', () => {
    expect(placeDraftComments(idea, [fox()])).toEqual(after([fox()]).comments)
  })
})

describe('accepting a suggestion in a brainstorm', () => {
  const anchorOf = (quote: string) => placeDraftComments(idea, [comment({ kind: 'words', block: 'b3', quote })])[0]!
  test('is an edit to its block, made at once', () => {
    const r = acceptInDraft(idea, [{ id: 'c1', anchor: anchorOf('brown').anchor, old: 'brown', new: 'red' }])
    expect(r).toEqual({
      edits: [{ id: 'b3', source: 'The quick red fox.', was: 'The quick brown fox.' }],
      accepted: ['c1'],
      skipped: [],
    })
  })

  test('two in one block both go in, as one edit', () => {
    const r = acceptInDraft(idea, [
      { id: 'c1', anchor: anchorOf('brown').anchor, old: 'brown', new: 'red' },
      { id: 'c2', anchor: anchorOf('quick').anchor, old: 'quick', new: 'slow' },
    ])
    expect(r.edits).toEqual([{ id: 'b3', source: 'The slow red fox.', was: 'The quick brown fox.' }])
    expect(r.accepted).toEqual(['c1', 'c2'])
  })

  test('one whose text has gone is skipped, saying why', () => {
    const r = acceptInDraft(idea, [{ id: 'c1', anchor: null, old: 'brown', new: 'red' }])
    expect(r.accepted).toEqual([])
    expect(r.skipped).toEqual([{ id: 'c1', message: expect.any(String) }])
  })
})
