import './StatusPill.css'

// Open: draft → requesting review ⇄ changes in progress, as people move it.
// Closed, with a reason: accepted (once the team's requirements are met) or
// rejected. A brainstorm (an idea with no version yet) is a draft underneath,
// and says Brainstorm until it's closed.
export type IdeaStatus = 'draft' | 'requesting review' | 'changes in progress' | 'closed'
export type ClosedReason = 'accepted' | 'rejected'

export interface StatusPillProps {
  status: IdeaStatus
  reason?: ClosedReason
  // its team is archived: read only, whatever its status says
  archived?: boolean
  // it has no version yet
  brainstorm?: boolean
}

function key({ status, reason, archived, brainstorm }: StatusPillProps): string {
  if (archived) {
    return 'archived'
  }
  if (status === 'closed') {
    return `closed-${reason ?? 'accepted'}`
  }
  return brainstorm ? 'brainstorm' : status.replace(/ /g, '-')
}

function label({ status, reason, archived, brainstorm }: StatusPillProps): string {
  if (archived) {
    return 'Archived'
  }
  if (status === 'closed') {
    return reason ? `Closed · ${reason}` : 'Closed'
  }
  return brainstorm ? 'Brainstorm' : status[0]?.toUpperCase() + status.slice(1)
}

// An idea's status as a pill: a colored dot and the status in words.
export function StatusPill(props: StatusPillProps) {
  return (
    <span
      className={`status-pill status-${key(props)}`}
      title={
        props.archived
          ? `Its team is archived. It was ${props.status} and is now read only.`
          : props.brainstorm && props.status !== 'closed'
            ? 'No version yet: people write it together, and turn it into an idea when it’s ready'
            : undefined
      }
    >
      <span className="status-dot" aria-hidden />
      {label(props)}
    </span>
  )
}
