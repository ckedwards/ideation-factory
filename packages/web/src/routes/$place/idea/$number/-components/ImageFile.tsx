// An image of the idea, opened from the Files tree (docs: Image uploads; decided Nov 28): the picture,
// its name, size and pixel size, and the pages that use it, each a link. Where a page's text would be.
// One the repository has that wasn't uploaded says so where the picture would be, and why, as sync
// said it (docs: Images in the Files tree, gap 1).
import { formatBytes, Link } from '@ideaf/ui'
import type { ListedImage } from './images.ts'
import './ImageFile.css'

export interface ImageFileProps {
  image: ListedImage
  /** The pages that show it, with where each goes. */
  usedBy: Array<{ path: string; href: string }>
  /** Uploaded into the draft, not in a version yet. */
  staged?: boolean
}

export function ImageFile({ image, usedBy, staged = false }: ImageFileProps) {
  const name = image.path.slice(image.path.lastIndexOf('/') + 1)
  const stored = 'address' in image ? image : null
  return (
    <figure className="image-file" aria-label={image.path}>
      <div className="image-file-line">
        <code>{image.path}</code>
        <span className="image-file-facts">
          {stored ? (
            <>
              {formatBytes(stored.bytes)}
              {stored.width && stored.height ? ` · ${stored.width} × ${stored.height} px` : ''}
              {staged ? ' · uploaded into the draft' : ''}
            </>
          ) : (
            'not uploaded'
          )}
        </span>
      </div>
      {stored ? (
        <img
          className="image-file-picture"
          src={stored.address}
          alt={name}
          {...(stored.width && stored.height ? { width: stored.width, height: stored.height } : {})}
        />
      ) : (
        <div className="image-file-absent" role="note">
          <strong>This image wasn’t uploaded</strong>
          <span>{'reason' in image ? image.reason : ''}</span>
        </div>
      )}
      <figcaption className="image-file-uses">
        {usedBy.length === 0 ? (
          <p>No page shows it.</p>
        ) : (
          <>
            <p>{usedBy.length === 1 ? 'Shown on:' : `Shown on ${usedBy.length} pages:`}</p>
            <ul>
              {usedBy.map((page) => (
                <li key={page.path}>
                  <Link href={page.href}>{page.path}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </figcaption>
    </figure>
  )
}
