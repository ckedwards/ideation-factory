// A medium-sized company for scripts/test-ui.sh seed medium: the small organization in
// test-ui-data.ts, and around it about 150 people in ten teams, fifteen groups (some dense, like
// all of engineering; some sparse, like Legal's two) and about 120 ideas, most with a comment or
// two. It's generated the same way every time, from a fixed seed, so a page looks the same after a
// wipe; nothing in it is hand-picked, which the small organization is for.
import type { GroupSeed, IdeaSeed, PersonSeed, TeamSeed } from './test-ui-data.ts'

type Data = {
  people: PersonSeed[]
  groups: GroupSeed[]
  teams: TeamSeed[]
  joinRequests: Array<{ by: string; team?: string; group?: string }>
  ideas: IdeaSeed[]
}

/** A fixed sequence of numbers in [0, 1): the same company every time. */
function random(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIRST = [
  'Ada',
  'Amir',
  'Ana',
  'Arjun',
  'Bea',
  'Carlos',
  'Chen',
  'Dana',
  'Elif',
  'Emeka',
  'Erik',
  'Fatima',
  'Grace',
  'Hana',
  'Hugo',
  'Ines',
  'Ivan',
  'Jae',
  'Jonas',
  'Kofi',
  'Lara',
  'Leo',
  'Lucia',
  'Malik',
  'Mei',
  'Mira',
  'Nadia',
  'Nico',
  'Olu',
  'Omar',
  'Paula',
  'Quinn',
  'Rosa',
  'Ravi',
  'Sara',
  'Sven',
  'Tara',
  'Uma',
  'Victor',
  'Wen',
  'Yara',
  'Yusuf',
]
const LAST = [
  'Adeyemi',
  'Andersson',
  'Bauer',
  'Costa',
  'Dubois',
  'Eriksen',
  'Ferreira',
  'Garcia',
  'Haas',
  'Ito',
  'Jensen',
  'Khan',
  'Kim',
  'Larsen',
  'Lopez',
  'Moreau',
  'Mensah',
  'Novak',
  'Okeke',
  'Park',
  'Quist',
  'Rossi',
  'Sato',
  'Schmidt',
  'Singh',
  'Tanaka',
  'Usman',
  'Varga',
  'Weber',
  'Yilmaz',
  'Zhang',
]

/** The teams added, with how many people each has: from a crowd to a handful. */
const TEAMS: Array<{ handle: string; name: string; description: string; size: number; topics: string[] }> = [
  {
    handle: 'infra',
    name: 'Infrastructure',
    description: 'Clusters, networks, deploys and the bill for them.',
    size: 30,
    topics: [
      'the deploy pipeline',
      'cluster autoscaling',
      'database backups',
      'TLS certificates',
      'the load balancers',
      'log retention',
      'staging environments',
      'secrets rotation',
    ],
  },
  {
    handle: 'web',
    name: 'Web',
    description: 'The web app, from the sign-in page in.',
    size: 25,
    topics: [
      'the settings pages',
      'keyboard shortcuts',
      'the editor toolbar',
      'page load times',
      'dark mode',
      'the onboarding tour',
      'form validation',
      'the empty states',
    ],
  },
  {
    handle: 'data',
    name: 'Data',
    description: 'The warehouse, the pipelines into it, and the dashboards on it.',
    size: 18,
    topics: [
      'the nightly export',
      'event tracking',
      'the revenue dashboard',
      'data retention',
      'the warehouse schema',
      'late events',
    ],
  },
  {
    handle: 'payments',
    name: 'Payments',
    description: 'Billing, invoices, refunds and the payment providers.',
    size: 14,
    topics: ['failed card payments', 'invoice emails', 'refunds', 'tax rates', 'annual plans', 'payment retries'],
  },
  {
    handle: 'discovery',
    name: 'Discovery',
    description: 'Finding things: the index, ranking and the search box.',
    size: 10,
    topics: ['typo tolerance', 'search ranking', 'the index rebuild', 'search filters'],
  },
  {
    handle: 'growth',
    name: 'Growth',
    description: 'Sign-ups, trials and what makes people stay.',
    size: 8,
    topics: ['the trial length', 'referral credits', 'the pricing page', 'welcome emails'],
  },
  {
    handle: 'support',
    name: 'Support',
    description: 'Helping customers, and telling the rest of us what hurts.',
    size: 5,
    topics: ['the help centre', 'ticket tags', 'canned replies'],
  },
]

/** The groups added: dense ones (the size of a department) and sparse ones (two or three people). */
const GROUPS: Array<{ handle: string; name: string; description: string; size: number }> = [
  { handle: 'engineering', name: 'All engineering', description: 'Everyone who writes code here.', size: 70 },
  { handle: 'on-call', name: 'On call', description: 'Everyone on an on-call rotation.', size: 40 },
  { handle: 'api-review', name: 'API review', description: 'Reviews changes to the public API.', size: 24 },
  { handle: 'managers', name: 'Managers', description: 'Engineering and product managers.', size: 20 },
  { handle: 'architecture', name: 'Architecture council', description: 'Decisions that span teams.', size: 6 },
  {
    handle: 'data-stewards',
    name: 'Data stewards',
    description: 'Who decides what data we keep, and for how long.',
    size: 5,
  },
  { handle: 'interns', name: 'Interns', description: 'This summer’s interns.', size: 4 },
  { handle: 'brand', name: 'Brand', description: 'The logo, the voice and the website.', size: 3 },
  { handle: 'privacy', name: 'Privacy', description: 'Personal data, consent and requests to delete it.', size: 3 },
  { handle: 'legal', name: 'Legal', description: 'Contracts, terms and anything a lawyer should see.', size: 2 },
  {
    handle: 'accessibility',
    name: 'Accessibility',
    description: 'Checks that everything works with a keyboard and a screen reader.',
    size: 2,
  },
  { handle: 'docs', name: 'Docs', description: 'The public documentation.', size: 2 },
]

const VERBS = [
  'Rethink',
  'Simplify',
  'Speed up',
  'Monitor',
  'Document',
  'Automate',
  'Replace',
  'Split up',
  'Test',
  'Clean up',
]
const PROBLEMS = [
  'It breaks about once a month, and each time someone loses an afternoon to it.',
  'Nobody owns it, so changes to it wait weeks for a review.',
  'Customers ask about it in about one support ticket in twenty.',
  'It was built for a tenth of the traffic it sees now.',
  'Every team does it differently, and the differences cause bugs at the seams.',
  'It costs more each month than anything else in its area.',
]
const PROPOSALS = [
  'Move it behind one small service with a clear owner and an on-call rotation.',
  'Write down how it works today, then remove the half nobody uses.',
  'Measure it for two weeks first, then change the slowest part.',
  'Replace it with the managed service we already pay for elsewhere.',
  'Give it a weekly report, so problems show before customers see them.',
  'Make it a library every team uses, instead of five copies.',
]
const RISKS = [
  'The migration needs a freeze of about a day.',
  'Two other teams depend on its current behaviour.',
  'It may cost more for the first quarter.',
  'There is no rollback once the old data is deleted.',
]
const REMARKS = [
  'Do we have numbers for how often this happens?',
  'Who would own this afterwards?',
  'This overlaps with what the Platform team is doing. Worth a chat.',
  'Looks good to me.',
  'Can we try it on one service first?',
  'What happens to the existing data?',
  'I like this. The rollout section could say more.',
  'How long would the freeze be, in practice?',
]
const REPLIES = [
  'Good point, adding it.',
  'About twice a week, from the logs.',
  'Agreed.',
  'Let’s talk at planning.',
  'Yes, that’s the plan.',
]

export function medium(small: Data): Data {
  const next = random(20261116)
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!
  /** `n` different items from `list`, in a fixed but shuffled order. */
  const some = <T>(list: readonly T[], n: number): T[] => {
    const copy = [...list]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[copy[i], copy[j]] = [copy[j]!, copy[i]!]
    }
    return copy.slice(0, Math.min(n, copy.length))
  }

  // people: names nobody in the small organization has, until there are 150
  const people: PersonSeed[] = []
  const taken = new Set(small.people.map((p) => p.handle))
  while (small.people.length + people.length < 150) {
    const first = pick(FIRST)
    const last = pick(LAST)
    const handle = `${first}-${last}`.toLowerCase()
    if (!taken.has(handle)) {
      taken.add(handle)
      people.push({ handle, name: `${first} ${last}`, email: `${handle}@example.com` })
    }
  }
  const handles = people.map((p) => p.handle)

  // groups: each made by its first member
  const groups: GroupSeed[] = GROUPS.map((g) => {
    const [admin, ...rest] = some(handles, g.size)
    return {
      handle: g.handle,
      name: g.name,
      description: g.description,
      admin: admin!,
      members: Object.fromEntries(rest.map((h, i) => [h, i === 0 ? 'maintainer' : 'member'] as const)),
    }
  })

  // teams: everyone in at least one; a few groups part of a team, or asked to review its ideas
  const teams: TeamSeed[] = TEAMS.map((t) => {
    const [admin, ...rest] = some(handles, t.size)
    return {
      handle: t.handle,
      name: t.name,
      description: t.description,
      admin: admin!,
      members: Object.fromEntries(rest.map((h, i) => [h, i < 2 ? 'maintainer' : 'member'] as const)),
      ...(t.handle === 'infra' ? { groups: { 'on-call': 'member' as const } } : {}),
      ...(t.handle === 'web' ? { groups: { accessibility: 'member' as const } } : {}),
      ...(t.handle === 'growth' ? { sharedWith: ['managers'] } : {}),
      // some teams work in the open, as many companies' do: their new ideas are everyone's to read
      ...(t.handle === 'web' || t.handle === 'data' || t.handle === 'growth' ? { public: true } : {}),
      requirements:
        t.handle === 'payments'
          ? { approvals: 1, anyOf: ['legal', 'privacy'], resolved: true }
          : t.handle === 'discovery' || t.handle === 'data'
            ? { approvals: 1, anyOf: ['api-review'], resolved: false }
            : { approvals: t.size > 15 ? 1 : 0, resolved: false },
    }
  })
  // the site admin, who test-ui.sh says to sign in as, is in a few of them, as someone would be
  for (const t of teams.filter((t) => ['infra', 'payments', 'discovery'].includes(t.handle))) {
    t.members[small.people[0]!.handle] = 'member'
  }
  const membersOf = (t: TeamSeed) => [t.admin, ...Object.keys(t.members)]

  // ideas: about one for every one and a fifth people in a team, at every stage, most with a remark or two
  const ideas: IdeaSeed[] = []
  for (const [i, t] of TEAMS.entries()) {
    const team = teams[i]!
    const members = membersOf(team)
    const titles = new Set<string>()
    const count = Math.round(t.size / 1.2)
    while (titles.size < count) {
      titles.add(`${pick(VERBS)} ${pick(t.topics)}`)
    }
    for (const title of titles) {
      ideas.push(generated(title, team, members))
    }
  }
  // and a few people's own, shared with a colleague or two
  for (const by of some(handles, 8)) {
    ideas.push({
      ...generated(`Notes: ${pick(VERBS).toLowerCase()} ${pick(pick(TEAMS).topics)}`, undefined, [by]),
      share: some(
        handles.filter((h) => h !== by),
        2,
      ).map((h) => ({ to: `@${h}` })),
    })
  }

  function generated(title: string, team: TeamSeed | undefined, members: string[]): IdeaSeed {
    const [by, ...others] = some(members, members.length)
    const problem = pick(PROBLEMS)
    const proposal = pick(PROPOSALS)
    const stage = next()
    const remarks = stage < 0.4 ? 0 : stage < 0.7 ? 1 : 2 + Math.floor(next() * 2)
    const review = team !== undefined && stage > 0.3
    const closed = review && next() < 0.3
    const approved = review && others.length > 0 && next() < 0.6
    // accepted only where its team's requirements would let it close so; rejected otherwise
    const rules = team?.requirements
    const acceptable = !rules?.anyOf && (rules?.approvals ?? 0) <= (approved ? 1 : 0) && next() < 0.75
    return {
      by: by!,
      ...(team ? { team: team.handle } : {}),
      title,
      description: problem,
      ...(review ? { review: true } : {}),
      files: {
        [`${title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')}.md`]: `# ${title}

## Problem

${problem}

## Proposal

${proposal} ${pick(PROPOSALS)}

## Risks

${pick(RISKS)}
`,
      },
      discussion: others.slice(0, remarks).map((who, n) => ({
        by: who,
        // the first on a sentence of the proposal, the rest on the whole file
        ...(n === 0 ? { on: proposal.split(/[,.]/)[0]! } : {}),
        body: pick(REMARKS),
        ...(next() < 0.4 ? { replies: [{ by: by!, body: pick(REPLIES) }] } : {}),
        ...(closed ? { resolved: true } : {}),
      })),
      ...(approved ? { reviews: [{ by: others.at(-1)!, verdict: 'approve' as const }] } : {}),
      ...(closed ? { ends: { close: acceptable ? ('accepted' as const) : ('rejected' as const) } } : {}),
    }
  }

  // the Files team: test ideas for files in the browser, with folders the generated ones don't have
  const files = filesTeam(some(handles, 8), small.people[0]!.handle)
  teams.push(files.team)
  ideas.push(...files.ideas)

  // the Images team: test ideas for images, each saying what it tests
  const pictures = imagesTeam(some(handles, 8), small.people[0]!.handle)
  teams.push(pictures.team)
  ideas.push(...pictures.ideas)

  // a few asking to join a team or group they're not in
  const joinRequests = some(handles, 6).flatMap((by, i) => {
    const outside: Data['joinRequests'] =
      i % 2 === 0
        ? teams.filter((t) => !membersOf(t).includes(by)).map((t) => ({ by, team: t.handle }))
        : groups.filter((g) => g.admin !== by && !(by in g.members)).map((g) => ({ by, group: g.handle }))
    return outside.length > 0 ? [pick(outside)] : []
  })

  return {
    people: [...small.people, ...people],
    groups: [...small.groups, ...groups],
    teams: [...small.teams, ...teams],
    joinRequests: [...small.joinRequests, ...joinRequests],
    ideas: [...small.ideas, ...ideas],
  }
}

