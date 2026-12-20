// The lists of ideas pages load: the ideas you can see (optionally searched,
// in one team, or one person's, and open or closed), 25 at a time with "Show
// more".
import { type InfiniteData, infiniteQueryOptions, queryOptions } from '@tanstack/react-query'
import { api } from './api.ts'
import type { ListedIdea } from './ideas.ts'

type Page = { items: ListedIdea[]; next: string | null; incomplete?: boolean | undefined }

/** Open ideas, brainstorms (ideas with no version yet; open ones), or closed ones. */
export type IdeaState = 'open' | 'brainstorms' | 'closed'

/** What a list can be narrowed to: a search, a team, an author, who's asked to review, a status (by ID or handle). */
export type IdeaFilters = {
  /** Titles containing it: a word of at least 3 letters (searchable). */
  q?: string
  team?: string
  owner?: string
  reviewer?: string
  /** A group asked to review it. */
  reviewerGroup?: string
  status?: 'draft' | 'requesting-review'
  /** Brainstorms too (`with`), or only them; the server leaves them out otherwise. */
  brainstorms?: 'only' | 'with'
}

/** How many ideas a list has, open and closed, for its tabs. */
export const countQuery = (filter: IdeaFilters = {}) =>
  queryOptions({
    queryKey: ['ideas', 'count', filter],
    queryFn: () => api.countIdeas(filter),
  })

/**
 * How many a team's or a person's list has under each of its tabs: open ideas, open brainstorms, and
 * closed ones, closed brainstorms with them.
 */
export const tabCountQuery = (filter: IdeaFilters = {}) =>
  queryOptions({
    queryKey: ['ideas', 'count', 'tabs', filter],
    queryFn: async () => {
      const [ideas, brainstorms] = await Promise.all([
        api.countIdeas(filter),
        api.countIdeas({ ...filter, brainstorms: 'only' }),
      ])
      return { open: ideas.open, brainstorms: brainstorms.open, closed: ideas.closed + brainstorms.closed }
    },
  })

/** What a team's or a person's list asks for under a tab: closed brainstorms are listed with closed ideas. */
export const tabFilter = (state: IdeaState): IdeaFilters & { state: IdeaState } =>
  state === 'closed' ? { state, brainstorms: 'with' } : { state }

export const ideasQuery = (filter: IdeaFilters & { state?: IdeaState } = {}) =>
  infiniteQueryOptions<Page, Error, InfiniteData<Page>, readonly unknown[], string | null>({
    queryKey: ['ideas', filter],
    queryFn: ({ pageParam }) => {
      // the brainstorms tab: the open ones
      const { state, ...rest } = filter
      const where =
        state === 'brainstorms' ? { state: 'open' as const, brainstorms: 'only' as const } : state ? { state } : {}
      return api.listIdeas({ ...rest, ...where, ...(pageParam ? { cursor: pageParam } : {}) })
    },
    initialPageParam: null,
    getNextPageParam: (page) => page.next,
  })

/** A search needs a word of at least 3 letters; shorter, it isn't run. */
export const searchable = (q: string) =>
  q
    .trim()
    .split(/\s+/)
    .some((word) => [...word].length >= 3)
