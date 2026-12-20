// The directory on SQL, through Kysely: what the directory actor runs, and
// what a Postgres implementation would mostly share. Writes are correct when
// they run concurrently: unique keys, upserts and transactions, never the order
// a queue applies them in.
import {
  type Expression,
  type ExpressionBuilder,
  type Kysely,
  type QueryCreator,
  type SqlBool,
  sql as raw,
} from 'kysely'
import type { Sql } from '../sql/sql.ts'
import { sqliteKysely } from '../sql/kysely.ts'
import { prepared } from '../sql/prepared.ts'
import type { ContainerKind, DB, Role } from './schema.ts'
import { type IdeaSearch, SEARCH_WORK_CAP, searchTerms } from './search.ts'
import {
  type Container,
  type CreatePolicy,
  DEFAULT_TEAM_DEFAULTS,
  type Directory,
  type Grant,
  type GrantSubject,
  type Group,
  type GroupRule,
  type AccessChange,
  type ActorRef,
  INBOX_REASONS,
  type InboxEvent,
  type InboxFilter,
  type InboxScope,
  type InboxShow,
  type NoticeInboxRow,
  type NoticeKind,
  type InboxReason,
  type InboxRow,
  type NotifyBatch,
  CADENCES,
  DEFAULT_NOTIFICATION_SETTINGS,
  type DueEmail,
  EMAIL_CHOICES,
  EMAIL_EVENTS,
  type EmailTiming,
  type NotificationSettings,
  WATCH_LEVELS,
  type WatchLevel,
  type IdeaFilter,
  type IdeaPage,
  type IdeaPlace,
  type IdeaAccess,
  type GroupRuleUse,
  type IdeaCounts,
  type InboxCounts,
  type IdeaListing,
  type IdeaVisibility,
  type ListedReviewer,
  type Memberships,
  type IdeaRow,
  type IndexUpdate,
  HANDLE_PARKED_MS,
  type Member,
  type MoveAdjustments,
  type MovePreview,
  type Page,
  NO_REQUIREMENTS,
  type Permission,
  type RequirementCheck,
  type RequirementsCheck,
  type Result,
  type SearchResult,
  type Team,
  type TeamDefaults,
  type TeamRequirements,
  type TokenGrant,
  type TokenGrantInput,
  type User,
  type MemberListOptions,
  type GroupTeam,
  type TeamGroup,
} from './types.ts'

const HANDLE = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/
/**
 * Handles a team or group can't have: a team's ideas are at /<team>/idea/9,
 * so these stay the app's own paths, now or soon.
 */
const RESERVED = new Set([
  'admin',
  'api',
  'assets',
  'cli',
  'consent',
  'groups',
  'health',
  'home',
  'idea',
  'ideas',
  'inbox',
  'login',
  'logout',
  'mcp',
  'me',
  'new',
  'node_modules',
  'notifications',
  'people',
  'search',
  'settings',
  'src',
  'teams',
  'unsubscribe',
])
const MAX_PAGE = 100
const RANK: Record<Role, number> = { member: 0, maintainer: 1, admin: 2 }
/** The lower of two roles: what a group in a team gives someone, from the group's role there and theirs in it. */
const lowerRole = (a: Role, b: Role): Role => (RANK[a] <= RANK[b] ? a : b)
const higherRole = (a: Role | null, b: Role | null): Role | null => (!a ? b : !b ? a : RANK[a] >= RANK[b] ? a : b)
/** A role's place in a sort, admins first, as SQL: 0, 1, 2. */
const roleOrder = (column: string) =>
  raw<number>`CASE ${raw.ref(column)} WHEN 'admin' THEN 0 WHEN 'maintainer' THEN 1 ELSE 2 END`

const ok = <T>(value: T): Result<T> => ({ ok: true, value })
const fail = <T>(code: 'not_found' | 'exists' | 'invalid' | 'forbidden', message: string): Result<T> => ({
  ok: false,
  error: { code, message },
})

/** How far back a watcher's inbox looks for a watched team's events (scale concern 5). */
const WATCH_HORIZON_MS = 30 * 24 * 60 * 60 * 1000

/** What a notice keeps of what it reports: why it's theirs, the names as they were, and the role given. */
interface NoticeDetail {
  as: 'team-admin' | 'group-admin' | 'you'
  team?: string
  group?: string
  role?: string
}

function newId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return (
    prefix +
    [...bytes]
      .map((b) => b.toString(36).padStart(2, '0'))
      .join('')
      .slice(0, 12)
  )
}

function encodeCursor(values: Array<string | number>): string {
  return Buffer.from(JSON.stringify(values)).toString('base64url')
}

function decodeCursor(cursor: string | undefined): Array<string | number> | null {
  if (!cursor) {
    return null
  }
  try {
    const values: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    return Array.isArray(values) ? (values as Array<string | number>) : null
  } catch {
    return null
  }
}

const pageSize = (limit: number | undefined) => Math.min(MAX_PAGE, Math.max(1, limit ?? 25))

type UserRow = DB['users']
const toUser = (r: Pick<UserRow, 'id' | 'handle' | 'name' | 'inactive'>): User => ({
  id: r.id,
  handle: r.handle,
  name: r.name,
  inactive: r.inactive === 1,
})

const toIdea = (r: DB['ideas']): IdeaRow => ({
  id: r.id,
  title: r.title,
  team: r.team,
  owner: r.owner,
  status: r.status,
  latest: r.latest,
  createdAt: Number(r.created_at),
  updatedAt: Number(r.updated_at),
  number: Number(r.number),
  description: r.description,
  openComments: Number(r.open_comments),
  approvers: JSON.parse(r.approvers) as string[],
})

/** Where an idea is numbered: its team, or its owner's own ideas. */
const placeKey = (team: string | null, owner: string) => team ?? `u:${owner}`

/** Why a parked handle can't be taken yet, and when it can. */
export function parkedMessage(handle: string, until: number): string {
  return `${handle} was someone else's until recently, so it's kept for them until ${new Date(until).toISOString().slice(0, 10)}: pick another`
}

/**
 * A person or team changed handle: the old one leads to them now (until
 * someone else takes it), and the new one stops leading to anyone else.
 */
async function renamed(
  db: Kysely<DB>,
  kind: 'user' | 'team',
  owner: string,
  from: string,
  to: string,
  now: number,
  keepOld = true,
) {
  await db.deleteFrom('handle_aliases').where('kind', '=', kind).where('handle', '=', to).execute()
  if (!keepOld) {
    return
  }
  await db
    .insertInto('handle_aliases')
    .values({ kind, handle: from, owner, created_at: now })
    .onConflict((oc) => oc.columns(['kind', 'handle']).doUpdateSet({ owner, created_at: now }))
    .execute()
}

/**
 * The next number in a place, counted atomically: an upsert, so two ideas
 * created at once can't get the same number, in SQLite or Postgres.
 */
async function nextNumber(db: Kysely<DB>, place: string): Promise<number> {
  const row = await db
    .insertInto('numbering')
    .values({ place, next: 2 })
    .onConflict((oc) => oc.column('place').doUpdateSet((eb) => ({ next: eb('numbering.next', '+', 1) })))
    .returning('next')
    .executeTakeFirstOrThrow()
  return Number(row.next) - 1
}

export interface SqlDirectoryOptions {
  sql: Sql
  search: IdeaSearch
  now?: () => number
  /** The most matches one search checks (default SEARCH_WORK_CAP); smaller in tests. */
  searchCap?: number
  /** Whether the deployment sends email, so updates are queued for it (off by default). */
  email?: boolean
}

export class SqlDirectory implements Directory {
  readonly #sql: Sql
  readonly #db: Kysely<DB>
  readonly #search: IdeaSearch
  readonly #now: () => number
  readonly #searchCap: number
  readonly #email: boolean

  constructor(options: SqlDirectoryOptions) {
    this.#email = options.email ?? false
    this.#searchCap = options.searchCap ?? SEARCH_WORK_CAP
    this.#sql = options.sql
    this.#db = sqliteKysely<DB>(options.sql)
    this.#search = options.search
    this.#now = options.now ?? Date.now
  }