/**
 * The Files team: ideas laid out in folders, as ideas pushed from a repository are, to try files in the
 * browser on (docs: Files in the browser). Each says what it's for: a repository's docs, sparse and deep;
 * a long one of 60 files; one with a draft that makes, moves, deletes and renames files and a folder; and
 * one whose later versions renamed and removed files, so its older versions have some to restore.
 */
function filesTeam(people: string[], siteAdmin: string): { team: TeamSeed; ideas: IdeaSeed[] } {
  const [admin, second, third, ...rest] = people
  const team: TeamSeed = {
    handle: 'files',
    name: 'Files',
    description: 'Test ideas for the Files tree: folders, and files made, renamed and deleted.',
    admin: admin!,
    members: Object.fromEntries([
      [second!, 'maintainer'],
      [third!, 'member'],
      ...rest.map((h) => [h, 'member'] as const),
      [siteAdmin, 'maintainer'],
    ]),
    requirements: { approvals: 0, resolved: false },
  }

  // pushed from a repository: its Markdown, sparse and deep, linking across folders
  const repository: IdeaSeed = {
    by: admin!,
    team: 'files',
    title: 'Files: deep, sparse folders',
    description: 'Folders holding one folder each share a row; links cross folders; comments on deep files.',
    files: {
      'README.md': `# Deep, sparse folders

What to try here:

- **Chains of folders share a row.** \`packages/server/docs\` holds nothing but a folder at each level, so the tree shows it as one row, as VS Code's Explorer does.
- **Links across folders.** [storage](packages/server/docs/storage.md) and [sync](packages/server/docs/sync.md) link to each other and to [routing](packages/web/docs/routing.md) in another chain; rename one in the draft and the links to it are fixed.
- **Comments in deep files** show as counts on their rows, and on a closed folder above them.
- **A folder of numbered files**, [the ADRs](docs/adr/0001-first.md), sorts 1, 2, …, 10, not 1, 10, 2.
`,
      'packages/server/docs/storage.md': `# Storage

A file three folders deep, in a chain that shares one row. It links to [sync](sync.md), beside it, and has a comment on its text.
`,
      'packages/server/docs/sync.md': `# Sync

Links back to [storage](storage.md), and up and across to [routing](../../web/docs/routing.md), in the other chain.
`,
      'packages/web/docs/routing.md': `# Routing

The other chain: packages/web/docs. Renaming packages/web moves this file and fixes the link from sync.md.
`,
      'docs/adr/0001-first.md': `# 1. The first record

Links to [record 2](0002-second.md).
`,
      'docs/adr/0002-second.md': `# 2. The second record
`,
      'docs/adr/0010-tenth.md': `# 10. The tenth record

Sorted after 2, not before it.
`,
    },
    discussion: [
      { by: second!, file: 'packages/server/docs/sync.md', on: 'Links back', body: 'A comment three folders deep.' },
      { by: third!, file: 'docs/adr/0002-second.md', body: 'A comment on a whole file, in a folder.' },
      { by: second!, file: 'packages/server/docs/storage.md', on: 'three folders deep', body: 'Another, on storage.' },
    ],
  }

  // long: twelve folders of five pages each
  const areas = [
    'accounts',
    'billing',
    'devices',
    'exports',
    'integrations',
    'mobile',
    'notifications',
    'permissions',
    'reports',
    'search',
    'security',
    'sharing',
  ]
  const pages = ['overview', 'common-questions', 'known-problems', 'escalation', 'canned-replies']
  const handbook: IdeaSeed = {
    by: second!,
    team: 'files',
    title: 'Files: sixty pages in twelve folders',
    description: 'A long tree: closing and opening folders, scrolling, and the focus view’s list of pages.',
    files: Object.fromEntries([
      [
        'README.md',
        `# Sixty pages in twelve folders

What to try here: closing folders (they stay closed when you come back), the folder holding the file you're reading always open, scrolling a long tree, and the focus view's list of sixty pages. Start with [accounts](accounts/overview.md).
`,
      ],
      ...areas.flatMap((area) =>
        pages.map((page) => [
          `${area}/${page}.md`,
          `# ${area}/${page}\n\nPage ${pages.indexOf(page) + 1} of five in the ${area} folder, one of twelve.\n`,
        ]),
      ),
    ]),
    discussion: [
      {
        by: third!,
        file: 'billing/known-problems.md',
        body: 'A comment in a folder you might close: its count shows on the folder.',
      },
      { by: admin!, file: 'security/escalation.md', body: 'Another, further down the tree.' },
      { by: third!, file: 'mobile/overview.md', body: 'And one more.' },
    ],
  }

  // a draft with files in it: one made, one moved (its links follow), one deleted, a folder renamed
  const research: IdeaSeed = {
    by: admin!,
    team: 'files',
    title: 'Files: a draft that makes, moves and deletes files',
    description: 'Its draft makes a file, moves one, deletes one, renames a folder and edits text: open the draft.',
    files: {
      'start-here.md': `# A draft that makes, moves and deletes files

Open the draft to see what it does; until then the tree is version 1's. In the draft:

- [interviews](research/interviews.md) and [competitors](research/competitors.md): their folder, research, is renamed to findings, so the commit lists it as one row. Interviews is edited too, so it's amber.
- [sync states](notes/sync-states.md) is moved to decisions/: the links to it, here, are fixed, and the commit shows it as Moved.
- notes/standup.md is deleted: struck through, with notes, now empty.
- findings/costs.md is made: green.

Commit to see all of it listed, or Discard.
`,
      'research/interviews.md': `# Interviews

Edited in the draft.
`,
      'research/competitors.md': `# Competitors

Renamed with its folder, research to findings; its text is the same.
`,
      'notes/sync-states.md': `# Sync states

Moved to decisions/ in the draft. Its link back to [the start](../start-here.md) is fixed as it moves.
`,
      'notes/standup.md': `# Standup notes

Deleted in the draft.
`,
    },
    discussion: [
      { by: second!, file: 'notes/sync-states.md', body: 'A comment on a file the draft moves: it goes with it.' },
    ],
    draft: {
      changes: [
        { add: ['research/costs.md', '# Costs\n\nMade in the draft.\n'] },
        { rename: ['notes/sync-states.md', 'decisions/sync-states.md'] },
        { remove: 'notes/standup.md' },
        { renameFolder: ['research', 'findings'] },
        { edit: ['Edited in the draft.', 'Edited in the draft: this line changed.'] },
      ],
    },
  }

  // versions since that renamed and removed files: older versions have some to restore, old addresses
  const pricing: IdeaSeed = {
    by: third!,
    team: 'files',
    title: 'Files: renamed and removed in later versions',
    description:
      'Four versions that move files: older ones have files to restore, and old addresses still find theirs.',
    files: {
      'plan.md': `# Renamed and removed in later versions

What to try here: v1 has copy.md and old-faq.md. v2 moves copy.md to copy/headline.md and removes old-faq.md; v3 adds copy/plans.md; v4 renames the copy folder to website-copy.

- Open v1's old-faq.md: Restore this file brings it back into the draft.
- An address with v1's path, copy.md, still finds the file where it is now.
- Compare v1 with v4 to see the moves.

The words are in [the copy](copy.md).
`,
      'copy.md': `# Copy

Moved to copy/headline.md in v2, then website-copy/headline.md in v4.
`,
      'old-faq.md': `# Old FAQ

Removed in v2: restore it from v1.
`,
    },
    versions: [
      { changes: [], files: [{ rename: ['copy.md', 'copy/headline.md'] }, { remove: 'old-faq.md' }] },
      { changes: [], files: [{ add: ['copy/plans.md', '# Plans\n\nAdded in v3.\n'] }] },
      { changes: [], files: [{ renameFolder: ['copy', 'website-copy'] }] },
    ],
  }

  return { team, ideas: [repository, handbook, research, pricing] }
}

