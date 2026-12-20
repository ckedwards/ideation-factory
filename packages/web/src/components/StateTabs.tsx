// Open and Closed over a list of ideas, each with how many there are (the list's own filters applied),
// and on a team's or a person's page Brainstorms between them: ideas with no version yet.
import type { ReactNode } from 'react'
import { Tabs } from '@ideaf/ui'
import type { IdeaState } from '../lists.ts'

export interface StateTabsProps {
  value: IdeaState
  onChange: (state: IdeaState) => void
  /** How many each has; left out until they're known. */
  counts?: { open: number; brainstorms?: number; closed: number } | undefined
  /** A Brainstorms tab between Open and Closed. */
  brainstorms?: boolean
  children: ReactNode
}

export function StateTabs({ value, onChange, counts, brainstorms = false, children }: StateTabsProps) {
  return (
    <Tabs
      label={brainstorms ? 'Open, brainstorms or closed' : 'Open or closed'}
      tabs={[
        { id: 'open', label: 'Open', ...(counts ? { count: counts.open } : {}) },
        ...(brainstorms
          ? [
              {
                id: 'brainstorms' as const,
                label: 'Brainstorms',
                ...(counts?.brainstorms !== undefined ? { count: counts.brainstorms } : {}),
              },
            ]
          : []),
        { id: 'closed', label: 'Closed', ...(counts ? { count: counts.closed } : {}) },
      ]}
      value={value}
      onChange={onChange}
    >
      {children}
    </Tabs>
  )
}