  #transaction<T>(fn: (db: Kysely<DB>) => Promise<T>): Promise<T> {
    return this.#sql.transaction((tx) => fn(sqliteKysely<DB>(tx)))
  }

  // --- people ---------------------------------------------------------------------

  async ensureUser(user: { id: string; handle: string; name: string; email?: string }): Promise<User> {
    await this.#db
      .insertInto('users')
      .values({
        id: user.id,
        handle: user.handle.toLowerCase(),
        name: user.name,
        email: user.email ?? null,
        inactive: 0,
        created_at: this.#now(),
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute()
    // taking a handle someone had before: it leads to its new owner now
    await this.#db
      .deleteFrom('handle_aliases')
      .where('kind', '=', 'user')
      .where('handle', '=', user.handle.toLowerCase())
      .where('owner', '!=', user.id)
      .execute()
    return (await this.user(user.id))!
  }

  async updateUser(
    id: string,
    changes: { name?: string; inactive?: boolean; handle?: string; email?: string },
    { keepOldHandle = true }: { keepOldHandle?: boolean } = {},
  ): Promise<User | null> {
    const set = {
      ...(changes.name !== undefined ? { name: changes.name } : {}),
      ...(changes.inactive !== undefined ? { inactive: changes.inactive ? 1 : 0 } : {}),
      ...(changes.handle !== undefined ? { handle: changes.handle.toLowerCase() } : {}),
      ...(changes.email !== undefined ? { email: changes.email.toLowerCase() } : {}),
    }
    if (Object.keys(set).length > 0) {
      await this.#transaction(async (db) => {
        const was = await db.selectFrom('users').select('handle').where('id', '=', id).executeTakeFirst()
        await db.updateTable('users').set(set).where('id', '=', id).execute()
        if (was && set.handle !== undefined && set.handle !== was.handle) {
          await renamed(db, 'user', id, was.handle, set.handle, this.#now(), keepOldHandle)
        }
      })
    }
    return this.user(id)
  }

  async user(idOrHandle: string): Promise<User | null> {
    const handle = idOrHandle.toLowerCase().replace(/^@/, '')
    const find = (where: { id: string } | { handle: string }) =>
      this.#db
        .selectFrom('users')
        .select(['id', 'handle', 'name', 'inactive'])
        .where((eb) =>
          'id' in where ? eb('id', '=', where.id) : eb.or([eb('id', '=', idOrHandle), eb('handle', '=', where.handle)]),
        )
        .executeTakeFirst()
    // by ID or handle, or by a handle they had before
    const row =
      (await find({ handle })) ?? (await this.#aliased('user', handle).then((id) => (id ? find({ id }) : undefined)))
    return row ? toUser(row) : null
  }

  async users(ids: string[]): Promise<User[]> {
    const unique = [...new Set(ids)]
    if (unique.length === 0) {
      return []
    }
    const rows = await this.#db
      .selectFrom('users')
      .select(['id', 'handle', 'name', 'inactive'])
      .where('id', 'in', unique)
      .execute()
    return rows.map(toUser)
  }

  /** Whose old handle this is, if it's still theirs to lead to. */
  async #aliased(kind: 'user' | 'team', handle: string): Promise<string | null> {
    const row = await this.#db
      .selectFrom('handle_aliases')
      .select('owner')
      .where('kind', '=', kind)
      .where('handle', '=', handle)
      .executeTakeFirst()
    return row?.owner ?? null
  }

  async findUsers(query: string, limit = 8): Promise<User[]> {
    const q = likeEscape(query.trim().toLowerCase().replace(/^@/, ''))
    if (!q) {
      return []
    }
    const rows = await this.#db
      .selectFrom('users')
      .select(['id', 'handle', 'name', 'inactive'])
      .where((eb) =>
        eb.or([
          eb('handle', 'like', `${q}%`),
          eb(eb.fn('lower', ['name']), 'like', `${q}%`),
          eb(eb.fn('lower', ['name']), 'like', `% ${q}%`),
        ]),
      )
      .orderBy('handle')
      .limit(Math.min(limit, 50))
      .execute()
    return rows.map(toUser).sort((a, b) => Number(b.handle.startsWith(q)) - Number(a.handle.startsWith(q)))
  }

  // --- teams and groups ---------------------------------------------------------------

  createTeam(actor: string, input: { handle: string; name: string; description?: string }): Promise<Result<Team>> {
    return this.#createContainer('team', actor, input) as Promise<Result<Team>>
  }

  createGroup(actor: string, input: { handle: string; name: string; description?: string }): Promise<Result<Group>> {
    return this.#createContainer('group', actor, input) as Promise<Result<Group>>
  }

  async #createContainer(
    kind: ContainerKind,
    actor: string,
    input: { handle: string; name: string; description?: string },
  ): Promise<Result<Container>> {
    const handle = input.handle.toLowerCase()
    if (!HANDLE.test(handle)) {
      return fail(
        'invalid',
        'a handle is 1 to 39 lowercase letters, digits and dashes, not starting or ending with a dash',
      )
    }
    if (RESERVED.has(handle)) {
      return fail('invalid', `${handle} is one of the site's own addresses: pick another handle`)
    }
    if (kind === 'team') {
      const parked = await this.parkedUntil('team', handle, null)
      if (parked) {
        return fail('exists', parkedMessage(handle, parked))
      }
    }
    const name = input.name.trim()
    if (!name || name.length > 100) {
      return fail('invalid', 'a name is 1 to 100 characters')
    }
    const creator = await this.user(actor)
    if (!creator) {
      return fail('forbidden', 'unknown user')
    }
    if (creator.inactive) {
      return fail('forbidden', 'inactive users can’t create teams or groups')
    }
    const id = newId(kind === 'team' ? 't' : 'g')
    const now = this.#now()
    try {
      await this.#transaction(async (db) => {
        const base = { id, handle, name, description: input.description ?? '', created_by: actor, created_at: now }
        if (kind === 'team') {
          await db
            .insertInto('teams')
            .values({
              ...base,
              archived: 0,
              create_policy: 'members',
              defaults: JSON.stringify(DEFAULT_TEAM_DEFAULTS),
              requirements: JSON.stringify(NO_REQUIREMENTS),
            })
            .execute()
        } else {
          await db
            .insertInto('groups')
            .values({ ...base, deleted_at: null })
            .execute()
        }
        await db
          .insertInto('memberships')
          .values({ kind, container: id, user: actor, role: 'admin', created_at: now })
          .execute()
        if (kind === 'team') {
          // a handle another team had before: it leads to this one now
          await db.deleteFrom('handle_aliases').where('kind', '=', 'team').where('handle', '=', handle).execute()
        }
      })
    } catch (error) {
      if (isUniqueViolation(error)) {
        return fail('exists', `the ${kind} handle "${handle}" is taken`)
      }
      throw error
    }
    return ok((await this.#container(kind, id))!)
  }

  team(idOrHandle: string): Promise<Team | null> {
    return this.#container('team', idOrHandle) as Promise<Team | null>
  }

  group(idOrHandle: string): Promise<Group | null> {
    return this.#container('group', idOrHandle) as Promise<Group | null>
  }

  async #container(kind: ContainerKind, idOrHandle: string): Promise<Container | null> {
    // a team's people, each counted once however they're in it (directly, or through its groups)
    const members = (id: string) =>
      (kind === 'team'
        ? Q.teamMemberCount(this.#db, { team: id })
        : Q.memberCount(this.#db, { kind, container: id })
      ).then((r) => Number(r[0]?.n ?? 0))
    const handle = idOrHandle.toLowerCase().replace(/^@/, '')
    if (kind === 'team') {
      const find = (id: string, byHandle: string | null) =>
        Q.team(this.#db, { id, ...(byHandle === null ? {} : { handle: byHandle }) }).then((r) => r[0])
      // by ID or handle, or by a handle it had before
      const row =
        (await find(idOrHandle, handle)) ??
        (await this.#aliased('team', handle).then((id) => (id ? find(id, null) : undefined)))
      return row ? this.#toTeam(row, await members(row.id)) : null
    }
    const row = (await Q.group(this.#db, { id: idOrHandle, handle }))[0]
    return row ? this.#toGroup(row, await members(row.id)) : null
  }

  #toTeam(row: DB['teams'], members: number): Team {
    return {
      kind: 'team',
      id: row.id,
      handle: row.handle,
      name: row.name,
      description: row.description,
      createdAt: Number(row.created_at),
      members,
      archived: row.archived === 1,
      createPolicy: row.create_policy as CreatePolicy,
      defaults: JSON.parse(row.defaults) as TeamDefaults,
      requirements: JSON.parse(row.requirements) as TeamRequirements,
    }
  }

  #toGroup(row: DB['groups'], members: number): Group {
    return {
      kind: 'group',
      id: row.id,
      handle: row.handle,
      name: row.name,
      description: row.description,
      createdAt: Number(row.created_at),
      members,
      deleted: row.deleted_at !== null,
    }
  }

  async teams(options: { query?: string; cursor?: string; limit?: number } = {}): Promise<Page<Team>> {
    return this.#listContainers('team', options) as Promise<Page<Team>>
  }

  async groups(options: { query?: string; cursor?: string; limit?: number } = {}): Promise<Page<Group>> {
    return this.#listContainers('group', options) as Promise<Page<Group>>
  }

  async #listContainers(
    kind: ContainerKind,
    options: { query?: string; cursor?: string; limit?: number },
  ): Promise<Page<Container>> {
    const limit = pageSize(options.limit)
    const after = decodeCursor(options.cursor)
    const q = likeEscape((options.query ?? '').trim().toLowerCase())
    const table = kind === 'team' ? 'teams' : 'groups'
    let query = this.#db
      .selectFrom(table)
      .select(['id', 'handle'])
      .orderBy('handle')
      .limit(limit + 1)
    if (q) {
      query = query.where((eb) =>
        eb.or([eb('handle', 'like', `${q}%`), eb(eb.fn('lower', ['name']), 'like', `%${q}%`)]),
      )
    }
    if (after) {
      query = query.where('handle', '>', String(after[0]))
    }
    const rows = await query.execute()
    const page = rows.slice(0, limit)
    const items = (await Promise.all(page.map((r) => this.#container(kind, r.id)))).filter(
      (c): c is Container => c !== null,
    )
    return { items, next: rows.length > limit ? encodeCursor([page.at(-1)!.handle]) : null }
  }

  async updateTeam(
    actor: string,
    teamId: string,
    changes: {
      createPolicy?: CreatePolicy
      defaults?: TeamDefaults
      handle?: string
      name?: string
      description?: string
    },
  ): Promise<Result<Team>> {
    const team = await this.team(teamId)
    if (!team) {
      return fail('not_found', `no team ${teamId}`)
    }
    if ((await this.#role('team', team.id, actor)) !== 'admin') {
      return fail('forbidden', 'only a team’s admins can change its settings')
    }
    if (changes.createPolicy && !['anyone', 'members', 'maintainers'].includes(changes.createPolicy)) {
      return fail('invalid', 'createPolicy is anyone, members or maintainers')
    }
    if (changes.defaults) {
      const d = changes.defaults
      if (!['none', 'view', 'edit'].includes(d.members) || typeof d.public !== 'boolean' || !Array.isArray(d.groups)) {
        return fail('invalid', 'defaults are { members, public, groups }')
      }
      const groups: TeamDefaults['groups'] = []
      for (const g of d.groups) {
        const group = await this.group(g.group)
        if (!group) {
          return fail('invalid', `no group ${g.group}`)
        }
        // stored by ID, whether named by ID or handle
        groups.push({ group: group.id, edit: g.edit })
      }
      changes = { ...changes, defaults: { ...d, groups } }
    }
    const handle = changes.handle?.toLowerCase()
    if (handle !== undefined && handle !== team.handle) {
      if (!HANDLE.test(handle)) {
        return fail(
          'invalid',
          'a handle is 1 to 39 lowercase letters, digits and dashes, not starting or ending with a dash',
        )
      }
      if (RESERVED.has(handle)) {
        return fail('invalid', `${handle} is one of the site's own addresses: pick another handle`)
      }
      const parked = await this.parkedUntil('team', handle, team.id)
      if (parked) {
        return fail('exists', parkedMessage(handle, parked))
      }
    }
    const name = changes.name?.trim()
    if (name !== undefined && (!name || name.length > 100)) {
      return fail('invalid', 'a name is 1 to 100 characters')
    }
    if (changes.description !== undefined && changes.description.length > 2000) {
      return fail('invalid', 'a description is at most 2,000 characters')
    }
    try {
      await this.#transaction(async (db) => {
        await db
          .updateTable('teams')
          .set({
            ...(changes.createPolicy ? { create_policy: changes.createPolicy } : {}),
            ...(changes.defaults ? { defaults: JSON.stringify(changes.defaults) } : {}),
            ...(handle !== undefined ? { handle } : {}),
            ...(name !== undefined ? { name } : {}),
            ...(changes.description !== undefined ? { description: changes.description } : {}),
          })
          .where('id', '=', team.id)
          .execute()
        if (handle !== undefined && handle !== team.handle) {
          await renamed(db, 'team', team.id, team.handle, handle, this.#now())
        }
      })
    } catch (error) {
      if (isUniqueViolation(error)) {
        return fail('exists', `the team handle "${handle}" is taken`)
      }
      throw error
    }
    return ok((await this.team(team.id))!)
  }

  async setRequirements(actor: string, teamId: string, requirements: TeamRequirements): Promise<Result<Team>> {
    const team = await this.team(teamId)
    if (!team) {
      return fail('not_found', `no team ${teamId}`)
    }
    const role = await this.#role('team', team.id, actor)
    if (role !== 'admin' && role !== 'maintainer') {
      return fail('forbidden', 'only a team’s maintainers and admins can change its approval requirements')
    }
    const r = requirements
    if (!Number.isInteger(r.approvals) || r.approvals < 0 || r.approvals > 50) {
      return fail('invalid', 'approvals is a whole number from 0 to 50')
    }
    if (!Array.isArray(r.groups) || r.groups.length > 10) {
      return fail('invalid', 'a team has at most 10 group rules')
    }
    const rules: GroupRule[] = []
    for (const rule of r.groups) {
      if ((rule.mode !== 'any' && rule.mode !== 'each') || rule.groups.length === 0 || rule.groups.length > 10) {
        return fail('invalid', 'a group rule is "any" or "each" of 1 to 10 groups')
      }
      const ids: string[] = []
      for (const name of rule.groups) {
        const group = await this.group(name)
        if (!group) {
          return fail('invalid', `no group ${name}`)
        }
        if (group.deleted) {
          return fail('invalid', `${group.handle} is deleted`)
        }
        // stored by ID, whether named by ID or handle
        if (!ids.includes(group.id)) {
          ids.push(group.id)
        }
      }
      rules.push({ mode: rule.mode, groups: ids, request: rule.request === true })
    }
    const stored: TeamRequirements = { approvals: r.approvals, groups: rules, resolved: r.resolved === true }
    await this.#db
      .updateTable('teams')
      .set({ requirements: JSON.stringify(stored) })
      .where('id', '=', team.id)
      .execute()
    return ok((await this.team(team.id))!)
  }

  async checkRequirements(ideaId: string, approvers: string[], open: number): Promise<RequirementsCheck> {
    const idea = await this.idea(ideaId)
    const team = idea?.team ? await this.team(idea.team) : null
    if (!team || team.archived) {
      return { met: true, checks: [] }
    }
    const { groups, members } = await this.#ruleGroups([team.requirements], approvers)
    return checkWith(team.requirements, approvers, open, groups, members)
  }

  /** The groups some teams' rules name, and which of these approvers are in them: read once, for checkWith. */
  async #ruleGroups(requirements: TeamRequirements[], approvers: string[]) {
    const named = [...new Set(requirements.flatMap((r) => r.groups.flatMap((rule) => rule.groups)))]
    const [groups, members] = await Promise.all([
      named.length > 0
        ? this.#db
            .selectFrom('groups')
            .select(['id', 'handle', 'name', 'deleted_at'])
            .where('id', 'in', named)
            .execute()
        : [],
      named.length > 0 && approvers.length > 0
        ? this.#db
            .selectFrom('memberships')
            .select(['container', 'user'])
            .where('kind', '=', 'group')
            .where('container', 'in', named)
            .where('user', 'in', approvers)
            .execute()
        : [],
    ])
    return {
      groups: new Map(groups.map((g) => [g.id, { handle: g.handle, name: g.name, deleted: g.deleted_at !== null }])),
      members,
    }
  }

  async requestRuleGroups(ideaId: string): Promise<string[]> {
    const idea = await this.idea(ideaId)
    const team = idea?.team ? await this.team(idea.team) : null
    if (!team || team.archived) {
      return []
    }
    const wanted = [...new Set(team.requirements.groups.filter((r) => r.request).flatMap((r) => r.groups))]
    const asked: string[] = []
    for (const id of wanted) {
      const group = await this.group(id)
      if (!group || group.deleted) {
        continue
      }
      const existing = await this.#db
        .selectFrom('grants')
        .select('reviewer')
        .where('idea', '=', ideaId)
        .where('kind', '=', 'group')
        .where('subject', '=', id)
        .executeTakeFirst()
      if (existing?.reviewer === 1) {
        continue
      }
      await this.#db
        .insertInto('grants')
        .values({
          idea: ideaId,
          kind: 'group',
          subject: id,
          can_edit: 0,
          can_share: 0,
          reviewer: 1,
          created_at: this.#now(),
          // asked by its team's rules, not a person
          asked_at: this.#now(),
          asked_by: null,
        })
        .onConflict((oc) =>
          oc.columns(['idea', 'kind', 'subject']).doUpdateSet({ reviewer: 1, asked_at: this.#now(), asked_by: null }),
        )
        .execute()
      await this.#notifyRequest(ideaId, { kind: 'group', id }, null)
      asked.push(id)
    }
    return asked
  }

  // --- the inbox ---------------------------------------------------------------------

  /**
   * Who hears about an idea, and why: its owner, people asked to review it
   * (by name, or every member of a group asked), and its subscribers; less
   * anyone who unsubscribed. The most direct reason wins.
   */
  async #audience(idea: IdeaRow, db: Kysely<DB> = this.#db): Promise<Map<string, InboxReason>> {
    const reasons = new Map<string, InboxReason>()
    const add = (user: string, reason: InboxReason) => {
      const now = reasons.get(user)
      if (!now || INBOX_REASONS.indexOf(reason) < INBOX_REASONS.indexOf(now)) {
        reasons.set(user, reason)
      }
    }
    // one after the other: inside a transaction there's one connection
    const subs = await db.selectFrom('subscriptions').select(['user', 'state']).where('idea', '=', idea.id).execute()
    const asked = await db
      .selectFrom('grants')
      .select(['kind', 'subject'])
      .where('idea', '=', idea.id)
      .where('reviewer', '=', 1)
      .execute()
    const groups = asked.filter((g) => g.kind === 'group').map((g) => g.subject)
    const members = groups.length
      ? await db
          .selectFrom('memberships')
          .select('user')
          .where('kind', '=', 'group')
          .where('container', 'in', groups)
          .execute()
      : []
    add(idea.owner, 'author')
    for (const g of asked) {
      if (g.kind === 'user') {
        add(g.subject, 'review-requested')
      }
    }
    for (const m of members) {
      add(m.user, 'group-review')
    }
    for (const s of subs) {
      if (s.state !== 'unsubscribed') {
        add(s.user, s.state as InboxReason)
      }
    }
    for (const s of subs) {
      if (s.state === 'unsubscribed') {
        reasons.delete(s.user)
      }
    }
    return reasons
  }

  /** Writes one event to these people's inboxes, one statement for all of them, and queues their emails; returns its ID. */
  async #deliver(
    db: Kysely<DB>,
    idea: string,
    event: InboxEvent,
    to: Map<string, InboxReason>,
    id = newId('ev'),
  ): Promise<string> {
    await db
      .insertInto('inbox_events')
      .values({
        id,
        idea,
        kind: event.kind,
        actor: JSON.stringify(event.actor),
        by_user: event.actor.purpose === 'me' && event.actor.user ? event.actor.user : null,
        at: event.at,
        detail: JSON.stringify(event.detail),
      })
      .execute()
    if (to.size === 0) {
      return id
    }
    await db
      .insertInto('inbox')
      .values(
        [...to].map(([user, reason]) => ({
          user,
          idea,
          reason,
          event: id,
          new_count: 1,
          done: 0,
          updated_at: event.at,
        })),
      )
      .onConflict((oc) =>
        oc.columns(['user', 'idea']).doUpdateSet((eb) => ({
          reason: eb.ref('excluded.reason'),
          // the newest update by time stays the latest, whatever order they arrive in (a retried one can be late)
          event: raw<string>`CASE WHEN excluded.updated_at >= inbox.updated_at THEN excluded.event ELSE inbox.event END`,
          new_count: raw<number>`inbox.new_count + 1`,
          done: 0,
          updated_at: raw<number>`CASE WHEN excluded.updated_at >= inbox.updated_at THEN excluded.updated_at ELSE inbox.updated_at END`,
        })),
      )
      .execute()
    if (this.#email) {
      await this.#queueEmails(db, idea, id, event.kind, to)
    }
    return id
  }

  /** Queues an event for the email of those it reaches who want it: everything, or just review requests. */
  async #queueEmails(
    db: Kysely<DB>,
    idea: string,
    event: string,
    kind: InboxEvent['kind'],
    to: Map<string, InboxReason>,
  ): Promise<void> {
    const wanting = await db
      .selectFrom('users as u')
      .leftJoin('notification_settings as s', 's.user', 'u.id')
      .select(['u.id', 's.email'])
      .where('u.id', 'in', [...to.keys()])
      .where('u.email', 'is not', null)
      .where('u.inactive', '=', 0)
      .execute()
    const rows = wanting
      .filter((w) => {
        const choice = w.email ?? DEFAULT_NOTIFICATION_SETTINGS.email
        return choice === 'involved' || (choice === 'review-requests' && kind === 'requested')
      })
      .map((w) => ({ user: w.id, idea, event, reason: to.get(w.id)!, queued_at: this.#now() }))
    if (rows.length > 0) {
      await db
        .insertInto('email_pending')
        .values(rows)
        .onConflict((oc) => oc.columns(['user', 'event']).doNothing())
        .execute()
      await this.#syncEmailQueue(db, [...new Set(rows.map((r) => r.user))], [idea])
    }
  }

  /**
   * Queues an idea's events for the email of those who watch its team and
   * asked for email about it: those whose level covers each event, who aren't
   * involved already (they hear of it directly), didn't do it, and didn't
   * unsubscribe. Whether they can see the idea is checked when it's sent.
   */
  async #queueWatcherEmails(
    db: Kysely<DB>,
    idea: IdeaRow,
    events: Array<{ id: string; event: InboxEvent }>,
    audience: Map<string, InboxReason>,
  ): Promise<void> {
    // a brainstorm's events reach only those taking part: its team hears from version 1
    const heard = events.filter(({ event }) => !event.detail.brainstorm)
    if (!idea.team || heard.length === 0) {
      return
    }
    const watchers = (
      await db
        .selectFrom('watches as w')
        .innerJoin('notification_settings as s', 's.user', 'w.user')
        .innerJoin('users as u', 'u.id', 'w.user')
        .innerJoin('teams as t', 't.id', 'w.team')
        .select(['w.user', 'w.level'])
        .where('w.team', '=', idea.team)
        .where('w.level', 'in', ['active', 'all'])
        .where('t.archived', '=', 0)
        .where('s.email_watching', '=', 1)
        .where('s.email', '=', 'involved')
        .where('u.email', 'is not', null)
        .where('u.inactive', '=', 0)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('subscriptions as x')
                .select('x.user')
                .whereRef('x.user', '=', 'w.user')
                .where('x.idea', '=', idea.id)
                .where('x.state', '=', 'unsubscribed'),
            ),
          ),
        )
        .execute()
    ).filter((w) => !audience.has(w.user))
    if (watchers.length === 0) {
      return
    }
    // where the idea stands after each event: active covers it out of draft, up to and including its close
    let status = idea.status
    const rows: Array<DB['email_pending']> = []
    for (const { id, event } of heard) {
      const closing = event.kind === 'status' && String(event.detail.status).startsWith('closed-')
      if (event.kind === 'status' && typeof event.detail.status === 'string') {
        status = event.detail.status
      }
      const active = closing || (status !== 'draft' && !status.startsWith('closed-'))
      for (const w of watchers) {
        if ((w.level === 'all' || active) && !(event.actor.purpose === 'me' && event.actor.user === w.user)) {
          rows.push({ user: w.user, idea: idea.id, event: id, reason: 'watching', queued_at: this.#now() })
        }
      }
    }
    if (rows.length > 0) {
      await db
        .insertInto('email_pending')
        .values(rows)
        .onConflict((oc) => oc.columns(['user', 'event']).doNothing())
        .execute()
      await this.#syncEmailQueue(db, [...new Set(rows.map((r) => r.user))], [idea.id])
    }
  }

  /**
   * Writes ideas' events to inboxes: several batches (a queue's worth) in one
   * transaction, since each commit writes pages and SQLite's writes are the
   * bottleneck. Should that transaction fail, each batch is tried on its own,
   * so one bad batch doesn't lose the others.
   */
  async notify(input: NotifyBatch | NotifyBatch[]): Promise<void> {
    const batches = (Array.isArray(input) ? input : [input]).filter((b) => b.events.length > 0)
    if (batches.length === 0) {
      return
    }
    // what your bots do stays out of your inbox if you said so
    const owners = [
      ...new Set(
        batches.flatMap((b) => b.events.filter((e) => e.actor.purpose === 'bot-for-me').map((e) => e.actor.user)),
      ),
    ]
    const quiet = new Set(
      owners.length
        ? (
            await this.#db
              .selectFrom('notification_settings')
              .select('user')
              .where('user', 'in', owners)
              .where('own_bots', '=', 0)
              .execute()
          ).map((r) => r.user)
        : [],
    )
    const ideas = new Map<string, IdeaRow>()
    for (const id of new Set(batches.map((b) => b.idea))) {
      const idea = await this.idea(id)
      if (idea) {
        ideas.set(id, idea)
      }
    }
    const apply = (some: NotifyBatch[]) =>
      this.#transaction(async (db) => {
        for (const batch of some) {
          const idea = ideas.get(batch.idea)
          if (idea) {
            await this.#notifyOne(db, idea, batch, quiet)
          }
        }
      })
    try {
      await apply(batches)
    } catch (error) {
      if (batches.length === 1) {
        throw error
      }
      const failed: unknown[] = []
      for (const batch of batches) {
        await apply([batch]).catch((e: unknown) => failed.push(e))
      }
      if (failed.length > 0) {
        throw failed[0]
      }
    }
  }

  /** One idea's events, inside the caller's transaction. */
  async #notifyOne(db: Kysely<DB>, idea: IdeaRow, batch: NotifyBatch, quiet: Set<string>): Promise<void> {
    // a batch sent twice is written once: its first event's ID says whether it's here
    const ids = batch.events.map((_, i) => (batch.id ? `ev-${batch.id}-${i}` : newId('ev')))
    // typing in a brainstorm only subscribes: it's in no inbox
    const sent = batch.events.flatMap((event, i) => (event.kind === 'joined' ? [] : [{ event, id: ids[i]! }]))
    if (batch.id && sent.length > 0) {
      const seen = await db.selectFrom('inbox_events').select('id').where('id', '=', sent[0]!.id).executeTakeFirst()
      if (seen) {
        return
      }
    }
    // taking part subscribes you, unless you've unsubscribed
    const taking = [
      ...new Set(
        batch.events
          .filter(
            (e) => ['comment', 'suggestion', 'reply', 'review', 'joined'].includes(e.kind) && e.actor.purpose === 'me',
          )
          .map((e) => e.actor.user),
      ),
    ].filter((u) => u !== idea.owner)
    if (taking.length) {
      await db
        .insertInto('subscriptions')
        .values(taking.map((user) => ({ user, idea: idea.id, state: 'participating', at: this.#now() })))
        .onConflict((oc) => oc.columns(['user', 'idea']).doNothing())
        .execute()
    }
    const audience = await this.#audience(idea, db)
    const delivered: Array<{ id: string; event: InboxEvent }> = []
    for (const { event, id } of sent) {
      // you don't hear about what you did; what your bots did, unless you said not to
      const to = new Map(
        [...audience].filter(
          ([user]) =>
            user !== event.actor.user ||
            (event.actor.purpose === 'bot-for-me' && !quiet.has(user)) ||
            event.actor.purpose === 'bot',
        ),
      )
      delivered.push({ id: await this.#deliver(db, idea.id, event, to, id), event })
    }
    if (this.#email) {
      await this.#queueWatcherEmails(db, idea, delivered, audience)
    }
  }

  /** A review request: the person asked, or every member of the group, hears of it even if they unsubscribed. */
  async #notifyRequest(ideaId: string, subject: { kind: 'user' | 'group'; id: string }, actor: ActorRef | null) {
    const idea = await this.idea(ideaId)
    if (!idea) {
      return
    }
    const users =
      subject.kind === 'user'
        ? [subject.id]
        : (
            await this.#db
              .selectFrom('memberships')
              .select('user')
              .where('kind', '=', 'group')
              .where('container', '=', subject.id)
              .execute()
          ).map((m) => m.user)
    const reason: InboxReason = subject.kind === 'user' ? 'review-requested' : 'group-review'
    const audience = await this.#audience(idea)
    const to = new Map<string, InboxReason>()
    for (const user of users) {
      if (user === actor?.user) {
        continue
      }
      const now = audience.get(user)
      to.set(user, now && INBOX_REASONS.indexOf(now) < INBOX_REASONS.indexOf(reason) ? now : reason)
    }
    await this.#transaction(async (db) => {
      await this.#deliver(
        db,
        idea.id,
        {
          kind: 'requested',
          actor: actor ?? { user: '', bot: null, purpose: 'me' },
          at: this.#now(),
          detail: { subject },
        },
        to,
      )
    })
  }

  /** A person's own inbox rows (the ideas they're involved in), newest first: a page after `after`, or all of them. */
  async #direct(
    user: string,
    filter: InboxFilter,
    token: string | null,
    after: [number, string] | null,
    limit: number | null,
  ) {
    const rows = await Q.direct(this.#db, {
      user,
      done: filter.done ? 1 : 0,
      ...(filter.reason ? { reason: filter.reason } : {}),
      ...(filter.unread ? { unread: true as const } : {}),
      ...(after ? { afterAt: after[0], afterId: after[1] } : {}),
      ...(limit !== null ? { limit } : {}),
      ...(token ? { token } : {}),
    })
    return rows.map((r) => ({
      idea: r.idea,
      reason: r.reason as InboxReason,
      newCount: r.new_count,
      done: r.done === 1,
      updatedAt: Number(r.updated_at),
      event: r.event as string | null,
    }))
  }

  /**
   * What a person hears about only by watching teams, worked out from the
   * teams' events when it's read (nothing is written per watcher): each idea
   * with an event in the last month that their level covers, that they're
   * not involved in already and didn't unsubscribe from, with how many
   * events are new since they read it and whether they've marked it done.
   */
  async #watched(user: string, token: string | null) {
    const rows = await Q.watched(this.#db, {
      user,
      horizon: this.#now() - WATCH_HORIZON_MS,
      ...(token ? { token } : {}),
    })
    return rows.map((r) => {
      const updatedAt = Number(r.updated_at)
      return {
        idea: r.idea,
        reason: 'watching' as InboxReason,
        newCount: Number(r.new_count ?? 0),
        done: r.done_at !== null && Number(r.done_at) >= updatedAt,
        updatedAt,
        event: null as string | null,
      }
    })
  }

  async inbox(user: string, filter: InboxFilter = {}, token?: string | null): Promise<Page<InboxRow>> {
    const limit = pageSize(filter.limit)
    const cursor = decodeCursor(filter.cursor)
    const after: [number, string] | null = cursor ? [Number(cursor[0]), String(cursor[1])] : null
    const newer = (r: { updatedAt: number; idea: string }) =>
      !after || r.updatedAt < after[0] || (r.updatedAt === after[0] && r.idea < after[1])
    // the notices about teams and groups, or only those
    const ideasToo = filter.reason !== 'teams'
    const noticeRows =
      filter.reason && filter.reason !== 'teams' ? [] : await this.#noticeRows(user, filter, after, limit + 1)
    // one team's: every row read and filtered by its idea's team before paging (an inbox is one row an idea)
    const inTeam = filter.team ? await this.#ideasInTeam(filter.team) : null
    const direct =
      filter.reason === 'watching' || !ideasToo
        ? []
        : (await this.#direct(user, filter, token ?? null, after, inTeam ? null : limit + 1)).filter(
            (r) => !inTeam || inTeam.has(r.idea),
          )
    const watched =
      (filter.reason && filter.reason !== 'watching') || !ideasToo
        ? []
        : (await this.#watched(user, token ?? null)).filter(
            (r) =>
              r.done === Boolean(filter.done) &&
              (!filter.unread || r.newCount > 0) &&
              newer(r) &&
              (!inTeam || inTeam.has(r.idea)),
          )
    // all newest first; take a page from them together (a notice's ID stands in for an idea's, for the order)
    const rows = [
      ...direct.map((r) => ({ ...r, notice: null })),
      ...watched.map((r) => ({ ...r, notice: null })),
      ...noticeRows.map((n) => ({ idea: n.id, updatedAt: n.updatedAt, event: null, notice: n })),
    ]
      .sort((a, b) => b.updatedAt - a.updatedAt || (a.idea < b.idea ? 1 : a.idea > b.idea ? -1 : 0))
      .slice(0, limit + 1)
    const all = rows.slice(0, limit)
    if (all.length === 0) {
      return { items: [], next: null }
    }
    const page = all.flatMap((r) => (r.notice ? [] : [r as (typeof direct)[number]]))
    const ideas = await this.#db
      .selectFrom('ideas')
      .selectAll()
      .where(
        'id',
        'in',
        page.map((r) => r.idea),
      )
      .execute()
    const listings = new Map((await this.#listings(ideas.map(toIdea))).map((l) => [l.id, l]))
    // each row's latest event: by its ID for your own rows, by its time for a watched idea's
    const events = await this.#db
      .selectFrom('inbox_events')
      .selectAll()
      .where((eb) =>
        eb.or([
          eb(
            'id',
            'in',
            page.flatMap((r) => (r.event ? [r.event] : ['-'])),
          ),
          eb.and([
            eb(
              'idea',
              'in',
              page
                .filter((r) => !r.event)
                .map((r) => r.idea)
                .concat('-'),
            ),
            eb(
              'at',
              'in',
              page
                .filter((r) => !r.event)
                .map((r) => r.updatedAt)
                .concat(-1),
            ),
          ]),
        ]),
      )
      .execute()
    const latestOf = (r: (typeof page)[number]) =>
      events.find((e) => (r.event ? e.id === r.event : e.idea === r.idea && Number(e.at) === r.updatedAt))
    const notices = await this.#noticesShown(all.flatMap((r) => (r.notice ? [r.notice] : [])))
    return {
      items: all.flatMap((row): InboxRow[] => {
        if (row.notice) {
          return [notices.get(row.notice.id)!]
        }
        const r = row as (typeof direct)[number]
        const idea = listings.get(r.idea)
        const e = latestOf(r)
        if (!idea || !e) {
          return []
        }
        return [
          {
            kind: 'idea',
            idea,
            reason: r.reason,
            newCount: r.newCount,
            done: r.done,
            updatedAt: r.updatedAt,
            latest: {
              kind: e.kind as InboxEvent['kind'],
              actor: JSON.parse(e.actor) as ActorRef,
              at: Number(e.at),
              detail: JSON.parse(e.detail) as Record<string, unknown>,
            },
          },
        ]
      }),
      next: rows.length > limit ? encodeCursor([all.at(-1)!.updatedAt, all.at(-1)!.idea]) : null,
    }
  }

  /** The ideas in one section of an inbox grouped by team: a team's, or a person's outside any team. */
  async #ideasWithin(within: Exclude<InboxScope, { group: string }>): Promise<Set<string>> {
    if ('team' in within) {
      return this.#ideasInTeam(within.team)
    }
    const rows = await this.#db
      .selectFrom('ideas')
      .select('id')
      .where('team', 'is', null)
      .where('owner', '=', within.owner)
      .execute()
    return new Set(rows.map((r) => r.id))
  }

  /** A person's notices in the list a filter shows, newest first: a page after `after`. */
  async #noticeRows(user: string, filter: InboxFilter, after: [number, string] | null, limit: number) {
    let q = this.#db
      .selectFrom('notices')
      .selectAll()
      .where('user', '=', user)
      .where('done', '=', filter.done ? 1 : 0)
    if (filter.unread) {
      q = q.where('read', '=', 0)
    }
    if (filter.team) {
      q = q.where('team', '=', filter.team)
    }
    if (after) {
      q = q.where((eb) => eb.or([eb('at', '<', after[0]), eb.and([eb('at', '=', after[0]), eb('id', '<', after[1])])]))
    }
    const rows = await q.orderBy('at', 'desc').orderBy('id', 'desc').limit(limit).execute()
    return rows.map((r) => ({ ...r, updatedAt: Number(r.at) }))
  }

  /** Notices as an inbox shows them: the team and the group by their names then, with their handles now. */
  async #noticesShown(rows: Array<DB['notices']>): Promise<Map<string, NoticeInboxRow>> {
    const teamIds = [...new Set(rows.flatMap((r) => (r.team ? [r.team] : [])))]
    const groupIds = [...new Set(rows.flatMap((r) => (r.group ? [r.group] : [])))]
    const teams = new Map(
      (teamIds.length
        ? await this.#db.selectFrom('teams').select(['id', 'handle']).where('id', 'in', teamIds).execute()
        : []
      ).map((t) => [t.id, t.handle]),
    )
    const groups = new Map(
      (groupIds.length
        ? await this.#db
            .selectFrom('groups')
            .select(['id', 'handle'])
            .where('id', 'in', groupIds)
            .where('deleted_at', 'is', null)
            .execute()
        : []
      ).map((g) => [g.id, g.handle]),
    )
    return new Map(
      rows.map((r) => {
        const detail = JSON.parse(r.detail) as NoticeDetail
        return [
          r.id,
          {
            kind: 'notice',
            id: r.id,
            notice: {
              kind: r.kind as NoticeKind,
              team: r.team ? { id: r.team, handle: teams.get(r.team) ?? null, name: detail.team ?? '' } : null,
              group: r.group ? { id: r.group, handle: groups.get(r.group) ?? null, name: detail.group ?? '' } : null,
              role: detail.role ?? null,
              as: detail.as,
              actor: { user: r.actor, bot: null, purpose: 'me' },
            },
            reason: 'teams',
            newCount: r.read === 1 ? 0 : 1,
            done: r.done === 1,
            updatedAt: Number(r.at),
          },
        ]
      }),
    )
  }

  /**
   * Writes a notice for each person it's for, in the same transaction as the change it reports: `to` maps
   * each to why it's theirs. Not to whoever made the change.
   */
  async #notify(
    db: Kysely<DB>,
    actor: string,
    kind: NoticeKind,
    about: { team?: { id: string; name: string }; group?: { id: string; name: string }; role?: string },
    to: Map<string, NoticeDetail['as']>,
  ): Promise<void> {
    const at = this.#now()
    // those who want email of what they're involved in, and can be sent it
    const wanting = new Set(
      (
        await db
          .selectFrom('users as u')
          .leftJoin('notification_settings as s', 's.user', 'u.id')
          .select(['u.id', 's.email'])
          .where('u.id', 'in', [...to.keys(), ''])
          .where('u.email', 'is not', null)
          .where('u.inactive', '=', 0)
          .execute()
      )
        .filter((w) => (w.email ?? DEFAULT_NOTIFICATION_SETTINGS.email) === 'involved')
        .map((w) => w.id),
    )
    const rows = [...to].flatMap(([user, as]) =>
      user === actor
        ? []
        : [
            {
              id: newId('nt'),
              user,
              kind,
              team: about.team?.id ?? null,
              group: about.group?.id ?? null,
              actor,
              at,
              detail: JSON.stringify({
                as,
                ...(about.team ? { team: about.team.name } : {}),
                ...(about.group ? { group: about.group.name } : {}),
                ...(about.role ? { role: about.role } : {}),
              } satisfies NoticeDetail),
              read: 0,
              done: 0,
              email: this.#email && wanting.has(user) ? 1 : 0,
            },
          ],
    )
    if (rows.length > 0) {
      await db.insertInto('notices').values(rows).execute()
    }
  }

  /** Who hears of a group joining or leaving a team: both's admins, a group's own for those who are both. */
  async #bothSides(db: Kysely<DB>, team: string, group: string): Promise<Map<string, NoticeDetail['as']>> {
    const to = new Map<string, NoticeDetail['as']>()
    for (const user of await this.#adminsOf(db, 'team', team)) {
      to.set(user, 'team-admin')
    }
    for (const user of await this.#adminsOf(db, 'group', group)) {
      to.set(user, 'group-admin')
    }
    return to
  }

  /** The admins of a team or a group, directly (a group in a team doesn't make its admins the team's). */
  async #adminsOf(db: Kysely<DB>, kind: ContainerKind, container: string): Promise<string[]> {
    return (
      await db
        .selectFrom('memberships')
        .select('user')
        .where('kind', '=', kind)
        .where('container', '=', container)
        .where('role', '=', 'admin')
        .execute()
    ).map((r) => r.user)
  }

  /** The ideas in a team, for filtering an inbox by it. */
  async #ideasInTeam(team: string): Promise<Set<string>> {
    const rows = await this.#db.selectFrom('ideas').select('id').where('team', '=', team).execute()
    return new Set(rows.map((r) => r.id))
  }

  async inboxCounts(user: string, token?: string | null): Promise<InboxCounts> {
    const rows = [
      ...(await this.#direct(user, {}, token ?? null, null, null)),
      ...(await this.#watched(user, token ?? null)).filter((r) => !r.done),
    ]
    const reasons: Partial<Record<InboxShow, number>> = {}
    for (const r of rows) {
      reasons[r.reason] = (reasons[r.reason] ?? 0) + 1
    }
    // and the notices: under their own reason, and in their team's count
    const notices = await this.#db
      .selectFrom('notices')
      .select(['id', 'team', 'read'])
      .where('user', '=', user)
      .where('done', '=', 0)
      .execute()
    if (notices.length > 0) {
      reasons.teams = notices.length
    }
    const ideas = rows.length
      ? await this.#db
          .selectFrom('ideas')
          .innerJoin('teams', 'teams.id', 'ideas.team')
          .select(['ideas.id', 'teams.id as team', 'teams.handle', 'teams.name'])
          .where(
            'ideas.id',
            'in',
            rows.map((r) => r.idea),
          )
          .execute()
      : []
    const teams = new Map<string, { id: string; handle: string; name: string; count: number }>()
    for (const i of ideas) {
      const t = teams.get(i.team) ?? { id: i.team, handle: i.handle, name: i.name, count: 0 }
      t.count++
      teams.set(i.team, t)
    }
    const noticeTeams = [...new Set(notices.flatMap((n) => (n.team ? [n.team] : [])))]
    for (const t of noticeTeams.length
      ? await this.#db.selectFrom('teams').select(['id', 'handle', 'name']).where('id', 'in', noticeTeams).execute()
      : []) {
      teams.set(t.id, {
        ...(teams.get(t.id) ?? { id: t.id, handle: t.handle, name: t.name, count: 0 }),
        count: (teams.get(t.id)?.count ?? 0) + notices.filter((n) => n.team === t.id).length,
      })
    }
    return {
      all: rows.length + notices.length,
      unread: rows.filter((r) => r.newCount > 0).length + notices.filter((n) => n.read === 0).length,
      reasons,
      teams: [...teams.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    }
  }

  async unreadCount(user: string, token?: string | null): Promise<number> {
    const row = (await Q.unread(this.#db, { user, ...(token ? { token } : {}) }))[0]
    const watched = (await this.#watched(user, token ?? null)).filter((r) => !r.done && r.newCount > 0).length
    const notices = await this.#db
      .selectFrom('notices')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('user', '=', user)
      .where('done', '=', 0)
      .where('read', '=', 0)
      .executeTakeFirstOrThrow()
    return Number(row?.n ?? 0) + watched + Number(notices.n)
  }

  async markInbox(
    user: string,
    ideas: string[] | null,
    change: { read?: boolean; done?: boolean },
    within?: InboxScope,
    notices?: string[],
  ): Promise<number> {
    if (!change.read && change.done === undefined) {
      return 0
    }
    // these rows by their IDs, or (with neither) every row in the list they move out of
    const named = ideas !== null || notices !== undefined
    const ideasNamed = ideas ?? (named ? [] : null)
    const changed =
      (within && 'group' in within ? 0 : await this.#markIdeas(user, ideasNamed, change, within)) +
      (within && 'owner' in within ? 0 : await this.#markNotices(user, named ? (notices ?? []) : null, change, within))
    return changed
  }

  /** Marks your rows for ideas: these, or all in the list they move out of, within a team's or a person's. */
  async #markIdeas(
    user: string,
    ideas: string[] | null,
    change: { read?: boolean; done?: boolean },
    within?: Exclude<InboxScope, { group: string }>,
  ): Promise<number> {
    if (ideas?.length === 0) {
      return 0
    }
    // only one section's: a team's ideas, or a person's outside any team
    const scope = within ? await this.#ideasWithin(within) : null
    if (scope?.size === 0) {
      return 0
    }
    // which of your own rows: these ideas, or (for "all") everything in the list they move out of
    let which = this.#db.selectFrom('inbox').select('idea').where('user', '=', user)
    if (ideas) {
      which = which.where('idea', 'in', ideas)
    } else if (change.done !== undefined) {
      which = which.where('done', '=', change.done ? 0 : 1)
    }
    if (scope) {
      which = which.where('idea', 'in', [...scope])
    }
    if (change.read && change.done === undefined) {
      which = which.where('new_count', '>', 0)
    }
    const chosen = (await which.execute()).map((r) => r.idea)
    if (chosen.length > 0) {
      await this.#db
        .updateTable('inbox')
        .set({
          ...(change.read ? { new_count: 0 } : {}),
          ...(change.done !== undefined ? { done: change.done ? 1 : 0 } : {}),
        })
        .where('user', '=', user)
        .where('idea', 'in', chosen)
        .execute()
    }
    // and ideas heard of through a watched team: their marks
    const watched = (await this.#watched(user, null)).filter(
      (r) =>
        (!scope || scope.has(r.idea)) &&
        (ideas ? ideas.includes(r.idea) : change.done !== undefined ? r.done === !change.done : r.newCount > 0),
    )
    for (const r of watched) {
      // up to the latest event at least: events are timed by the idea's actor, whose clock may run ahead
      const at = Math.max(this.#now(), r.updatedAt)
      await this.#db
        .insertInto('watch_marks')
        .values({ user, idea: r.idea, read_at: change.read ? at : 0, done_at: change.done ? at : null })
        .onConflict((oc) =>
          oc.columns(['user', 'idea']).doUpdateSet({
            ...(change.read ? { read_at: at } : {}),
            ...(change.done !== undefined ? { done_at: change.done ? at : null } : {}),
          }),
        )
        .execute()
    }
    // what's been read or cleared isn't emailed
    if (change.read || change.done === true) {
      const these = ideas ?? (scope ? [...scope] : null)
      let pending = this.#db.deleteFrom('email_pending').where('user', '=', user)
      if (these) {
        pending = pending.where('idea', 'in', these)
      }
      await pending.execute()
      await this.#syncEmailQueue(this.#db, [user], these ?? undefined)
    }
    return chosen.length + watched.length
  }

  /** Marks your notices: these, or all in the list they move out of, within a team's or a group's. */
  async #markNotices(
    user: string,
    notices: string[] | null,
    change: { read?: boolean; done?: boolean },
    within?: Exclude<InboxScope, { owner: string }>,
  ): Promise<number> {
    if (notices?.length === 0) {
      return 0
    }
    // which of your notices: these, or every one in the list they move out of, in one section
    let which = this.#db.selectFrom('notices').select('id').where('user', '=', user)
    if (notices) {
      which = which.where('id', 'in', notices)
    } else if (change.done !== undefined) {
      which = which.where('done', '=', change.done ? 0 : 1)
    }
    if (change.read && change.done === undefined) {
      which = which.where('read', '=', 0)
    }
    if (within && 'team' in within) {
      which = which.where('team', '=', within.team)
    } else if (within && 'group' in within) {
      // a group's own section: its notices that aren't about a team (those are in the team's)
      which = which.where('group', '=', within.group).where('team', 'is', null)
    }
    const chosen = (await which.execute()).map((r) => r.id)
    if (chosen.length > 0) {
      await this.#db
        .updateTable('notices')
        .set({
          ...(change.read ? { read: 1 } : {}),
          ...(change.done !== undefined ? { done: change.done ? 1 : 0 } : {}),
          // what's been read or cleared isn't emailed
          ...(change.read || change.done === true ? { email: 0 } : {}),
        })
        .where('user', '=', user)
        .where('id', 'in', chosen)
        .execute()
    }
    return chosen.length
  }

  async subscription(user: string, ideaId: string): Promise<{ subscribed: boolean; reason: InboxReason | null }> {
    const idea = await this.idea(ideaId)
    if (!idea) {
      return { subscribed: false, reason: null }
    }
    const reason = (await this.#audience(idea)).get(user) ?? null
    if (reason) {
      return { subscribed: true, reason }
    }
    // or through a team they watch, unless they unsubscribed from it
    const unsubscribed = await this.#db
      .selectFrom('subscriptions')
      .select('state')
      .where('user', '=', user)
      .where('idea', '=', ideaId)
      .where('state', '=', 'unsubscribed')
      .executeTakeFirst()
    // a team's watchers hear nothing of a brainstorm (latest 0) until it's version 1
    const level = idea.team && idea.latest > 0 && !unsubscribed ? await this.watch(user, idea.team) : 'participating'
    const watching = level === 'all' || (level === 'active' && idea.status !== 'draft')
    return watching ? { subscribed: true, reason: 'watching' } : { subscribed: false, reason: null }
  }

  async watch(user: string, team: string): Promise<WatchLevel> {
    const row = await this.#db
      .selectFrom('watches')
      .select('level')
      .where('user', '=', user)
      .where('team', '=', team)
      .executeTakeFirst()
    return (row?.level as WatchLevel | undefined) ?? 'participating'
  }

  async setWatch(user: string, teamRef: string, level: WatchLevel): Promise<Result<WatchLevel>> {
    const team = await this.team(teamRef)
    if (!team) {
      return fail('not_found', `no team ${teamRef}`)
    }
    if (!WATCH_LEVELS.includes(level)) {
      return fail('invalid', `a watch level is ${WATCH_LEVELS.join(', ')}`)
    }
    if (level === 'participating') {
      await this.#db.deleteFrom('watches').where('user', '=', user).where('team', '=', team.id).execute()
    } else {
      await this.#db
        .insertInto('watches')
        .values({ user, team: team.id, level, at: this.#now() })
        .onConflict((oc) => oc.columns(['user', 'team']).doUpdateSet({ level, at: this.#now() }))
        .execute()
    }
    return ok(level)
  }

  async setSubscription(
    user: string,
    ideaId: string,
    subscribed: boolean,
  ): Promise<Result<{ subscribed: boolean; reason: InboxReason | null }>> {
    if (!(await this.permission(ideaId, user)).view) {
      return fail('not_found', "this idea doesn't exist, or you can't see it")
    }
    const state = subscribed ? 'subscribed' : 'unsubscribed'
    await this.#db
      .insertInto('subscriptions')
      .values({ user, idea: ideaId, state, at: this.#now() })
      .onConflict((oc) => oc.columns(['user', 'idea']).doUpdateSet({ state, at: this.#now() }))
      .execute()
    return ok(await this.subscription(user, ideaId))
  }

  async notificationSettings(user: string): Promise<NotificationSettings> {
    const row = await this.#db
      .selectFrom('notification_settings')
      .selectAll()
      .where('user', '=', user)
      .executeTakeFirst()
    if (!row) {
      return { ...DEFAULT_NOTIFICATION_SETTINGS }
    }
    return {
      ownBots: row.own_bots === 1,
      email: row.email as NotificationSettings['email'],
      emailWatching: row.email_watching === 1,
      cadence: row.cadence as NotificationSettings['cadence'],
    }
  }

  async setNotificationSettings(
    user: string,
    changes: Partial<NotificationSettings>,
  ): Promise<Result<NotificationSettings>> {
    if (changes.email !== undefined && !EMAIL_CHOICES.includes(changes.email)) {
      return fail('invalid', `email is ${EMAIL_CHOICES.join(', ')}`)
    }
    if (changes.cadence !== undefined && !CADENCES.includes(changes.cadence)) {
      return fail('invalid', `cadence is ${CADENCES.join(', ')}`)
    }
    const next = { ...(await this.notificationSettings(user)), ...changes }
    const values = {
      own_bots: next.ownBots ? 1 : 0,
      email: next.email,
      email_watching: next.emailWatching ? 1 : 0,
      cadence: next.cadence,
    }
    await this.#db
      .insertInto('notification_settings')
      .values({ user, ...values, digest_at: null })
      .onConflict((oc) => oc.column('user').doUpdateSet(values))
      .execute()
    if (changes.cadence !== undefined) {
      await this.#db
        .updateTable('email_queue')
        .set({ daily: next.cadence === 'daily' ? 1 : 0 })
        .where('user', '=', user)
        .execute()
    }
    return ok(next)
  }

  // --- email ---------------------------------------------------------------------

  /** Each person's queued updates per idea: when the first and last were queued, and how they want email. */
  /**
   * Rebuilds email_queue's rows for these people (and only these ideas, if
   * given) from email_pending: after email is queued, sent or dropped.
   */
  async #syncEmailQueue(db: Kysely<DB>, users: string[], ideas?: string[]): Promise<void> {
    if (users.length === 0 || ideas?.length === 0) {
      return
    }
    let cleared = db.deleteFrom('email_queue').where('user', 'in', users)
    if (ideas) {
      cleared = cleared.where('idea', 'in', ideas)
    }
    await cleared.execute()
    let pending = db
      .selectFrom('email_pending as p')
      .leftJoin('notification_settings as s', 's.user', 'p.user')
      .select((eb) => [
        'p.user',
        'p.idea',
        eb.fn.min('p.queued_at').as('first'),
        eb.fn.max('p.queued_at').as('last'),
        eb.case().when('s.cadence', '=', 'daily').then(1).else(0).end().as('daily'),
      ])
      .where('p.user', 'in', users)
    if (ideas) {
      pending = pending.where('p.idea', 'in', ideas)
    }
    await db
      .insertInto('email_queue')
      .columns(['user', 'idea', 'first', 'last', 'daily'])
      .expression(pending.groupBy(['p.user', 'p.idea', 's.cadence']))
      .execute()
  }

  /** People with a daily digest pending: its ideas' earliest email, and when their last digest went. */
  async #pendingDigests(): Promise<Array<{ user: string; first: number; digestAt: number | null }>> {
    const rows = await this.#db
      .selectFrom('email_queue as q')
      .leftJoin('notification_settings as s', 's.user', 'q.user')
      .select((eb) => ['q.user', eb.fn.min('q.first').as('first'), 's.digest_at'])
      .where('q.daily', '=', 1)
      .groupBy(['q.user', 's.digest_at'])
      .execute()
    // and notices waiting for someone's digest
    const notices = await this.#db
      .selectFrom('notices as n')
      .innerJoin('notification_settings as s', 's.user', 'n.user')
      .select((eb) => ['n.user', eb.fn.min('n.at').as('first'), 's.digest_at'])
      .where('n.email', '=', 1)
      .where('s.cadence', '=', 'daily')
      .groupBy(['n.user', 's.digest_at'])
      .execute()
    const by = new Map<string, { user: string; first: number; digestAt: number | null }>()
    for (const r of [...rows, ...notices]) {
      const first = Number(r.first)
      const was = by.get(r.user)
      by.set(r.user, {
        user: r.user,
        first: was ? Math.min(was.first, first) : first,
        digestAt: r.digest_at === null ? null : Number(r.digest_at),
      })
    }
    return [...by.values()]
  }

  /** Notices to email on their own, not in a digest: each once it's been quiet a while, oldest first. */
  #bundledNotices() {
    return this.#db
      .selectFrom('notices as n')
      .leftJoin('notification_settings as s', 's.user', 'n.user')
      .select(['n.id', 'n.user', 'n.at'])
      .where('n.email', '=', 1)
      .where((eb) => eb.or([eb('s.cadence', 'is', null), eb('s.cadence', '!=', 'daily')]))
      .orderBy('n.at')
  }

  /** When a digest is due: once the first email has been quiet for a while, and a day after the last one. */
  #digestAt(d: { first: number; digestAt: number | null }, timing: EmailTiming): number {
    return Math.max(d.first + timing.quietMs, d.digestAt === null ? 0 : d.digestAt + timing.digestMs)
  }

  async nextEmailAt(timing: EmailTiming): Promise<number | null> {
    // bundled: the earliest of each idea's quiet time after its last email and longest wait after its first,
    // each the minimum of one index (one query apiece, so SQLite reads it off the index)
    const last = await this.#db
      .selectFrom('email_queue')
      .select((eb) => eb.fn.min('last').as('at'))
      .where('daily', '=', 0)
      .executeTakeFirst()
    const first = await this.#db
      .selectFrom('email_queue')
      .select((eb) => eb.fn.min('first').as('at'))
      .where('daily', '=', 0)
      .executeTakeFirst()
    const times: number[] = []
    if (last?.at !== null && last?.at !== undefined) {
      times.push(Number(last.at) + timing.quietMs)
    }
    if (first?.at !== null && first?.at !== undefined) {
      times.push(Number(first.at) + timing.maxWaitMs)
    }
    for (const d of await this.#pendingDigests()) {
      times.push(this.#digestAt(d, timing))
    }
    const notice = await this.#bundledNotices().limit(1).executeTakeFirst()
    if (notice) {
      times.push(Number(notice.at) + timing.quietMs)
    }
    return times.length === 0 ? null : Math.min(...times)
  }

  async dueEmails(timing: EmailTiming, limit = 50): Promise<DueEmail[]> {
    const now = this.#now()
    // bundled emails due: quiet long enough, or waiting long enough, read through the indexes
    const bundled = await this.#db
      .selectFrom('email_queue')
      .select(['user', 'idea', 'first', 'last'])
      .where('daily', '=', 0)
      .where((eb) => eb.or([eb('last', '<=', now - timing.quietMs), eb('first', '<=', now - timing.maxWaitMs)]))
      .execute()
    const due: Array<{ user: string; ideas: string[]; notices: string[]; at: number; digest: boolean }> = bundled.map(
      (q) => ({
        user: q.user,
        ideas: [q.idea],
        notices: [],
        at: Math.min(Number(q.last) + timing.quietMs, Number(q.first) + timing.maxWaitMs),
        digest: false,
      }),
    )
    // a notice by itself, once it's been quiet a while (nothing bundles them: they're rare)
    for (const n of await this.#bundledNotices()
      .where('n.at', '<=', now - timing.quietMs)
      .limit(limit)
      .execute()) {
      due.push({ user: n.user, ideas: [], notices: [n.id], at: Number(n.at) + timing.quietMs, digest: false })
    }
    for (const d of await this.#pendingDigests()) {
      const at = this.#digestAt(d, timing)
      if (at <= now) {
        const ideas = await this.#db
          .selectFrom('email_queue')
          .select('idea')
          .where('user', '=', d.user)
          .where('daily', '=', 1)
          .execute()
        const notices = await this.#db
          .selectFrom('notices')
          .select('id')
          .where('user', '=', d.user)
          .where('email', '=', 1)
          .execute()
        due.push({
          user: d.user,
          ideas: ideas.map((r) => r.idea),
          notices: notices.map((r) => r.id),
          at,
          digest: true,
        })
      }
    }
    due.sort((a, b) => a.at - b.at)
    const emails: DueEmail[] = []
    for (const d of due.slice(0, limit)) {
      const email = await this.#composeEmail(d.user, d.ideas, d.digest, d.notices)
      if (email) {
        emails.push(email)
      }
    }
    return emails
  }

  /**
   * A person's email about these ideas, checked as it goes: nothing for
   * someone without an address or with email off, and for each idea only
   * what they can still see, didn't unsubscribe from (review requests
   * aside) and still want. What's dropped is cleared; null when nothing's left.
   */
  async #composeEmail(
    user: string,
    ideaIds: string[],
    digest: boolean,
    noticeIds: string[] = [],
  ): Promise<DueEmail | null> {
    // the notices still to be emailed (read or cleared since, they aren't)
    const noticeRows = noticeIds.length
      ? await this.#db
          .selectFrom('notices')
          .selectAll()
          .where('user', '=', user)
          .where('id', 'in', noticeIds)
          .where('email', '=', 1)
          .orderBy('at')
          .execute()
      : []
    if (ideaIds.length === 0) {
      ideaIds = ['-']
    }
    const pending = await this.#db
      .selectFrom('email_pending as p')
      .innerJoin('inbox_events as e', 'e.id', 'p.event')
      .select(['p.event', 'p.idea', 'p.reason', 'e.kind', 'e.actor', 'e.at', 'e.detail'])
      .where('p.user', '=', user)
      .where('p.idea', 'in', ideaIds)
      .orderBy('e.at')
      .execute()
    const allEvents = (
      await this.#db
        .selectFrom('email_pending')
        .select('event')
        .where('user', '=', user)
        .where('idea', 'in', ideaIds)
        .execute()
    ).map((r) => r.event)
    const person = await this.#db
      .selectFrom('users')
      .select(['id', 'handle', 'name', 'email', 'inactive'])
      .where('id', '=', user)
      .executeTakeFirst()
    const settings = await this.notificationSettings(user)
    const drop = async () => {
      if (allEvents.length > 0) {
        await this.#db.deleteFrom('email_pending').where('user', '=', user).where('event', 'in', allEvents).execute()
      }
      await this.#syncEmailQueue(this.#db, [user], ideaIds)
      if (noticeRows.length > 0) {
        await this.#db
          .updateTable('notices')
          .set({ email: 0 })
          .where(
            'id',
            'in',
            noticeRows.map((n) => n.id),
          )
          .execute()
      }
      return null
    }
    if (!person?.email || person.inactive === 1 || settings.email === 'off') {
      return drop()
    }
    const unsubscribed = new Set(
      (
        await this.#db
          .selectFrom('subscriptions')
          .select('idea')
          .where('user', '=', user)
          .where('idea', 'in', ideaIds)
          .where('state', '=', 'unsubscribed')
          .execute()
      ).map((r) => r.idea),
    )
    const rows = await this.#db.selectFrom('ideas').selectAll().where('id', 'in', ideaIds).execute()
    const listings = new Map((await this.#listings(rows.map(toIdea))).map((l) => [l.id, l]))
    const ideas: DueEmail['ideas'] = []
    for (const id of ideaIds) {
      const idea = listings.get(id)
      if (!idea || !(await this.permission(id, user)).view) {
        continue
      }
      const events = pending.filter(
        (p) =>
          p.idea === id &&
          (p.kind === 'requested' ||
            (!unsubscribed.has(id) &&
              settings.email === 'involved' &&
              (p.reason !== 'watching' || settings.emailWatching))),
      )
      if (events.length === 0) {
        continue
      }
      const reasons = events.map((e) => e.reason as InboxReason)
      ideas.push({
        idea,
        reason: reasons.reduce((a, b) => (INBOX_REASONS.indexOf(b) < INBOX_REASONS.indexOf(a) ? b : a)),
        events: events.slice(-EMAIL_EVENTS).map((e) => ({
          kind: e.kind as InboxEvent['kind'],
          actor: JSON.parse(e.actor) as ActorRef,
          at: Number(e.at),
          detail: JSON.parse(e.detail) as Record<string, unknown>,
        })),
        more: Math.max(0, events.length - EMAIL_EVENTS),
      })
    }
    // email of what you're involved in only: a choice changed since it was queued drops it
    const notices = settings.email === 'involved' ? [...(await this.#noticesShown(noticeRows)).values()] : []
    if (ideas.length === 0 && notices.length === 0) {
      return drop()
    }
    // newest first in a digest
    ideas.sort((a, b) => b.events.at(-1)!.at - a.events.at(-1)!.at)
    const named = [
      ...new Set(
        [...ideas.flatMap((i) => i.events.map((e) => e.actor.user)), ...notices.map((n) => n.notice.actor.user)].filter(
          Boolean,
        ),
      ),
    ]
    const people = Object.fromEntries((await this.users(named)).map((u) => [u.id, { handle: u.handle, name: u.name }]))
    return {
      to: { id: person.id, handle: person.handle, name: person.name, email: person.email },
      digest,
      ideas,
      notices,
      people,
      sent: { user, events: allEvents, notices: noticeRows.map((n) => n.id) },
    }
  }

  async emailSent(email: DueEmail): Promise<void> {
    const { user, events } = email.sent
    await this.#transaction(async (db) => {
      if (events.length > 0) {
        await db.deleteFrom('email_pending').where('user', '=', user).where('event', 'in', events).execute()
        await this.#syncEmailQueue(db, [user])
      }
      if (email.sent.notices.length > 0) {
        await db.updateTable('notices').set({ email: 0 }).where('id', 'in', email.sent.notices).execute()
      }
      if (email.digest) {
        await db.updateTable('notification_settings').set({ digest_at: this.#now() }).where('user', '=', user).execute()
      }
    })
  }

  async parkedUntil(kind: 'user' | 'team', handle: string, requester: string | null): Promise<number | null> {
    const row = await this.#db
      .selectFrom('handle_aliases')
      .select(['owner', 'created_at'])
      .where('kind', '=', kind)
      .where('handle', '=', handle.toLowerCase().replace(/^@/, ''))
      .executeTakeFirst()
    if (!row || row.owner === requester) {
      return null
    }
    const until = Number(row.created_at) + HANDLE_PARKED_MS
    return until > this.#now() ? until : null
  }

  async releaseHandle(kind: 'user' | 'team', handle: string, replacement: string): Promise<{ owner: string | null }> {
    const name = handle.toLowerCase().replace(/^@/, '')
    return this.#transaction(async (db) => {
      const holder =
        kind === 'team'
          ? await db.selectFrom('teams').select('id').where('handle', '=', name).executeTakeFirst()
          : await db.selectFrom('users').select('id').where('handle', '=', name).executeTakeFirst()
      if (holder && kind === 'team') {
        // renamed without an alias: the old handle is free, and leads nowhere
        await db.updateTable('teams').set({ handle: replacement }).where('id', '=', holder.id).execute()
      }
      const alias = await db
        .deleteFrom('handle_aliases')
        .where('kind', '=', kind)
        .where('handle', '=', name)
        .returning('owner')
        .executeTakeFirst()
      return { owner: holder?.id ?? alias?.owner ?? null }
    })
  }

  async members(kind: ContainerKind, id: string, options: MemberListOptions = {}): Promise<Page<Member>> {
    if (kind === 'team') {
      return this.#teamMembers(id, options)
    }
    const limit = pageSize(options.limit)
    const sort = options.sort ?? 'name'
    const desc = options.order === 'desc'
    const q = likeEscape((options.query ?? '').trim().toLowerCase())
    // the sort's key, then the handle, which is unique, so pages never overlap or skip
    const key =
      sort === 'joined'
        ? raw<string | number>`memberships.created_at`
        : sort === 'role'
          ? raw<string | number>`CASE memberships.role WHEN 'admin' THEN 0 WHEN 'maintainer' THEN 1 ELSE 2 END`
          : raw<string | number>`lower(users.name)`
    const direction = desc ? 'desc' : 'asc'
    let query = this.#db
      .selectFrom('memberships')
      .innerJoin('users', 'users.id', 'memberships.user')
      .select([
        'users.id',
        'users.handle',
        'users.name',
        'users.inactive',
        'memberships.role',
        'memberships.created_at',
      ])
      .select(key.as('sort_key'))
      .where('memberships.kind', '=', kind)
      .where('memberships.container', '=', id)
      .orderBy(key, direction)
      .orderBy('users.handle', direction)
      .limit(limit + 1)
    if (q) {
      query = query.where((eb) =>
        eb.or([eb('users.handle', 'like', `${q}%`), eb(eb.fn('lower', ['users.name']), 'like', `%${q}%`)]),
      )
    }
    const after = decodeCursor(options.cursor)
    if (after && after.length === 2) {
      const [k, h] = after
      const past = raw.raw(desc ? '<' : '>')
      query = query.where(raw<SqlBool>`(${key} ${past} ${k} OR (${key} = ${k} AND users.handle ${past} ${String(h)}))`)
    }
    const rows = await query.execute()
    const page = rows.slice(0, limit)
    const last = page.at(-1)
    return {
      items: page.map((r) => ({ user: toUser(r), role: r.role, joined: r.created_at, direct: r.role, through: [] })),
      next: rows.length > limit && last ? encodeCursor([last.sort_key as string | number, last.handle]) : null,
    }
  }

  /**
   * A team's members, however they're in it: each person once, with the highest role any way gives
   * them, the earliest they joined, their own membership's role, and the groups they're in it
   * through. Searched, sorted and paged as members() is.
   */
  async #teamMembers(team: string, options: MemberListOptions): Promise<Page<Member>> {
    const limit = pageSize(options.limit)
    const sort = options.sort ?? 'name'
    const desc = options.order === 'desc'
    const q = likeEscape((options.query ?? '').trim().toLowerCase())
    // each way in as a row (a group's at the lower of its role here and theirs in it), then per person
    // the best role (0 admin, 1 maintainer, 2 member), the earliest date and their own role
    const people = raw`
      SELECT p.user AS user, min(p.rank) AS rank, min(p.since) AS joined, max(p.direct) AS direct
      FROM (
        SELECT m.user AS user, ${roleOrder('m.role')} AS rank, m.created_at AS since, m.role AS direct
        FROM memberships m WHERE m.kind = 'team' AND m.container = ${team}
        UNION ALL
        SELECT gm.user, max(${roleOrder('tg.role')}, ${roleOrder('gm.role')}), max(tg.created_at, gm.created_at), NULL
        FROM team_groups tg JOIN memberships gm ON gm.kind = 'group' AND gm.container = tg."group"
        WHERE tg.team = ${team}
      ) p
      GROUP BY p.user`
    const key = sort === 'joined' ? raw`e.joined` : sort === 'role' ? raw`e.rank` : raw`lower(u.name)`
    const direction = raw.raw(desc ? 'DESC' : 'ASC')
    const filters = [raw`1 = 1`]
    if (q) {
      filters.push(raw`(u.handle LIKE ${`${q}%`} OR lower(u.name) LIKE ${`%${q}%`})`)
    }
    const after = decodeCursor(options.cursor)
    if (after && after.length === 2) {
      const [k, h] = after
      const past = raw.raw(desc ? '<' : '>')
      filters.push(raw`(${key} ${past} ${k} OR (${key} = ${k} AND u.handle ${past} ${String(h)}))`)
    }
    const { rows } = await raw<{
      id: string
      handle: string
      name: string
      inactive: number
      rank: number
      joined: number
      direct: Role | null
      sort_key: string | number
    }>`
      SELECT u.id, u.handle, u.name, u.inactive, e.rank, e.joined, e.direct, ${key} AS sort_key
      FROM (${people}) e JOIN users u ON u.id = e.user
      WHERE ${raw.join(filters, raw` AND `)}
      ORDER BY ${key} ${direction}, u.handle ${direction}
      LIMIT ${limit + 1}`.execute(this.#db)
    const page = rows.slice(0, limit)
    // the groups each is in it through, for this page only
    const through =
      page.length > 0
        ? await this.#db
            .selectFrom('team_groups as tg')
            .innerJoin('memberships as gm', (j) => j.onRef('gm.container', '=', 'tg.group').on('gm.kind', '=', 'group'))
            .innerJoin('groups as g', 'g.id', 'tg.group')
            .select(['gm.user', 'g.id', 'g.handle', 'g.name', 'tg.role as team_role', 'gm.role as group_role'])
            .where('tg.team', '=', team)
            .where(
              'gm.user',
              'in',
              page.map((r) => r.id),
            )
            .orderBy('g.handle')
            .execute()
        : []
    const ROLES: Role[] = ['admin', 'maintainer', 'member']
    const last = page.at(-1)
    return {
      items: page.map((r) => ({
        user: toUser(r),
        role: ROLES[r.rank]!,
        joined: r.joined,
        direct: r.direct,
        through: through
          .filter((t) => t.user === r.id)
          .map((t) => ({
            group: { id: t.id, handle: t.handle, name: t.name },
            role: lowerRole(t.team_role as Role, t.group_role as Role),
          })),
      })),
      next: rows.length > limit && last ? encodeCursor([last.sort_key, last.handle]) : null,
    }
  }

  async teamGroups(teamRef: string): Promise<Result<TeamGroup[]>> {
    const team = await this.team(teamRef)
    if (!team) {
      return fail('not_found', `no team ${teamRef}`)
    }
    const rows = await this.#db
      .selectFrom('team_groups as tg')
      .innerJoin('groups as g', 'g.id', 'tg.group')
      .leftJoin('users as u', 'u.id', 'tg.added_by')
      .select([
        'g.id',
        'g.handle',
        'g.name',
        'tg.role',
        'tg.created_at',
        'u.id as by_id',
        'u.handle as by_handle',
        'u.name as by_name',
        'u.inactive as by_inactive',
      ])
      .where('tg.team', '=', team.id)
      .orderBy('g.handle')
      .execute()
    return ok(
      await Promise.all(
        rows.map(async (r) => ({
          group: {
            id: r.id,
            handle: r.handle,
            name: r.name,
            members: Number((await Q.memberCount(this.#db, { kind: 'group', container: r.id }))[0]?.n ?? 0),
          },
          role: r.role as Exclude<Role, 'admin'>,
          leaving: await this.#leaving(team.id, r.id),
          addedBy: r.by_id
            ? toUser({ id: r.by_id, handle: r.by_handle!, name: r.by_name!, inactive: r.by_inactive! })
            : null,
          added: r.created_at,
        })),
      ),
    )
  }

  async groupRules(groupRef: string): Promise<Result<GroupRuleUse[]>> {
    const group = await this.group(groupRef)
    if (!group) {
      return fail('not_found', `no group ${groupRef}`)
    }
    // rules are stored as JSON on the team: the few that mention the group's ID, then read
    const teams = await this.#db
      .selectFrom('teams')
      .select(['id', 'handle', 'name', 'requirements'])
      .where('archived', '=', 0)
      .where('requirements', 'like', `%"${group.id}"%`)
      .orderBy('name')
      .execute()
    const uses = teams.flatMap((t) =>
      (JSON.parse(t.requirements) as TeamRequirements).groups
        .filter((rule) => rule.groups.includes(group.id))
        .map((rule) => ({ team: { id: t.id, handle: t.handle, name: t.name }, rule })),
    )
    const named = [...new Set(uses.flatMap((u) => u.rule.groups))]
    const groups = named.length
      ? await this.#db.selectFrom('groups').select(['id', 'handle', 'name']).where('id', 'in', named).execute()
      : []
    return ok(
      uses.map(({ team, rule }) => ({
        team,
        mode: rule.mode,
        request: rule.request,
        groups: rule.groups.map((id) => groups.find((g) => g.id === id) ?? { id, handle: id, name: 'A group' }),
      })),
    )
  }

  async groupTeams(groupRef: string): Promise<Result<GroupTeam[]>> {
    const group = await this.group(groupRef)
    if (!group) {
      return fail('not_found', `no group ${groupRef}`)
    }
    const rows = await this.#db
      .selectFrom('team_groups as tg')
      .innerJoin('teams as t', 't.id', 'tg.team')
      .select(['t.id', 't.handle', 't.name', 'tg.role', 'tg.created_at'])
      .where('tg.group', '=', group.id)
      .orderBy('t.handle')
      .execute()
    return ok(
      await Promise.all(
        rows.map(async (r) => ({
          team: { id: r.id, handle: r.handle, name: r.name },
          role: r.role as Exclude<Role, 'admin'>,
          added: r.created_at,
          leaving: await this.#leaving(r.id, group.id),
        })),
      ),
    )
  }

  /** How many of a group's members are in a team only through it: not themselves, nor through another of its groups. */
  async #leaving(team: string, group: string): Promise<number> {
    const { rows } = await raw<{ n: number }>`
      SELECT count(*) AS n FROM memberships gm
      WHERE gm.kind = 'group' AND gm.container = ${group}
        AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.kind = 'team' AND m.container = ${team} AND m.user = gm.user)
        AND NOT EXISTS (
          SELECT 1 FROM team_groups tg JOIN memberships other ON other.kind = 'group' AND other.container = tg."group"
          WHERE tg.team = ${team} AND tg."group" <> ${group} AND other.user = gm.user
        )`.execute(this.#db)
    return Number(rows[0]?.n ?? 0)
  }

  async addTeamGroup(
    actor: string,
    teamRef: string,
    groupRef: string,
    role: Exclude<Role, 'admin'> = 'member',
  ): Promise<Result<TeamGroup>> {
    const team = await this.team(teamRef)
    if (!team) {
      return fail('not_found', `no team ${teamRef}`)
    }
    if ((await this.#directRole('team', team.id, actor)) !== 'admin') {
      return fail('forbidden', 'only a team’s admins can add a group to it')
    }
    if ((role as Role) === 'admin' || !['member', 'maintainer'].includes(role)) {
      return fail('invalid', 'a group in a team is a member or a maintainer, never an admin: admins are added directly')
    }
    const group = await this.group(groupRef)
    if (!group || group.deleted) {
      return fail('not_found', `no group ${groupRef}`)
    }
    await this.#transaction(async (db) => {
      const already = await db
        .selectFrom('team_groups')
        .select('role')
        .where('team', '=', team.id)
        .where('group', '=', group.id)
        .executeTakeFirst()
      await db
        .insertInto('team_groups')
        .values({ team: team.id, group: group.id, role, added_by: actor, created_at: this.#now() })
        .onConflict((oc) => oc.columns(['team', 'group']).doUpdateSet({ role }))
        .execute()
      // newly in it: the group's admins hear (they didn't choose it), and the team's other admins
      if (!already) {
        await this.#notify(
          db,
          actor,
          'group-joined',
          { team, group, role },
          await this.#bothSides(db, team.id, group.id),
        )
      }
    })
    const added = (await this.teamGroups(team.id)) as { ok: true; value: TeamGroup[] }
    return ok(added.value.find((g) => g.group.id === group.id)!)
  }

  async removeTeamGroup(actor: string, teamRef: string, groupRef: string): Promise<Result<null>> {
    const team = await this.team(teamRef)
    if (!team) {
      return fail('not_found', `no team ${teamRef}`)
    }
    const group = await this.group(groupRef)
    if (!group) {
      return fail('not_found', `no group ${groupRef}`)
    }
    // the team's admins take it out; the group's admins take their group out (it leaves)
    const teamAdmin = (await this.#directRole('team', team.id, actor)) === 'admin'
    const groupAdmin = (await this.#directRole('group', group.id, actor)) === 'admin'
    if (!teamAdmin && !groupAdmin) {
      return fail('forbidden', 'only the team’s admins, or the group’s, can take a group out of a team')
    }
    await this.#transaction(async (db) => {
      const was = await db
        .selectFrom('team_groups')
        .select('role')
        .where('team', '=', team.id)
        .where('group', '=', group.id)
        .executeTakeFirst()
      await db.deleteFrom('team_groups').where('team', '=', team.id).where('group', '=', group.id).execute()
      // it was in it: the admins of the other side hear, and the other admins of this one
      if (was) {
        await this.#notify(db, actor, 'group-left', { team, group }, await this.#bothSides(db, team.id, group.id))
      }
    })
    return ok(null)
  }

  async #admins(kind: ContainerKind, container: string): Promise<number> {
    const row = await this.#db
      .selectFrom('memberships')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('kind', '=', kind)
      .where('container', '=', container)
      .where('role', '=', 'admin')
      .executeTakeFirstOrThrow()
    return Number(row.n)
  }

  async memberships(user: string): Promise<Memberships> {
    const [teams, through, groups, requested] = await Promise.all([
      this.#db
        .selectFrom('memberships as m')
        .innerJoin('teams as t', 't.id', 'm.container')
        .leftJoin('watches as w', (j) => j.onRef('w.team', '=', 't.id').on('w.user', '=', user))
        .select(['t.id', 't.handle', 't.name', 't.archived', 'm.role', 'w.level'])
        .where('m.kind', '=', 'team')
        .where('m.user', '=', user)
        .orderBy('t.handle')
        .execute(),
      // the teams their groups are in
      this.#db
        .selectFrom('team_groups as tg')
        .innerJoin('memberships as gm', (j) => j.onRef('gm.container', '=', 'tg.group').on('gm.kind', '=', 'group'))
        .innerJoin('teams as t', 't.id', 'tg.team')
        .leftJoin('watches as w', (j) => j.onRef('w.team', '=', 't.id').on('w.user', '=', user))
        .select([
          't.id',
          't.handle',
          't.name',
          't.archived',
          'tg.role as team_role',
          'gm.role as group_role',
          'w.level',
        ])
        .where('gm.user', '=', user)
        .execute(),
      this.#db
        .selectFrom('memberships as m')
        .innerJoin('groups as g', 'g.id', 'm.container')
        .select(['g.id', 'g.handle', 'g.name', 'm.role'])
        .where('m.kind', '=', 'group')
        .where('m.user', '=', user)
        .where('g.deleted_at', 'is', null)
        .orderBy('g.handle')
        .execute(),
      this.#db.selectFrom('join_requests').select(['kind', 'container']).where('user', '=', user).execute(),
    ])
    // each team once: its role the highest of theirs and each group's, and whether they're in it themselves
    const byTeam = new Map<string, Memberships['teams'][number]>()
    for (const t of teams) {
      byTeam.set(t.id, {
        id: t.id,
        handle: t.handle,
        name: t.name,
        archived: t.archived === 1,
        role: t.role,
        direct: t.role,
        watch: (t.level as WatchLevel | null) ?? 'participating',
      })
    }
    for (const t of through) {
      const role = lowerRole(t.team_role as Role, t.group_role as Role)
      const known = byTeam.get(t.id)
      if (known) {
        known.role = higherRole(known.role, role)!
      } else {
        byTeam.set(t.id, {
          id: t.id,
          handle: t.handle,
          name: t.name,
          archived: t.archived === 1,
          role,
          direct: null,
          watch: (t.level as WatchLevel | null) ?? 'participating',
        })
      }
    }
    // every team watched above participating, member or not: anyone can watch a team
    const watching = await this.#db
      .selectFrom('watches as w')
      .innerJoin('teams as t', 't.id', 'w.team')
      .select(['t.id', 't.handle', 't.name', 'w.level'])
      .where('w.user', '=', user)
      .where('t.archived', '=', 0)
      .orderBy('t.name')
      .execute()
    return {
      teams: [...byTeam.values()].toSorted((a, b) => (a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0)),
      watching: watching.map((w) => ({ id: w.id, handle: w.handle, name: w.name, level: w.level as WatchLevel })),
      groups: groups.map((g) => ({ id: g.id, handle: g.handle, name: g.name, role: g.role })),
      requested: requested.map((r) => ({ kind: r.kind, id: r.container })),
    }
  }

  /**
   * Someone's role in a team or group, for what they may do: their own, or for a team the highest
   * of it and what each of their groups in the team gives them (never admin: Groups in teams).
   */
  async #role(kind: ContainerKind, container: string, user: string): Promise<Role | null> {
    const direct = await this.#directRole(kind, container, user)
    if (kind !== 'team' || direct === 'admin') {
      return direct
    }
    let role: Role | null = direct
    for (const path of await Q.groupRoles(this.#db, { team: container, user })) {
      role = higherRole(role, lowerRole(path.team_role as Role, path.group_role as Role))
    }
    return role
  }

  /** Their own membership's role, for changing memberships: groups don't count. */
  async #directRole(kind: ContainerKind, container: string, user: string): Promise<Role | null> {
    const row = (await Q.role(this.#db, { kind, container, user }))[0]
    return (row?.role as Role | undefined) ?? null
  }

  async #resolve(kind: ContainerKind, id: string): Promise<Container | null> {
    return this.#container(kind, id)
  }

  async addMember(
    actor: string,
    kind: ContainerKind,
    id: string,
    user: string,
    role: Role = 'member',
  ): Promise<Result<Member>> {
    const container = await this.#resolve(kind, id)
    if (!container) {
      return fail('not_found', `no ${kind} ${id}`)
    }
    const mine = await this.#role(kind, container.id, actor)
    if (mine !== 'admin' && mine !== 'maintainer') {
      return fail('forbidden', `only a ${kind}’s maintainers and admins can add members`)
    }
    if (role !== 'member' && mine !== 'admin') {
      return fail('forbidden', `only a ${kind}’s admins can give roles`)
    }
    const person = await this.user(user)
    if (!person) {
      return fail('not_found', `no user ${user}`)
    }
    if (person.inactive) {
      return fail('invalid', `${person.handle} is inactive`)
    }
    // someone already in it: this changes their role, which only an admin can,
    // and never leaves it without an admin
    const theirs = await this.#directRole(kind, container.id, person.id)
    if (theirs && theirs !== role) {
      if (mine !== 'admin') {
        return fail('forbidden', `only a ${kind}’s admins can change roles`)
      }
      if (theirs === 'admin' && (await this.#admins(kind, container.id)) <= 1) {
        return fail('invalid', `a ${kind} needs at least one admin; make someone else an admin first`)
      }
    }
    await this.#transaction(async (db) => {
      await db
        .insertInto('memberships')
        .values({ kind, container: container.id, user, role, created_at: this.#now() })
        .onConflict((oc) => oc.columns(['kind', 'container', 'user']).doUpdateSet({ role }))
        .execute()
      // added by someone else (not a role changed): they hear of it
      if (!theirs) {
        await this.#notify(
          db,
          actor,
          'added',
          { [kind]: { id: container.id, name: container.name }, role },
          new Map([[person.id, 'you' as const]]),
        )
      }
      await db
        .deleteFrom('join_requests')
        .where('kind', '=', kind)
        .where('container', '=', container.id)
        .where('user', '=', user)
        .execute()
    })
    // when they joined: a role change keeps the day they first did
    const joined = await this.#db
      .selectFrom('memberships')
      .select('created_at')
      .where('kind', '=', kind)
      .where('container', '=', container.id)
      .where('user', '=', user)
      .executeTakeFirstOrThrow()
    const effective = (await this.#role(kind, container.id, person.id)) ?? role
    return ok({ user: person, role: effective, joined: joined.created_at, direct: role, through: [] })
  }

  async removeMember(actor: string, kind: ContainerKind, id: string, user: string): Promise<Result<null>> {
    const container = await this.#resolve(kind, id)
    if (!container) {
      return fail('not_found', `no ${kind} ${id}`)
    }
    const mine = await this.#role(kind, container.id, actor)
    const theirs = await this.#directRole(kind, container.id, user)
    const leaving = actor === user
    if (!theirs) {
      if (leaving && kind === 'team' && mine) {
        return fail(
          'invalid',
          `you're in ${container.handle} through a group: leave the group, or ask one of the team's admins to take the group out`,
        )
      }
      return ok(null)
    }
    if (
      !leaving &&
      (mine === null || mine === 'member' || RANK[mine] < RANK[theirs] || (theirs === 'admin' && mine !== 'admin'))
    ) {
      return fail('forbidden', `you can’t remove a ${theirs} from this ${kind}`)
    }
    return this.#transaction(async (db) => {
      if (theirs === 'admin') {
        const admins = await db
          .selectFrom('memberships')
          .select((eb) => eb.fn.countAll<number>().as('n'))
          .where('kind', '=', kind)
          .where('container', '=', container.id)
          .where('role', '=', 'admin')
          .executeTakeFirstOrThrow()
        if (Number(admins.n) <= 1) {
          return fail<null>('invalid', `a ${kind} needs at least one admin; make someone else an admin first`)
        }
      }
      await db
        .deleteFrom('memberships')
        .where('kind', '=', kind)
        .where('container', '=', container.id)
        .where('user', '=', user)
        .execute()
      // taken out by someone else (not leaving): they hear of it
      if (!leaving) {
        await this.#notify(
          db,
          actor,
          'removed',
          { [kind]: { id: container.id, name: container.name } },
          new Map([[user, 'you' as const]]),
        )
      }
      return ok(null)
    })
  }

  async requestToJoin(actor: string, kind: ContainerKind, id: string): Promise<Result<{ requested: boolean }>> {
    const container = await this.#resolve(kind, id)
    if (!container) {
      return fail('not_found', `no ${kind} ${id}`)
    }
    // someone in a team through a group may still ask to join it themselves
    if (await this.#directRole(kind, container.id, actor)) {
      return ok({ requested: false })
    }
    await this.#db
      .insertInto('join_requests')
      .values({ kind, container: container.id, user: actor, created_at: this.#now() })
      .onConflict((oc) => oc.columns(['kind', 'container', 'user']).doNothing())
      .execute()
    return ok({ requested: true })
  }

  async joinRequests(actor: string, kind: ContainerKind, id: string): Promise<Result<User[]>> {
    const container = await this.#resolve(kind, id)
    if (!container) {
      return fail('not_found', `no ${kind} ${id}`)
    }
    const mine = await this.#role(kind, container.id, actor)
    if (mine !== 'admin' && mine !== 'maintainer') {
      return fail('forbidden', `only a ${kind}’s maintainers and admins see its join requests`)
    }
    const rows = await this.#db
      .selectFrom('join_requests')
      .innerJoin('users', 'users.id', 'join_requests.user')
      .select(['users.id', 'users.handle', 'users.name', 'users.inactive'])
      .where('join_requests.kind', '=', kind)
      .where('join_requests.container', '=', container.id)
      .orderBy('join_requests.created_at')
      .orderBy('users.handle')
      .execute()
    return ok(rows.map(toUser))
  }

  async decide(actor: string, kind: ContainerKind, id: string, user: string, approve: boolean): Promise<Result<null>> {
    const container = await this.#resolve(kind, id)
    if (!container) {
      return fail('not_found', `no ${kind} ${id}`)
    }
    const mine = await this.#role(kind, container.id, actor)
    if (mine !== 'admin' && mine !== 'maintainer') {
      return fail('forbidden', `only a ${kind}’s maintainers and admins can approve requests`)
    }
    const request = await this.#db
      .selectFrom('join_requests')
      .select('user')
      .where('kind', '=', kind)
      .where('container', '=', container.id)
      .where('user', '=', user)
      .executeTakeFirst()
    if (!request) {
      return fail('not_found', `${user} hasn't asked to join`)
    }
    if (approve) {
      const added = await this.addMember(actor, kind, container.id, user)
      return added.ok ? ok(null) : added
    }
    await this.#db
      .deleteFrom('join_requests')
      .where('kind', '=', kind)
      .where('container', '=', container.id)
      .where('user', '=', user)
      .execute()
    return ok(null)
  }

  // --- ideas: the index, access and lists -------------------------------------------------

  async canCreateIdea(
    actor: string,
    teamId: string | null,
    token?: string | null,
  ): Promise<Result<{ team: string | null }>> {
    const user = await this.user(actor)
    if (!user) {
      return fail('forbidden', 'unknown user')
    }
    if (user.inactive) {
      return fail('forbidden', 'inactive users can’t create ideas')
    }
    const grant = token ? await this.tokenGrant(token) : null
    if (token && (!grant || grant.user !== actor)) {
      return fail('forbidden', 'this token was revoked')
    }
    if (grant?.readOnly) {
      return fail('forbidden', 'this token is read only')
    }
    if (teamId === null) {
      return grant?.limits && !grant.limits.noTeam
        ? fail('forbidden', 'this token can only create ideas in the teams it was given')
        : ok({ team: null })
    }
    const team = await this.team(teamId)
    if (!team) {
      return fail('not_found', `no team ${teamId}`)
    }
    if (grant?.limits && !grant.limits.teams.includes(team.id)) {
      return fail('forbidden', `this token wasn't given team ${team.handle}`)
    }
    if (team.archived) {
      return fail('forbidden', `${team.handle} is archived`)
    }
    if (team.createPolicy === 'anyone') {
      return ok({ team: team.id })
    }
    const role = await this.#role('team', team.id, actor)
    if (team.createPolicy === 'members' && role) {
      return ok({ team: team.id })
    }
    if (role === 'admin' || role === 'maintainer') {
      return ok({ team: team.id })
    }
    return fail(
      'forbidden',
      team.createPolicy === 'members'
        ? `only members of ${team.handle} can create ideas in it`
        : `only maintainers and admins of ${team.handle} can create ideas in it`,
    )
  }

  async registerIdea(row: Omit<IdeaRow, 'number' | 'openComments' | 'approvers'>): Promise<IdeaPlace> {
    return (await this.registerIdeas([row]))[0]!
  }

  async registerIdeas(rows: Array<Omit<IdeaRow, 'number' | 'openComments' | 'approvers'>>): Promise<IdeaPlace[]> {
    // what places are called, read once for the batch: a team's ideas are found under its handle, someone's own under theirs
    const teams = new Map<string, Awaited<ReturnType<SqlDirectory['team']>>>()
    const owners = new Map<string, string>()
    for (const row of rows) {
      if (row.team && !teams.has(row.team)) {
        teams.set(row.team, await this.team(row.team))
      }
      if (!row.team && !owners.has(row.owner)) {
        owners.set(row.owner, `@${(await this.user(row.owner))?.handle ?? row.owner}`)
      }
    }
    const added: Array<{ id: string; title: string }> = []
    const places = await this.#transaction(async (db) => {
      added.length = 0
      const places: IdeaPlace[] = []
      for (const row of rows) {
        const team = row.team ? (teams.get(row.team) ?? null) : null
        const placeName = team ? team.handle : owners.get(row.owner)!
        const registered = await db.selectFrom('ideas').select('number').where('id', '=', row.id).executeTakeFirst()
        if (registered) {
          places.push({ id: row.id, place: placeName, number: Number(registered.number) }) // a retry
          continue
        }
        const place = placeKey(team?.id ?? null, row.owner)
        const number = await nextNumber(db, place)
        await db
          .insertInto('ideas')
          .values({
            id: row.id,
            title: row.title,
            team: team?.id ?? null,
            owner: row.owner,
            status: row.status,
            latest: row.latest,
            created_at: row.createdAt,
            updated_at: row.updatedAt,
            place,
            number,
            description: row.description,
            open_comments: 0,
            approvers: '[]',
          })
          .execute()
        added.push({ id: row.id, title: row.title })
        if (team) {
          for (const grant of grantsFromDefaults(team)) {
            await insertGrant(db, row.id, grant, this.#now())
          }
        }
        places.push({ id: row.id, place: placeName, number })
      }
      return places
    })
    // the search index is another actor's: told once these are in
    await this.#search.index(added)
    return places
  }

  async reindexSearch(): Promise<number> {
    // the least recently updated first, so the most recently updated end up the newest in the index, as they were
    let sent = 0
    let after: { at: number; id: string } | null = null
    for (;;) {
      let page = this.#db
        .selectFrom('ideas')
        .select(['id', 'title', 'updated_at'])
        .orderBy('updated_at')
        .orderBy('id')
        .limit(500)
      if (after) {
        const { at, id } = after
        page = page.where((eb) =>
          eb.or([eb('updated_at', '>', at), eb.and([eb('updated_at', '=', at), eb('id', '>', id)])]),
        )
      }
      const rows = await page.execute()
      if (rows.length === 0) {
        return sent
      }
      await this.#search.index(rows.map((r) => ({ id: r.id, title: r.title })))
      sent += rows.length
      const last = rows.at(-1)!
      after = { at: Number(last.updated_at), id: last.id }
    }
  }

  /** Applies index updates: several (a queue's worth) in one transaction, each on its own should that fail. */
  async updateIdea(input: IndexUpdate | IndexUpdate[]): Promise<void> {
    const rows = Array.isArray(input) ? input : [input]
    const apply = async (some: IndexUpdate[]) => {
      const changed: Array<{ id: string; title: string }> = []
      await this.#transaction(async (db) => {
        changed.length = 0
        for (const row of some) {
          // never move updated_at backwards: coalesced updates can arrive out of order
          const updated = await db
            .updateTable('ideas')
            .set({
              title: row.title,
              status: row.status,
              latest: row.latest,
              updated_at: row.updatedAt,
              description: row.description,
              open_comments: row.openComments,
              approvers: JSON.stringify(row.approvers),
            })
            .where('id', '=', row.id)
            .where('updated_at', '<=', row.updatedAt)
            .returning('id')
            .execute()
          if (updated.length > 0) {
            changed.push({ id: row.id, title: row.title })
          }
        }
      })
      // the search index is another actor's: told once these are in, so its newest are the most recently updated
      await this.#search.index(changed)
    }
    if (rows.length === 0) {
      return
    }
    try {
      await apply(rows)
    } catch (error) {
      if (rows.length === 1) {
        throw error
      }
      const failed: unknown[] = []
      for (const row of rows) {
        await apply([row]).catch((e: unknown) => failed.push(e))
      }
      if (failed.length > 0) {
        throw failed[0]
      }
    }
  }

  async idea(id: string): Promise<IdeaRow | null> {
    const row = (await Q.idea(this.#db, { id }))[0]
    return row ? toIdea(row) : null
  }

  async placeOf(id: string): Promise<IdeaPlace | null> {
    const row = await this.idea(id)
    if (!row) {
      return null
    }
    const place = row.team ? (await this.team(row.team))?.handle : `@${(await this.user(row.owner))?.handle}`
    return place ? { id: row.id, place, number: row.number } : null
  }

  async ideaPage(id: string, user: string, token?: string | null): Promise<IdeaPage | null> {
    const access = await this.ideaFor(id, user, token)
    if (!access) {
      return null
    }
    if (!access.permission.view) {
      return { access, grants: [], team: null, subscription: { subscribed: false, reason: null } }
    }
    const [grants, team, subscription] = await Promise.all([
      this.grants(id),
      access.team ? this.team(access.team) : null,
      this.subscription(user, id),
    ])
    return { access, grants, team, subscription }
  }

  async ideaFor(id: string, user: string, token?: string | null): Promise<IdeaAccess | null> {
    const [row, place, permission] = await Promise.all([
      this.idea(id),
      this.placeOf(id),
      this.permission(id, user, token),
    ])
    return row && place ? { permission, team: row.team, place } : null
  }

  async findIdeaFor(place: string, number: number, user: string, token?: string | null): Promise<IdeaPlace | null> {
    const found = await this.findIdea(place, number)
    return found && (await this.permission(found.id, user, token)).view ? found : null
  }

  async findIdea(place: string, number: number): Promise<IdeaPlace | null> {
    const key = place.startsWith('@')
      ? await this.user(place.slice(1)).then((u) => (u ? placeKey(null, u.id) : null))
      : await this.team(place).then((t) => (t ? placeKey(t.id, '') : null))
    if (!key) {
      return null
    }
    const here = await this.#db
      .selectFrom('ideas')
      .select('id')
      .where('place', '=', key)
      .where('number', '=', number)
      .executeTakeFirst()
    const moved = here
      ? null
      : await this.#db
          .selectFrom('idea_aliases')
          .select('idea')
          .where('place', '=', key)
          .where('number', '=', number)
          .executeTakeFirst()
    const id = here?.id ?? moved?.idea
    return id ? this.placeOf(id) : null
  }

  // --- tokens -------------------------------------------------------------------

  async createTokenGrant(actor: string, input: TokenGrantInput): Promise<Result<TokenGrant>> {
    const user = await this.user(actor)
    if (!user || user.inactive) {
      return fail('forbidden', 'unknown or inactive user')
    }
    if (!['me', 'bot-for-me', 'bot'].includes(input.purpose)) {
      return fail('invalid', 'a token’s purpose is me, bot-for-me or bot')
    }
    const bot = input.purpose === 'me' ? null : (input.bot ?? '')
    if (bot !== null && !BOT_NAME.test(bot)) {
      return fail('invalid', 'a bot token needs a bot name: lowercase letters, digits and dashes')
    }
    let targets: Array<{ kind: 'team' | 'idea' | 'no_team'; target: string }> = []
    if (input.limits) {
      for (const ref of input.limits.teams ?? []) {
        const team = await this.team(ref)
        if (!team) {
          return fail('not_found', `no team ${ref}`)
        }
        targets.push({ kind: 'team', target: team.id })
      }
      for (const id of input.limits.ideas ?? []) {
        if (!(await this.permission(id, actor)).view) {
          return fail('not_found', `no idea ${id} that you can see`)
        }
        targets.push({ kind: 'idea', target: id })
      }
      if (input.limits.noTeam) {
        targets.push({ kind: 'no_team', target: '' })
      }
      if (targets.length === 0) {
        return fail('invalid', 'a limited token needs at least one team, idea, or ideas outside teams')
      }
      targets = [...new Map(targets.map((t) => [`${t.kind}:${t.target}`, t])).values()]
    }
    const id = newId('tg')
    const now = this.#now()
    await this.#transaction(async (db) => {
      await db
        .insertInto('token_grants')
        .values({
          id,
          user: actor,
          purpose: input.purpose,
          bot,
          read_only: input.readOnly ? 1 : 0,
          limited: input.limits ? 1 : 0,
          created_at: now,
          revoked_at: null,
        })
        .execute()
      if (targets.length > 0) {
        await db
          .insertInto('token_grant_targets')
          .values(targets.map((t) => ({ token_grant: id, ...t })))
          .execute()
      }
    })
    return ok((await this.tokenGrant(id))!)
  }

  async tokenGrant(id: string): Promise<TokenGrant | null> {
    const row = await this.#db
      .selectFrom('token_grants')
      .selectAll()
      .where('id', '=', id)
      .where('revoked_at', 'is', null)
      .executeTakeFirst()
    if (!row) {
      return null
    }
    const targets =
      row.limited === 1
        ? await this.#db.selectFrom('token_grant_targets').selectAll().where('token_grant', '=', id).execute()
        : []
    return {
      id: row.id,
      user: row.user,
      purpose: row.purpose as TokenGrant['purpose'],
      bot: row.bot,
      readOnly: row.read_only === 1,
      limits:
        row.limited === 1
          ? {
              teams: targets.filter((t) => t.kind === 'team').map((t) => t.target),
              ideas: targets.filter((t) => t.kind === 'idea').map((t) => t.target),
              noTeam: targets.some((t) => t.kind === 'no_team'),
            }
          : null,
      createdAt: Number(row.created_at),
    }
  }

  async revokeTokenGrant(actor: string, id: string): Promise<Result<null>> {
    const revoked = await this.#db
      .updateTable('token_grants')
      .set({ revoked_at: this.#now() })
      .where('id', '=', id)
      .where('user', '=', actor)
      .where('revoked_at', 'is', null)
      .returning('id')
      .execute()
    return revoked.length > 0 ? ok(null) : fail('not_found', `no token grant ${id} of yours`)
  }

  async permission(ideaId: string, user: string, token?: string | null): Promise<Permission> {
    const none: Permission = { view: false, edit: false, share: false, owner: false }
    const idea = (await Q.ideaOwner(this.#db, { id: ideaId }))[0]
    if (!idea) {
      return none
    }
    const base = await this.#basePermission(ideaId, idea, user)
    if (!token || !base.view) {
      return base
    }
    // a token's grant only narrows what its owner can do
    const grant = await this.tokenGrant(token)
    if (!grant || grant.user !== user) {
      return none
    }
    const reaches =
      !grant.limits ||
      (idea.team !== null && grant.limits.teams.includes(idea.team)) ||
      (idea.team === null && grant.limits.noTeam) ||
      grant.limits.ideas.includes(ideaId)
    if (!reaches) {
      return none
    }
    return {
      view: true,
      edit: base.edit && !grant.readOnly,
      share: base.share && !grant.readOnly && !grant.limits,
      owner: base.owner,
    }
  }

  async #basePermission(
    ideaId: string,
    idea: { owner: string; team: string | null },
    user: string,
  ): Promise<Permission> {
    if (idea.owner === user) {
      return { view: true, edit: true, share: true, owner: true }
    }
    const rows = await Q.grantsFor(this.#db, { idea: ideaId, user })
    const teamAdmin = idea.team !== null && (await this.#role('team', idea.team, user)) === 'admin'
    return {
      view: rows.length > 0 || teamAdmin,
      edit: rows.some((r) => r.can_edit === 1),
      // a team's admins can always share its ideas, so access can be fixed when an owner is away
      share: rows.some((r) => r.can_share === 1) || teamAdmin,
      owner: false,
    }
  }

  async grants(ideaId: string): Promise<Grant[]> {
    const rows = await Q.grants(this.#db, { idea: ideaId })
    return rows.map((r) => ({
      subject: toSubject(r.kind, r.subject),
      edit: r.can_edit === 1,
      share: r.can_share === 1,
      reviewer: r.reviewer === 1,
      // only on a review request
      ...(r.reviewer === 1 && r.asked_at !== null ? { asked: { at: Number(r.asked_at), by: r.asked_by } } : {}),
    }))
  }

  /** A grant subject by ID, whether it was named by ID or by handle. */
  async #subject(named: GrantSubject): Promise<Result<GrantSubject>> {
    if (named.kind === 'everyone') {
      return ok(named)
    }
    const found =
      named.kind === 'user'
        ? await this.user(named.id)
        : named.kind === 'group'
          ? await this.group(named.id)
          : await this.team(named.id)
    return found ? ok({ kind: named.kind, id: found.id }) : fail('not_found', `no ${named.kind} ${named.id}`)
  }

  async setGrant(
    actor: string,
    ideaId: string,
    named: GrantSubject,
    access: { edit: boolean; share: boolean } | null,
  ): Promise<Result<Grant[]>> {
    const idea = await this.idea(ideaId)
    if (!idea) {
      return fail('not_found', `no idea ${ideaId}`)
    }
    if (!(await this.permission(ideaId, actor)).share) {
      return fail('forbidden', 'you need share access to change who can see this idea')
    }
    const found = await this.#subject(named)
    if (!found.ok) {
      return found
    }
    const subject = found.value
    if (subject.kind === 'user' && subject.id === idea.owner) {
      return fail('invalid', 'the owner always has full access')
    }
    if (subject.kind === 'everyone' && access && (access.edit || access.share)) {
      return fail('invalid', 'everyone can only be given view access')
    }
    const id = subject.kind === 'everyone' ? '*' : subject.id
    if (access) {
      await insertGrant(
        this.#db,
        ideaId,
        { kind: subject.kind, subject: id, edit: access.edit, share: access.share },
        this.#now(),
        true,
      )
    } else {
      await this.#db
        .deleteFrom('grants')
        .where('idea', '=', ideaId)
        .where('kind', '=', subject.kind)
        .where('subject', '=', id)
        .execute()
    }
    return ok(await this.grants(ideaId))
  }

  async setReviewer(actor: string, ideaId: string, named: GrantSubject, reviewer: boolean): Promise<Result<Grant[]>> {
    const idea = await this.idea(ideaId)
    if (!idea) {
      return fail('not_found', `no idea ${ideaId}`)
    }
    if (!(await this.permission(ideaId, actor)).share) {
      return fail('forbidden', 'you need share access to ask for reviews')
    }
    if (named.kind !== 'user' && named.kind !== 'group') {
      return fail('invalid', 'a reviewer is a person or a group')
    }
    const found = await this.#subject(named)
    if (!found.ok) {
      return found
    }
    const subject = found.value as { kind: 'user' | 'group'; id: string }
    if (subject.kind === 'user' && subject.id === idea.owner) {
      return fail('invalid', "the owner can't review their own idea")
    }
    if (subject.kind === 'group' && (await this.group(subject.id))?.deleted) {
      return fail('invalid', `${named.id} is deleted`)
    }
    if (reviewer) {
      const before = await this.#db
        .selectFrom('grants')
        .select('reviewer')
        .where('idea', '=', ideaId)
        .where('kind', '=', subject.kind)
        .where('subject', '=', subject.id)
        .executeTakeFirst()
      // asking gives view access; access they already have stays as it is
      await this.#db
        .insertInto('grants')
        .values({
          idea: ideaId,
          kind: subject.kind,
          subject: subject.id,
          can_edit: 0,
          can_share: 0,
          reviewer: 1,
          created_at: this.#now(),
          asked_at: this.#now(),
          asked_by: actor,
        })
        .onConflict((oc) =>
          oc
            .columns(['idea', 'kind', 'subject'])
            // asked again: when they were first asked, and by whom, stands
            .doUpdateSet(
              before?.reviewer === 1 ? { reviewer: 1 } : { reviewer: 1, asked_at: this.#now(), asked_by: actor },
            ),
        )
        .execute()
      if (before?.reviewer !== 1) {
        await this.#notifyRequest(ideaId, subject, { user: actor, bot: null, purpose: 'me' })
      }
    } else {
      // taken off the reviewers, they keep their access
      await this.#db
        .updateTable('grants')
        .set({ reviewer: 0, asked_at: null, asked_by: null })
        .where('idea', '=', ideaId)
        .where('kind', '=', subject.kind)
        .where('subject', '=', subject.id)
        .execute()
    }
    return ok(await this.grants(ideaId))
  }

  async previewMove(
    actor: string,
    ideaId: string,
    to: string | null,
    adjustments: MoveAdjustments = {},
  ): Promise<Result<MovePreview>> {
    const idea = await this.idea(ideaId)
    if (!idea || !(await this.permission(ideaId, actor)).view) {
      return fail('not_found', `no idea ${ideaId}`)
    }
    if (!(await this.permission(ideaId, actor)).share) {
      return fail('forbidden', 'moving an idea changes who can see it, so it needs share access')
    }
    const target = to === null ? null : await this.team(to)
    if (to !== null && !target) {
      return fail('not_found', `no team ${to}`)
    }
    const allowed = await this.canCreateIdea(actor, target?.id ?? null)
    if (!allowed.ok) {
      return allowed
    }
    const resolved: Required<MoveAdjustments> = { keep: [], skip: [] }
    for (const which of ['keep', 'skip'] as const) {
      for (const named of adjustments[which] ?? []) {
        const found = await this.#subject(named)
        if (!found.ok) {
          return found
        }
        resolved[which].push(found.value)
      }
    }
    const now = await this.grants(ideaId)
    const after = moveGrants(now, idea.team, target, resolved)
    const [before, later] = await Promise.all([
      this.#viewers(idea.owner, idea.team, now),
      this.#viewers(idea.owner, target?.id ?? null, after),
    ])
    return ok({
      from: idea.team,
      to: target?.id ?? null,
      grants: { now, after },
      losing: await this.#difference(before, later),
      gaining: await this.#difference(later, before),
    })
  }

  async moveIdea(
    actor: string,
    ideaId: string,
    to: string | null,
    adjustments: MoveAdjustments = {},
  ): Promise<Result<MovePreview>> {
    const preview = await this.previewMove(actor, ideaId, to, adjustments)
    if (!preview.ok) {
      return preview
    }
    const { after } = preview.value.grants
    await this.#transaction(async (db) => {
      const was = await db
        .selectFrom('ideas')
        .select(['place', 'number', 'owner'])
        .where('id', '=', ideaId)
        .executeTakeFirstOrThrow()
      const place = placeKey(preview.value.to, was.owner)
      if (place !== was.place) {
        // its old address keeps finding it, and its new place gives it the next number there
        await db.insertInto('idea_aliases').values({ place: was.place, number: was.number, idea: ideaId }).execute()
        await db
          .updateTable('ideas')
          .set({ team: preview.value.to, place, number: await nextNumber(db, place) })
          .where('id', '=', ideaId)
          .execute()
      }
      await db.deleteFrom('grants').where('idea', '=', ideaId).execute()
      const now = this.#now()
      for (const g of after) {
        await insertGrant(
          db,
          ideaId,
          {
            kind: g.subject.kind,
            subject: g.subject.kind === 'everyone' ? '*' : g.subject.id,
            edit: g.edit,
            share: g.share,
            reviewer: g.reviewer,
          },
          now,
        )
      }
    })
    // moved into a team while in review: its rules' groups are asked, as if it had just gone out
    const status = (await this.idea(ideaId))?.status
    if (to && (status === 'requesting-review' || status === 'changes-in-progress')) {
      await this.requestRuleGroups(ideaId)
    }
    return preview
  }

  /** Everyone who can view an idea with these grants: user IDs, or 'everyone'. */
  async #viewers(owner: string, team: string | null, grants: Grant[]): Promise<Set<string> | 'everyone'> {
    if (grants.some((g) => g.subject.kind === 'everyone')) {
      return 'everyone'
    }
    const users = new Set<string>([owner])
    const containers: Array<{ kind: ContainerKind; id: string }> = []
    for (const g of grants) {
      if (g.subject.kind === 'user') {
        users.add(g.subject.id)
      } else if (g.subject.kind === 'group' || g.subject.kind === 'team') {
        containers.push({ kind: g.subject.kind, id: g.subject.id })
      }
    }
    for (const c of containers) {
      for (const r of await this.#db
        .selectFrom('memberships')
        .select('user')
        .where('kind', '=', c.kind)
        .where('container', '=', c.id)
        .execute()) {
        users.add(r.user)
      }
      if (c.kind === 'team') {
        for (const r of await this.#db
          .selectFrom('team_groups as tg')
          .innerJoin('memberships as gm', (j) => j.onRef('gm.container', '=', 'tg.group').on('gm.kind', '=', 'group'))
          .select('gm.user')
          .where('tg.team', '=', c.id)
          .execute()) {
          users.add(r.user)
        }
      }
    }
    if (team) {
      for (const r of await this.#db
        .selectFrom('memberships')
        .select('user')
        .where('kind', '=', 'team')
        .where('container', '=', team)
        .where('role', '=', 'admin')
        .execute()) {
        users.add(r.user)
      }
    }
    return users
  }

  async #difference(a: Set<string> | 'everyone', b: Set<string> | 'everyone'): Promise<AccessChange> {
    if (b === 'everyone') {
      return { count: 0, people: [], everyone: false }
    }
    if (a === 'everyone') {
      const total = await this.#db
        .selectFrom('users')
        .select((eb) => eb.fn.countAll<number>().as('n'))
        .executeTakeFirstOrThrow()
      return { count: Math.max(0, Number(total.n) - b.size), people: [], everyone: true }
    }
    const ids = [...a].filter((id) => !b.has(id))
    const people = ids.length
      ? (
          await this.#db
            .selectFrom('users')
            .select(['id', 'handle', 'name', 'inactive'])
            .where('id', 'in', ids.slice(0, 20))
            .orderBy('handle')
            .execute()
        ).map(toUser)
      : []
    return { count: ids.length, people, everyone: false }
  }

  async listIdeas(
    actor: string,
    filter: IdeaFilter = {},
    token?: string | null,
  ): Promise<Page<IdeaListing> & { incomplete?: boolean }> {
    const limit = pageSize(filter.limit)
    const after = decodeCursor(filter.cursor)
    const search = await this.#matching(filter.q)
    if (search?.ids.length === 0) {
      return { items: [], next: null, incomplete: search.incomplete }
    }
    const rows = await Q.list(this.#db, {
      actor,
      limit: limit + 1,
      ...(search ? { matches: JSON.stringify(search.ids) } : {}),
      ...(token ? { token } : {}),
      ...(filter.team ? { team: filter.team } : {}),
      ...(filter.owner ? { owner: filter.owner } : {}),
      ...(filter.reviewer ? { reviewer: filter.reviewer } : {}),
      ...(filter.reviewerGroup ? { reviewerGroup: filter.reviewerGroup } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.state === 'open' ? { open: true as const } : {}),
      ...(filter.state === 'closed' ? { closed: true as const } : {}),
      ...(filter.brainstorms === 'only' ? { brainstormsOnly: true as const } : {}),
      ...(filter.brainstorms === 'with' ? { withBrainstorms: true as const } : {}),
      ...(after ? { afterAt: Number(after[0]), afterId: String(after[1]) } : {}),
    })
    const page = rows.slice(0, limit).map(toIdea)
    return {
      items: await this.#listings(page),
      next: rows.length > limit ? encodeCursor([page.at(-1)!.updatedAt, page.at(-1)!.id]) : null,
      ...(search ? { incomplete: search.incomplete } : {}),
    }
  }

  /** The ideas whose titles contain a search, from the search index (all of them, visible or not); null for no search. */
  async #matching(q: string | undefined): Promise<{ ids: string[]; incomplete: boolean } | null> {
    if (q === undefined) {
      return null
    }
    const terms = searchTerms(q)
    return terms.length === 0 ? { ids: [], incomplete: false } : this.#search.matches(terms, this.#searchCap)
  }

  async countIdeas(actor: string, filter: IdeaFilter = {}, token?: string | null): Promise<IdeaCounts> {
    const search = await this.#matching(filter.q)
    if (search?.ids.length === 0) {
      return { open: 0, closed: 0 }
    }
    const closed = ['closed-accepted', 'closed-rejected']
    const archived = this.#db.selectFrom('teams').select('id').where('archived', '=', 1)
    let query = this.#db
      .with('visible', (d) => visibleIdeas(d, actor))
      .selectFrom('visible')
      .innerJoin('ideas', 'ideas.id', 'visible.id')
      .select((eb) => [
        eb.fn.countAll<number>().as('all'),
        eb.fn
          .count<number>(
            eb
              .case()
              .when(eb.or([eb('ideas.status', 'in', closed), eb('ideas.team', 'in', archived)]))
              .then(1)
              .end(),
          )
          .as('closed'),
      ])
      .where((eb) =>
        token ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, actor, token) : eb.lit(true),
      )
    if (filter.team !== undefined) {
      query = query.where('ideas.team', '=', filter.team)
    }
    if (filter.owner !== undefined) {
      query = query.where('ideas.owner', '=', filter.owner)
    }
    if (filter.reviewer !== undefined) {
      query = query.where('ideas.id', 'in', askedToReview(this.#db, filter.reviewer))
    }
    if (filter.status !== undefined) {
      query = query.where('ideas.status', '=', filter.status)
    }
    if (filter.brainstorms === 'only') {
      query = query.where('ideas.latest', '=', 0)
    } else if (filter.brainstorms !== 'with') {
      query = query.where('ideas.latest', '>', 0)
    }
    if (search) {
      query = query.where(raw<boolean>`ideas.id in (select value from json_each(${JSON.stringify(search.ids)}))`)
    }
    const row = await query.executeTakeFirst()
    const all = Number(row?.all ?? 0)
    const shut = Number(row?.closed ?? 0)
    return { open: all - shut, closed: shut }
  }

  /**
   * Rows as lists show them: with their address, their teams and owners by name, who approved them
   * and who's asked to review them, and who else can see them, read once per page.
   */
  async #listings(rows: IdeaRow[]): Promise<IdeaListing[]> {
    if (rows.length === 0) {
      return []
    }
    const ideaIds = rows.map((r) => r.id)
    const teamIds = [...new Set(rows.flatMap((r) => (r.team ? [r.team] : [])))]
    // each idea's grants, but not its team's own (a team's members seeing its ideas makes them neither shared nor public)
    const grants = await this.#db
      .selectFrom('grants')
      .innerJoin('ideas', 'ideas.id', 'grants.idea')
      .select(['grants.idea', 'grants.kind', 'grants.subject', 'grants.reviewer'])
      .where('grants.idea', 'in', ideaIds)
      .where((eb) =>
        eb.or([
          eb('grants.kind', '!=', 'team'),
          eb('ideas.team', 'is', null),
          eb('grants.subject', '!=', eb.ref('ideas.team')),
        ]),
      )
      .orderBy('grants.created_at')
      .execute()
    const reviewers = grants.filter((g) => g.reviewer === 1)
    const userIds = [
      ...new Set([
        ...rows.map((r) => r.owner),
        ...rows.flatMap((r) => r.approvers),
        ...reviewers.flatMap((g) => (g.kind === 'user' ? [g.subject] : [])),
      ]),
    ]
    const groupIds = [...new Set(reviewers.flatMap((g) => (g.kind === 'group' ? [g.subject] : [])))]
    const [teams, users, groups] = await Promise.all([
      teamIds.length
        ? this.#db
            .selectFrom('teams')
            .select(['id', 'handle', 'name', 'archived', 'requirements'])
            .where('id', 'in', teamIds)
            .execute()
        : [],
      this.#db.selectFrom('users').select(['id', 'handle', 'name', 'inactive']).where('id', 'in', userIds).execute(),
      groupIds.length
        ? this.#db.selectFrom('groups').select(['id', 'handle', 'name']).where('id', 'in', groupIds).execute()
        : [],
    ])
    const team = new Map(
      teams.map((t) => [t.id, { id: t.id, handle: t.handle, name: t.name, archived: t.archived === 1 }]),
    )
    // each team's requirements, checked against each idea's approvals and open threads, from one read of the
    // groups they name and who of the page's approvers is in them
    const requirements = new Map(
      teams.flatMap((t) => (t.archived === 1 ? [] : [[t.id, JSON.parse(t.requirements) as TeamRequirements] as const])),
    )
    const ruled = await this.#ruleGroups(
      [...requirements.values()],
      [...new Set(rows.flatMap((r) => (r.team && requirements.has(r.team) ? r.approvers : [])))],
    )
    const user = new Map(users.map((u) => [u.id, toUser(u)]))
    const group = new Map(groups.map((g) => [g.id, g]))
    const someone = (id: string): User => user.get(id) ?? { id, handle: id, name: id, inactive: false }
    return rows.map((row) => {
      const teamInfo = row.team ? (team.get(row.team) ?? null) : null
      const ownerInfo = someone(row.owner)
      const its = grants.filter((g) => g.idea === row.id)
      const visibility: IdeaVisibility = its.some((g) => g.kind === 'everyone')
        ? 'public'
        : its.some((g) => g.reviewer === 0)
          ? 'shared'
          : 'private'
      return {
        ...row,
        place: teamInfo ? teamInfo.handle : `@${ownerInfo.handle}`,
        teamInfo,
        ownerInfo,
        approvals: row.approvers.map(someone),
        reviewers: its.flatMap((g): ListedReviewer[] => {
          if (g.reviewer !== 1) {
            return []
          }
          if (g.kind === 'user') {
            return [{ kind: 'user', user: someone(g.subject) }]
          }
          const named = group.get(g.subject)
          return g.kind === 'group' && named ? [{ kind: 'group', group: named }] : []
        }),
        visibility,
        requirements: (() => {
          const r = row.team ? requirements.get(row.team) : undefined
          return r
            ? checkWith(r, row.approvers, row.openComments, ruled.groups, ruled.members)
            : { met: true, checks: [] }
        })(),
      }
    })
  }

  async searchIdeas(actor: string, query: string, limit = 25, token?: string | null): Promise<SearchResult> {
    const terms = searchTerms(query)
    if (terms.length === 0) {
      return { items: [], incomplete: false }
    }
    const { ids, incomplete } = await this.#search.matches(terms, this.#searchCap)
    if (ids.length === 0) {
      return { items: [], incomplete }
    }
    // access is filtered and ranking applied in the same query, before the limit,
    // so ideas you can't see never crowd out yours
    const q = query
      .trim()
      .toLowerCase()
      .replace(/[%_\\]/g, '')
    const rows = await this.#db
      .with('visible', (db) => visibleIdeas(db, actor))
      .selectFrom('ideas')
      .innerJoin('visible', 'visible.id', 'ideas.id')
      .selectAll('ideas')
      .where('ideas.id', 'in', ids)
      .where((eb) =>
        token ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, actor, token) : eb.lit(true),
      )
      .orderBy(closeness(q))
      .orderBy('ideas.updated_at', 'desc')
      .orderBy('ideas.id', 'desc')
      .limit(Math.min(limit, MAX_PAGE))
      .execute()
    const items = await this.#listings(rows.map(toIdea))
    return { items, incomplete }
  }
}

// --- access, as SQL -----------------------------------------------------------------

/** A grant row applies to a user directly, to everyone, or to a group or team they're in. */
function grantAppliesTo(eb: ExpressionBuilder<DB, 'grants'>, user: string): Expression<SqlBool> {
  return eb.or([
    eb.and([eb('grants.kind', '=', 'user'), eb('grants.subject', '=', user)]),
    eb('grants.kind', '=', 'everyone'),
    eb.and([
      eb('grants.kind', '=', 'group'),
      eb(
        'grants.subject',
        'in',
        eb
          .selectFrom('memberships')
          .select('memberships.container')
          .where('memberships.user', '=', user)
          .where('memberships.kind', '=', 'group'),
      ),
    ]),
    eb.and([eb('grants.kind', '=', 'team'), eb('grants.subject', 'in', teamsOf(eb, user))]),
  ])
}

/**
 * The teams someone is in: their own memberships, and the teams their groups are in (Groups in
 * teams). One join more than their memberships alone; their groups are few. A group's deletion,
 * when there is one, must take its team_groups rows with it.
 */
function teamsOf(eb: ExpressionBuilder<DB, 'grants'>, user: string) {
  return eb
    .selectFrom('memberships')
    .select('memberships.container as team')
    .where('memberships.user', '=', user)
    .where('memberships.kind', '=', 'team')
    .union(
      eb
        .selectFrom('team_groups')
        .innerJoin('memberships as gm', (j) =>
          j.onRef('gm.container', '=', 'team_groups.group').on('gm.kind', '=', 'group'),
        )
        .select('team_groups.team as team')
        .where('gm.user', '=', user),
    )
}

/**
 * The ideas `user` can see, as a set of IDs: theirs, those granted to them, to
 * everyone, or to a team or group they're in, and their teams' ideas when they
 * administer them. Each part is read off an index (what visibleTo checks idea
 * by idea). A deployment with most ideas shared with everyone makes this set
 * large: then walking ideas newest first would be the quicker plan.
 */
/**
 * A team's requirements checked against an idea: its approvers (people whose approval of the latest version
 * counts), its open threads, and the groups the rules name with which approvers are in them.
 */
function checkWith(
  r: TeamRequirements,
  approvers: string[],
  open: number,
  groups: Map<string, { handle: string; name: string; deleted: boolean }>,
  members: Array<{ container: string; user: string }>,
): RequirementsCheck {
  const checks: RequirementCheck[] = []
  if (r.approvals > 0) {
    checks.push({ kind: 'approvals', need: r.approvals, have: approvers.length, met: approvers.length >= r.approvals })
  }
  for (const rule of r.groups) {
    const named = rule.groups.map((id) => {
      const group = groups.get(id)
      const deleted = !group || group.deleted
      return {
        id,
        handle: group?.handle ?? id,
        name: group?.name ?? id,
        deleted,
        // a deleted group's members' approvals don't count toward it
        approvedBy: deleted
          ? []
          : members.filter((m) => m.container === id && approvers.includes(m.user)).map((m) => m.user),
      }
    })
    const live = named.filter((g) => !g.deleted)
    const broken = rule.mode === 'each' ? live.length < named.length : live.length === 0
    const met =
      !broken &&
      (rule.mode === 'each' ? live.every((g) => g.approvedBy.length > 0) : live.some((g) => g.approvedBy.length > 0))
    checks.push({ kind: 'groups', mode: rule.mode, groups: named, met, broken })
  }
  if (r.resolved) {
    checks.push({ kind: 'resolved', open, met: open === 0 })
  }
  return { met: checks.every((c) => c.met), checks }
}

/** The ideas asking someone to review them: by name, or through a group they're in. */
function askedToReview(db: QueryCreator<DB>, user: string) {
  return db
    .selectFrom('grants')
    .select('grants.idea')
    .where('grants.reviewer', '=', 1)
    .where((g) =>
      g.or([
        g.and([g('grants.kind', '=', 'user'), g('grants.subject', '=', user)]),
        g.and([
          g('grants.kind', '=', 'group'),
          g(
            'grants.subject',
            'in',
            g
              .selectFrom('memberships')
              .select('memberships.container')
              .where('memberships.kind', '=', 'group')
              .where('memberships.user', '=', user),
          ),
        ]),
      ]),
    )
}

function visibleIdeas(db: QueryCreator<DB>, user: string) {
  return db
    .selectFrom('ideas')
    .select('ideas.id as id')
    .where('ideas.owner', '=', user)
    .union(
      db
        .selectFrom('grants')
        .select('grants.idea as id')
        .where('grants.kind', '=', 'user')
        .where('grants.subject', '=', user),
    )
    .union(db.selectFrom('grants').select('grants.idea as id').where('grants.kind', '=', 'everyone'))
    .union(
      db
        .selectFrom('memberships as m')
        .innerJoin('grants as g', (join) => join.onRef('g.kind', '=', 'm.kind').onRef('g.subject', '=', 'm.container'))
        .select('g.idea as id')
        .where('m.user', '=', user)
        .where('m.kind', 'in', ['team', 'group']),
    )
    .union(
      // a team's grants, to the members of its groups
      db
        .selectFrom('memberships as gm')
        .innerJoin('team_groups as tg', (join) =>
          join.onRef('tg.group', '=', 'gm.container').on('gm.kind', '=', 'group'),
        )
        .innerJoin('grants as g', (join) => join.onRef('g.subject', '=', 'tg.team').on('g.kind', '=', 'team'))
        .select('g.idea as id')
        .where('gm.user', '=', user),
    )
    .union(
      db
        .selectFrom('memberships as m')
        .innerJoin('ideas as i', 'i.team', 'm.container')
        .select('i.id as id')
        .where('m.user', '=', user)
        .where('m.kind', '=', 'team')
        .where('m.role', '=', 'admin'),
    )
}

/** The visibility filter, as part of the list's own indexed query (scale concern 2). */
function visibleTo(eb: ExpressionBuilder<DB, 'ideas'>, user: string): Expression<SqlBool> {
  return eb.or([
    eb('ideas.owner', '=', user),
    eb.exists(
      eb
        .selectFrom('grants')
        .select('grants.idea')
        .whereRef('grants.idea', '=', 'ideas.id')
        .where((g) => grantAppliesTo(g, user)),
    ),
    eb(
      'ideas.team',
      'in',
      eb
        .selectFrom('memberships')
        .select('memberships.container')
        .where('memberships.user', '=', user)
        .where('memberships.kind', '=', 'team')
        .where('memberships.role', '=', 'admin'),
    ),
  ])
}

/**
 * A token grant's reach, as part of the same indexed query: the grant is still
 * in force and its owner's, and either unlimited or naming the idea's team, the
 * idea itself, or (for an idea outside any team) ideas outside teams.
 */
function tokenReaches(eb: ExpressionBuilder<DB, 'ideas'>, user: string, token: string): Expression<SqlBool> {
  return eb.exists(
    eb
      .selectFrom('token_grants')
      .select('token_grants.id')
      .where('token_grants.id', '=', token)
      .where('token_grants.user', '=', user)
      .where('token_grants.revoked_at', 'is', null)
      .where((g) =>
        g.or([
          g('token_grants.limited', '=', 0),
          g.exists(
            g
              .selectFrom('token_grant_targets')
              .select('token_grant_targets.token_grant')
              .whereRef('token_grant_targets.token_grant', '=', 'token_grants.id')
              .where((t) =>
                t.or([
                  t.and([
                    t('token_grant_targets.kind', '=', 'team'),
                    t('token_grant_targets.target', '=', t.ref('ideas.team')),
                  ]),
                  t.and([
                    t('token_grant_targets.kind', '=', 'idea'),
                    t('token_grant_targets.target', '=', t.ref('ideas.id')),
                  ]),
                  t.and([t('token_grant_targets.kind', '=', 'no_team'), t('ideas.team', 'is', null)]),
                ]),
              ),
          ),
        ]),
      ),
  )
}

const BOT_NAME = /^[a-z0-9][a-z0-9-]{0,38}$/

type GrantRow = { kind: DB['grants']['kind']; subject: string; edit: boolean; share: boolean; reviewer?: boolean }

const sameSubject = (a: GrantSubject, b: GrantSubject) =>
  a.kind === b.kind && (a.kind === 'everyone' || a.id === (b as { id: string }).id)

/** The grants after a move: the old team's member grant goes, the new team's defaults come, with the wizard's adjustments. */
function moveGrants(now: Grant[], from: string | null, to: Team | null, adjustments: MoveAdjustments): Grant[] {
  const keep = adjustments.keep ?? []
  const skip = adjustments.skip ?? []
  const after = now.filter(
    (g) =>
      !(from && g.subject.kind === 'team' && g.subject.id === from && to?.id !== from) ||
      keep.some((k) => sameSubject(k, g.subject)),
  )
  if (to) {
    for (const d of grantsFromDefaults(to)) {
      const subject = toSubject(d.kind, d.subject)
      if (skip.some((s) => sameSubject(s, subject))) {
        continue
      }
      const existing = after.find((g) => sameSubject(g.subject, subject))
      if (existing) {
        existing.edit ||= d.edit
        existing.share ||= d.share
      } else {
        after.push({ subject, edit: d.edit, share: d.share, reviewer: false })
      }
    }
  }
  return after
}

function grantsFromDefaults(team: Team): GrantRow[] {
  const out: GrantRow[] = []
  if (team.defaults.members !== 'none') {
    out.push({ kind: 'team', subject: team.id, edit: team.defaults.members === 'edit', share: false })
  }
  if (team.defaults.public) {
    out.push({ kind: 'everyone', subject: '*', edit: false, share: false })
  }
  for (const g of team.defaults.groups) {
    out.push({ kind: 'group', subject: g.group, edit: g.edit, share: false })
  }
  return out
}

async function insertGrant(db: Kysely<DB>, idea: string, grant: GrantRow, now: number, replace = false): Promise<void> {
  await db
    .insertInto('grants')
    .values({
      idea,
      kind: grant.kind,
      subject: grant.subject,
      can_edit: grant.edit ? 1 : 0,
      can_share: grant.share ? 1 : 0,
      reviewer: grant.reviewer ? 1 : 0,
      created_at: now,
    })
    .onConflict((oc) =>
      replace
        ? oc
            .columns(['idea', 'kind', 'subject'])
            .doUpdateSet({ can_edit: grant.edit ? 1 : 0, can_share: grant.share ? 1 : 0 })
        : oc.columns(['idea', 'kind', 'subject']).doNothing(),
    )
    .execute()
}

function toSubject(kind: DB['grants']['kind'], subject: string): GrantSubject {
  return kind === 'everyone' ? { kind } : { kind, id: subject }
}

/** Drops LIKE's wildcards from user input (escaping them differs between SQLite and Postgres). */
/**
 * How closely a title matches, as SQL (the same in SQLite and Postgres): an
 * exact match first, then titles that start with it, then a word that starts
 * with it, then anywhere.
 */
function closeness(q: string) {
  const title = raw`lower(ideas.title)`
  return raw`CASE WHEN ${title} = ${q} THEN 0 WHEN ${title} LIKE ${`${q}%`} THEN 1 WHEN ${title} LIKE ${`% ${q}%`} OR ${title} LIKE ${`%-${q}%`} THEN 2 ELSE 3 END`
}

function likeEscape(text: string): string {
  return text.replace(/[%_\\]/g, '')
}

/**
 * Whether a write failed on a unique constraint. Bun's SQLite says so in the error's message; in an
 * actor, RivetKit's SQLite throws an internal RivetError whose message says only that, with SQLite's
 * own words in its metadata ("UNIQUE constraint failed: teams.handle"), so those are read too, and
 * any cause's.
 */
function isUniqueViolation(error: unknown): boolean {
  const texts: string[] = []
  for (let e: unknown = error, depth = 0; e !== undefined && e !== null && depth < 5; depth++) {
    const err = e as { message?: unknown; metadata?: { error?: unknown }; cause?: unknown }
    texts.push(String(err.message ?? e))
    if (typeof err.metadata?.error === 'string') {
      texts.push(err.metadata.error)
    }
    e = err.cause
  }
  return texts.some((text) => /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE|duplicate key value/i.test(text))
}

// --- prepared queries ---------------------------------------------------------------

// The hottest queries, built once per shape and run with each call's values
// (sql/prepared.ts): building them each time took a fifth of the server's main
// thread at the design load. Each is the query it replaced, its values as slots.
const Q = {
  memberCount: prepared<{ kind: ContainerKind; container: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('memberships')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('kind', '=', s.kind)
      .where('container', '=', s.container),
  ),
  team: prepared<{ id: string; handle?: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('teams')
      .selectAll()
      .where((eb) =>
        s.handle === undefined ? eb('id', '=', s.id) : eb.or([eb('id', '=', s.id), eb('handle', '=', s.handle)]),
      ),
  ),
  group: prepared<{ id: string; handle: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('groups')
      .selectAll()
      .where((eb) => eb.or([eb('id', '=', s.id), eb('handle', '=', s.handle)])),
  ),
  groupRoles: prepared<{ team: string; user: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('team_groups as tg')
      .innerJoin('memberships as gm', (j) => j.onRef('gm.container', '=', 'tg.group').on('gm.kind', '=', 'group'))
      .select(['tg.role as team_role', 'gm.role as group_role'])
      .where('tg.team', '=', s.team)
      .where('gm.user', '=', s.user),
  ),
  teamMemberCount: prepared<{ team: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom((eb) =>
        eb
          .selectFrom('memberships')
          .select('memberships.user')
          .where('memberships.kind', '=', 'team')
          .where('memberships.container', '=', s.team)
          .union(
            eb
              .selectFrom('team_groups as tg')
              .innerJoin('memberships as gm', (j) =>
                j.onRef('gm.container', '=', 'tg.group').on('gm.kind', '=', 'group'),
              )
              .select('gm.user as user')
              .where('tg.team', '=', s.team),
          )
          .as('people'),
      )
      .select((eb) => eb.fn.countAll<number>().as('n')),
  ),
  role: prepared<{ kind: ContainerKind; container: string; user: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('memberships')
      .select('role')
      .where('kind', '=', s.kind)
      .where('container', '=', s.container)
      .where('user', '=', s.user),
  ),
  idea: prepared<{ id: string }>()((db: Kysely<DB>, s) => db.selectFrom('ideas').selectAll().where('id', '=', s.id)),
  ideaOwner: prepared<{ id: string }>()((db: Kysely<DB>, s) =>
    db.selectFrom('ideas').select(['owner', 'team']).where('id', '=', s.id),
  ),
  grantsFor: prepared<{ idea: string; user: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('grants')
      .select(['can_edit', 'can_share'])
      .where('idea', '=', s.idea)
      .where((eb) => grantAppliesTo(eb, s.user)),
  ),
  grants: prepared<{ idea: string }>()((db: Kysely<DB>, s) =>
    db.selectFrom('grants').selectAll().where('idea', '=', s.idea).orderBy('kind').orderBy('subject'),
  ),
  unread: prepared<{ user: string; token?: string }>()((db: Kysely<DB>, s) =>
    db
      .selectFrom('inbox')
      .innerJoin('ideas', 'ideas.id', 'inbox.idea')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('inbox.user', '=', s.user)
      .where('inbox.done', '=', 0)
      .where('inbox.new_count', '>', 0)
      .where((eb) => visibleTo(eb as unknown as ExpressionBuilder<DB, 'ideas'>, s.user))
      .where((eb) =>
        s.token !== undefined
          ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, s.user, s.token)
          : eb.lit(true),
      ),
  ),
  direct: prepared<{
    user: string
    done: number
    reason?: string
    unread?: true
    afterAt?: number
    afterId?: string
    limit?: number
    token?: string
  }>()((db: Kysely<DB>, s) => {
    let query = db
      .selectFrom('inbox')
      .innerJoin('ideas', 'ideas.id', 'inbox.idea')
      .select(['inbox.idea', 'inbox.reason', 'inbox.new_count', 'inbox.done', 'inbox.updated_at', 'inbox.event'])
      .where('inbox.user', '=', s.user)
      .where('inbox.done', '=', s.done)
      // only ideas they can still see: losing access hides what they'd heard
      .where((eb) => visibleTo(eb as unknown as ExpressionBuilder<DB, 'ideas'>, s.user))
      // a limited token sees only what it reaches
      .where((eb) =>
        s.token !== undefined
          ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, s.user, s.token)
          : eb.lit(true),
      )
      .orderBy('inbox.updated_at', 'desc')
      .orderBy('inbox.idea', 'desc')
    if (s.reason !== undefined) {
      query = query.where('inbox.reason', '=', s.reason)
    }
    if (s.unread !== undefined) {
      query = query.where('inbox.new_count', '>', 0)
    }
    const { afterAt, afterId } = s
    if (afterAt !== undefined && afterId !== undefined) {
      query = query.where((eb) =>
        eb.or([
          eb('inbox.updated_at', '<', afterAt),
          eb.and([eb('inbox.updated_at', '=', afterAt), eb('inbox.idea', '<', afterId)]),
        ]),
      )
    }
    if (s.limit !== undefined) {
      query = query.limit(s.limit)
    }
    return query
  }),
  watched: prepared<{ user: string; horizon: number; token?: string }>()((db: Kysely<DB>, p) => {
    const closed = ['closed-accepted', 'closed-rejected']
    return (
      db
        .selectFrom('watches as w')
        .innerJoin('ideas', 'ideas.team', 'w.team')
        .innerJoin('teams as t', 't.id', 'ideas.team')
        .innerJoin('inbox_events as e', 'e.idea', 'ideas.id')
        .leftJoin('watch_marks as m', (j) => j.onRef('m.idea', '=', 'ideas.id').on('m.user', '=', p.user))
        .select((eb) => [
          'ideas.id as idea',
          eb.fn.max('e.at').as('updated_at'),
          eb.fn
            .sum<number>(
              eb
                .case()
                .when('e.at', '>', eb.fn.coalesce('m.read_at', eb.lit(0)))
                .then(1)
                .else(0)
                .end(),
            )
            .as('new_count'),
          eb.fn.max('m.done_at').as('done_at'),
        ])
        .where('w.user', '=', p.user)
        .where('w.level', 'in', ['active', 'all'])
        // an archived team's ideas count as closed for every purpose, watching too
        .where('t.archived', '=', 0)
        .where('e.at', '>', p.horizon)
        // nothing from while it was a brainstorm: its team hears from version 1
        .where(raw<boolean>`json_extract(e.detail, '$.brainstorm') is null`)
        // not what they did themselves
        .where((eb) => eb.or([eb('e.by_user', 'is', null), eb('e.by_user', '!=', p.user)]))
        // active: out of draft, up to and including the close
        .where((eb) =>
          eb.or([
            eb('w.level', '=', 'all'),
            eb('ideas.status', 'not in', ['draft', ...closed]),
            eb.and([
              eb('ideas.status', 'in', closed),
              eb('e.kind', '=', 'status'),
              eb('e.detail', 'like', '%"closed-%'),
            ]),
          ]),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('inbox as i')
                .select('i.idea')
                .whereRef('i.idea', '=', 'ideas.id')
                .where('i.user', '=', p.user),
            ),
          ),
        )
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('subscriptions as s')
                .select('s.idea')
                .whereRef('s.idea', '=', 'ideas.id')
                .where('s.user', '=', p.user)
                .where('s.state', '=', 'unsubscribed'),
            ),
          ),
        )
        .where((eb) => visibleTo(eb as unknown as ExpressionBuilder<DB, 'ideas'>, p.user))
        .where((eb) =>
          p.token !== undefined
            ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, p.user, p.token)
            : eb.lit(true),
        )
        .groupBy('ideas.id')
    )
  }),
  list: prepared<{
    actor: string
    limit: number
    token?: string
    team?: string
    owner?: string
    reviewer?: string
    reviewerGroup?: string
    status?: string
    open?: true
    closed?: true
    /** Only brainstorms (latest 0); with withBrainstorms, them and the rest; neither, the rest. */
    brainstormsOnly?: true
    withBrainstorms?: true
    afterAt?: number
    afterId?: string
    /** The search's matches, as a JSON array of IDs: one value, so the query is prepared once whatever they are. */
    matches?: string
  }>()((db: Kysely<DB>, s) => {
    // From what the caller can see, not newest first through everything: walking all ideas by date and checking
    // each read thousands for a page at 100,000 ideas (48 ms); the ideas someone can see are a few hundred,
    // each source of them read off an index (3 ms). packages/load measured both.
    let query = db
      .with('visible', (d) => visibleIdeas(d, s.actor))
      .selectFrom('visible')
      .innerJoin('ideas', 'ideas.id', 'visible.id')
      .selectAll('ideas')
      .where((eb) =>
        s.token !== undefined
          ? tokenReaches(eb as unknown as ExpressionBuilder<DB, 'ideas'>, s.actor, s.token)
          : eb.lit(true),
      )
      .orderBy('ideas.updated_at', 'desc')
      .orderBy('ideas.id', 'desc')
      .limit(s.limit)
    if (s.team !== undefined) {
      query = query.where('ideas.team', '=', s.team)
    }
    if (s.owner !== undefined) {
      query = query.where('ideas.owner', '=', s.owner)
    }
    const { reviewer, reviewerGroup } = s
    if (reviewer !== undefined) {
      query = query.where('ideas.id', 'in', askedToReview(db, reviewer))
    }
    if (reviewerGroup !== undefined) {
      query = query.where('ideas.id', 'in', (eb) =>
        eb
          .selectFrom('grants')
          .select('grants.idea')
          .where('grants.reviewer', '=', 1)
          .where('grants.kind', '=', 'group')
          .where('grants.subject', '=', reviewerGroup),
      )
    }
    if (s.status !== undefined) {
      query = query.where('ideas.status', '=', s.status)
    }
    if (s.matches !== undefined) {
      query = query.where(raw<boolean>`ideas.id in (select value from json_each(${s.matches}))`)
    }
    if (s.brainstormsOnly !== undefined) {
      query = query.where('ideas.latest', '=', 0)
    } else if (s.withBrainstorms === undefined) {
      query = query.where('ideas.latest', '>', 0)
    }
    const closed = ['closed-accepted', 'closed-rejected']
    const archived = db.selectFrom('teams').select('id').where('archived', '=', 1)
    if (s.closed !== undefined) {
      query = query.where((eb) => eb.or([eb('ideas.status', 'in', closed), eb('ideas.team', 'in', archived)]))
    }
    if (s.open !== undefined) {
      query = query.where((eb) =>
        eb.and([
          eb('ideas.status', 'not in', closed),
          eb.or([eb('ideas.team', 'is', null), eb.not(eb('ideas.team', 'in', archived))]),
        ]),
      )
    }
    const { afterAt, afterId } = s
    if (afterAt !== undefined && afterId !== undefined) {
      query = query.where((eb) =>
        eb.or([
          eb('ideas.updated_at', '<', afterAt),
          eb.and([eb('ideas.updated_at', '=', afterAt), eb('ideas.id', '<', afterId)]),
        ]),
      )
    }
    return query
  }),
}