/**
 * The Images team: test ideas for images (docs: Image uploads), each saying what it's for. Every kind
 * an idea takes, and each way one isn't shown; an image changed and then removed across versions; a
 * draft that adds, leaves out and unlinks images; a folder of images only; and sizes that test the
 * column (very wide, very tall, tiny).
 */
function imagesTeam(people: string[], siteAdmin: string): { team: TeamSeed; ideas: IdeaSeed[] } {
  const [admin, second, third, ...rest] = people
  const team: TeamSeed = {
    handle: 'images',
    name: 'Images',
    description: 'Test ideas for images: each kind, versions, the draft, folders and sizes.',
    admin: admin!,
    members: Object.fromEntries([
      [second!, 'maintainer'],
      [third!, 'member'],
      ...rest.map((h) => [h, 'member'] as const),
      [siteAdmin, 'maintainer'],
    ]),
    requirements: { approvals: 0, resolved: false },
  }

  const kinds: IdeaSeed = {
    by: admin!,
    team: 'images',
    title: 'Images: each kind, and each way one isn’t shown',
    description:
      'PNG, JPEG, GIF, WebP and SVG; two sync couldn’t send; one never there; another site’s; one up a folder; one by reference.',
    files: {
      'docs/gallery.md': `# Each kind, and each way one isn't shown

Each image here shows something different. The page holds each one's space before it loads, and its caption names the file and its size.

What to try here: rename docs to handbook from its ⋯ in the tree. This page and its five images move together, so the links below stay as they're written, and the list of changes has it as one change with one Undo. The two images that weren't uploaded stay behind in docs/images, as there's nothing stored to move, so the rename asks first, naming them; this page's links to them are changed to point back there.

A PNG:

![Three states, left to right](images/flow.png)

A JPEG:

![A photo-like gradient](images/photo.jpg)

A GIF and a WebP:

![A GIF badge](images/badge.gif)

![A WebP card](images/card.webp)

An SVG, up a folder (\`../shared/logo.svg\`): stored as it is, shown only as an image:

![The logo](../shared/logo.svg)

An SVG with a script in it: shown as an image, the script never runs, and opened on its own its address forbids it:

![An SVG with a script](images/scripted.svg)

By reference (\`![…][flow]\` and a definition at the bottom):

![The flow again][flow]

In the repository, but sync couldn't send it: each shows why in its place, and is a gray row in the tree that says why too. Open one from the tree to see why, and this page as the one that uses it:

![A walkthrough, too big](images/walkthrough.png)

![A photo named as a PNG](images/mislabeled.png)

Never uploaded, with no file there at all (a mistyped link, say): shows why in its place, and has no row in the tree:

![A chart nobody uploaded](images/missing-chart.png)

From another site: shown only after a click, so that site can't see who reads this:

![Another site's image](https://upload.wikimedia.org/wikipedia/commons/4/47/PNG_transparency_demonstration_1.png)

[flow]: images/flow.png
`,
    },
    images: {
      'docs/images/flow.png': 'flow.png',
      'docs/images/photo.jpg': 'photo.jpg',
      'docs/images/badge.gif': 'badge.gif',
      'docs/images/card.webp': 'card.webp',
      'docs/images/scripted.svg': 'scripted.svg',
      'shared/logo.svg': 'logo.svg',
    },
    imagesNotUploaded: {
      'docs/images/walkthrough.png': 'walkthrough.png is 14.2 MB. This site takes images up to 10 MB.',
      'docs/images/mislabeled.png': 'is a JPEG image, but its name ends as a PNG one',
    },
    discussion: [
      {
        by: second!,
        file: 'docs/gallery.md',
        on: 'Never uploaded',
        body: 'A comment beside an image that isn’t there.',
      },
    ],
  }

  const versions: IdeaSeed = {
    by: second!,
    team: 'images',
    title: 'Images: changed, then removed, across versions',
    description: 'v2 has a chart, v3 a new picture at the same path (Image changed), v4 no link to it at all.',
    files: {
      'report.md': `# Changed, then removed, across versions

What to try here: compare v2 with v3 to see "Image changed", the two side by side; compare v3 with v4 to see it taken out. v4 has no chart in the tree, but v3 still shows it.

The quarter's chart:

![This quarter](images/chart.png)
`,
    },
    images: { 'images/chart.png': 'chart-v1.png' },
    versions: [
      { changes: [], images: { 'images/chart.png': 'chart-v2.png' } },
      { changes: [['![This quarter](images/chart.png)', 'The chart was taken out in v4.']] },
    ],
  }

  const draft: IdeaSeed = {
    by: admin!,
    team: 'images',
    title: 'Images: in the draft',
    description: 'Its draft adds an image, uploads one it never links, and unlinks another: open the draft.',
    files: {
      'page.md': `# In the draft

Open the draft. In it:

- **A new image**, images/new.png, linked below: green in the tree, shown in Preview as added, and in the commit dialog.
- **One uploaded and never linked**, images/unused.png: not in the tree, and committing leaves it out.
- **The link to images/old.png taken out**: struck through in the tree, as committing leaves it out of the version; the version before keeps it.

Until the draft's opened, the tree and the page are version 2's. Even so, images/old.png has no ⋯ there: the draft no longer shows it, so there's nothing to rename.

![The old picture](images/old.png)
`,
    },
    images: { 'images/old.png': 'chart-v1.png' },
    draft: {
      changes: [
        { image: ['images/new.png', 'new.png'] },
        { image: ['images/unused.png', 'unused.png'] },
        { edit: ['![The old picture](images/old.png)', '![The new picture](images/new.png)'] },
      ],
    },
  }

  const folder: IdeaSeed = {
    by: third!,
    team: 'images',
    title: 'Images: a folder of images only',
    description: 'Six screenshots in a folder with nothing else in it: rows in the tree, and opening one.',
    files: {
      'tour.md': `# A folder of images only

What to try here: screens/ holds images and nothing else, so its ⋯ in the tree makes a file in it or renames it, and has no Delete folder. Rename it to shots: its five images move, and this page's links follow. Each image's own ⋯ renames or moves it, with .png fixed after the name. Open a screen from the tree: the picture, its size in bytes and pixels, and the pages that show it, this one.

${[1, 2, 3, 4, 5].map((i) => `![Screen ${i}](screens/screen-${i}.png)`).join('\n\n')}
`,
    },
    images: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`screens/screen-${i}.png`, `screen-${i}.png`])),
  }

  const sizes: IdeaSeed = {
    by: second!,
    team: 'images',
    title: 'Images: very wide, very tall, and tiny',
    description: 'A 2400-pixel panorama, a 1400-pixel-tall strip and a 16-pixel icon: the column and held space.',
    files: {
      'sizes.md': `# Very wide, very tall, and tiny

What to try here: the panorama is never wider than the column; the tall one keeps its proportions; the icon stays its own size, not stretched. Each holds its space before it loads, so the text below doesn't jump: reload with a slow connection.

![A panorama, 2400 by 260](images/wide.png)

![A tall strip, 260 by 1400](images/tall.png)

A 16-pixel icon, inline: ![icon](images/icon.png) in the middle of a sentence.
`,
    },
    images: { 'images/wide.png': 'wide.png', 'images/tall.png': 'tall.png', 'images/icon.png': 'icon.png' },
  }

  return { team, ideas: [kinds, versions, draft, folder, sizes] }
}
