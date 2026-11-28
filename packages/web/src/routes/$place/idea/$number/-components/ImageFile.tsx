// An image of the idea, opened from the Files tree (docs: Image uploads; decided Nov 28): the picture,
// its name, size and pixel size, and the pages that use it, each a link. Where a page's text would be.
import { formatBytes, Link } from '@ideaf/ui'
import type { StoredImage } from './images.ts'
import './ImageFile.css'

export interface ImageFileProps {
  image: StoredImage
  /** The pages that show it, with where each goes. */
  usedBy: Array<{ path: string; href: string }>
  /** Uploaded into the draft, not in a version yet. */
  staged?: boolean
}

export function ImageFile({ image, usedBy, staged = false }: ImageFileProps) {
  const name = image.path.slice(image.path.lastIndexOf('/') + 1)
  return (
    <figure className="image-file" aria-label={image.path}>
      <div className="image-file-line">
        <code>{image.path}</code>
        <span className="image-file-facts">
          {formatBytes(image.bytes)}
          {image.width && image.height ? ` · ${image.width} × ${image.height} px` : ''}
          {staged ? ' · uploaded into the draft' : ''}
        </span>
      </div>
      <img
        className="image-file-picture"
        src={image.address}
        alt={name}
        {...(image.width && image.height ? { width: image.width, height: image.height } : {})}
      />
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
