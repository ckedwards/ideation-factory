// The web app: the router (routes are the files in routes/), the server's
// data through TanStack Query, and ui's links navigating with the router.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ApiError } from '@ideaf/api'
import { applyTheme, LinkProvider, loadFonts } from '@ideaf/ui'
import '@ideaf/ui/theme.css'
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createRouter, RouterProvider } from '@tanstack/react-router'
import { RouterLink } from './link.tsx'
import { routeTree } from './routeTree.gen.ts'
import { markSignedOut, SignedOut, tokenRefused } from './session.ts'
import { savedTheme } from './theme.ts'

const queryClient = new QueryClient({
  // the session may have ended (signed out elsewhere, the site's data reset): the page says so where it
  // is (SignedOutBar), keeping what's on it; a refused token is checked first, as it may only be stale
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof SignedOut) {
        markSignedOut()
      } else if (error instanceof ApiError && error.code === 'unauthorized') {
        tokenRefused()
      }
    },
  }),
  // the client already retries what's worth retrying (a dropped connection, a 503)
  defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
})

// signed in again (in another tab, say): what's shown is read again, as it may have changed meanwhile
window.addEventListener('ideaf:signed-in', () => void queryClient.invalidateQueries())

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: 'intent',
  // a link's data starts loading on hover; Query decides whether it's still fresh
  defaultPreloadStaleTime: 0,
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

applyTheme(savedTheme())
// fetched now, not when a page first shows text in them (a reflow then)
loadFonts()

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LinkProvider value={RouterLink}>
        <RouterProvider router={router} />
      </LinkProvider>
    </QueryClientProvider>
  </StrictMode>,
)
