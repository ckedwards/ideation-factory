// What the Files tree's actions say (file-actions.tsx): why a path typed in the name box won't do, and
// what moved when a folder was renamed.
import { imagePathProblem, isImagePath, pathProblem } from '@ideaf/core'
import { plural } from '../../../../../plural.ts'

/** "4 files moved"; with images, "1 page and 5 images moved". */
export function movedWords(pages: number, images: number): string {
  if (images === 0) {
    return `${plural(pages, 'file')} moved`
  }
  return pages === 0
    ? `${plural(images, 'image')} moved`
    : `${plural(pages, 'page')} and ${plural(images, 'image')} moved`
}

/** Why a file can't have a path, in words for the name box; null if it can. */
export function friendlyPathProblem(path: string): string | null {
  if (path.length > 512) {
    return 'A path can be 512 characters at most'
  }
  // an image keeps its ending in the name box, so only its folders and name can be wrong
  if (isImagePath(path)) {
    return imagePathProblem(path) === null ? null : 'Use / between folders, and no empty, “.” or “..” names'
  }
  const problem = pathProblem(path)
  if (problem === null) {
    return null
  }
  if (/\.md$/i.test(path)) {
    return 'Use / between folders, and no empty, “.” or “..” names'
  }
  return 'Only Markdown pages can be made here'
}
