// What the Files tree's actions say (file-words.ts).
import { describe, expect, test } from 'bun:test'
import { friendlyPathProblem, movedWords } from './file-words.ts'

describe('a folder renamed', () => {
  test('says what moved: files, or its pages and images', () => {
    expect(movedWords(4, 0)).toBe('4 files moved')
    expect(movedWords(1, 5)).toBe('1 page and 5 images moved')
    expect(movedWords(0, 1)).toBe('1 image moved')
  })
})

describe('a path typed in the name box', () => {
  test('a page’s is checked as a page’s, an image’s as an image’s', () => {
    expect(friendlyPathProblem('research/costs.md')).toBeNull()
    expect(friendlyPathProblem('research//costs.md')).toBe('Use / between folders, and no empty, “.” or “..” names')
    expect(friendlyPathProblem('docs/images/flow.png')).toBeNull()
    expect(friendlyPathProblem('docs/../flow.png')).toBe('Use / between folders, and no empty, “.” or “..” names')
    expect(friendlyPathProblem('notes.txt')).toBe('Only Markdown pages can be made here')
  })
})
