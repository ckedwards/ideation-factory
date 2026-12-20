import { describe, expect, test } from 'bun:test'
import { pagePathFor, pathProblem } from './idea.ts'

describe('a page named from a title', () => {
  test('is the title in lowercase, with hyphens between its words', () => {
    expect(pagePathFor('Offline maps')).toBe('offline-maps.md')
    expect(pagePathFor('  Sync: what  happens offline? ')).toBe('sync-what-happens-offline.md')
  })

  test('keeps letters and digits in any script, without their accents', () => {
    expect(pagePathFor('Café menus 2027')).toBe('cafe-menus-2027.md')
    expect(pagePathFor('東京 plan')).toBe('東京-plan.md')
  })

  test('is page.md when the title has no letters or digits', () => {
    expect(pagePathFor('???')).toBe('page.md')
  })

  test('is cut short for a long title, and is always a path an idea can have', () => {
    const path = pagePathFor(`${'word '.repeat(40)}end`)
    expect(path.length).toBeLessThanOrEqual(83)
    expect(path.endsWith('-.md')).toBe(false)
    expect(pathProblem(path)).toBeNull()
  })
})
