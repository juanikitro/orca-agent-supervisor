// Pure parsing of `orca agent list --json` (last assistant message per agent) and
// `orca worktree list --json` (PRs and issues linked to each worktree).
import type { LaunchableAgent, RefView } from './protocol'

type Json = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})

/** The longest last message kept per agent: the card shows one truncated line. */
const MESSAGE_CHARS = 240
/** How much of a reply is read before Markdown is stripped. */
const MAX_REPLY_CHARS = 4096

export interface ListedAgent {
  paneKey: string | null
  /** Worktree path, normalized with `normalizePath`. */
  path: string | null
  agent: string | null
  title: string | null
  lastMessage: string
}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

/** Plain text from the Markdown agents reply in: links keep their text, marks are dropped. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*(#{1,6}|>)[ \t]*/gm, '')
    .replace(/[*_~`]+/g, '')
}

function oneLine(text: string): string {
  // A reply can be huge; only its first KBs can reach the one line.
  const flat = plainText(text.slice(0, MAX_REPLY_CHARS)).replace(/\s+/g, ' ').trim()
  return flat.length > MESSAGE_CHARS ? `${flat.slice(0, MESSAGE_CHARS - 1)}…` : flat
}

/** `orca agent list --json` → agents that have a last assistant message. */
export function parseAgentList(json: unknown): ListedAgent[] {
  const agents = obj(obj(json).result).agents
  if (!Array.isArray(agents)) return []
  const out: ListedAgent[] = []
  for (const item of agents) {
    const raw = obj(item)
    const message = str(raw.lastAssistantMessage)
    if (!message) continue
    const worktreeId = str(raw.worktreeId)
    const sep = worktreeId?.indexOf('::') ?? -1
    out.push({
      paneKey: str(raw.paneKey),
      path: worktreeId && sep >= 0 ? normalizePath(worktreeId.slice(sep + 2)) : null,
      agent: str(raw.agent),
      title: str(raw.title),
      lastMessage: oneLine(message)
    })
  }
  return out
}

const KIND: Record<string, RefView['kind']> = {
  pr: 'pr',
  pull_request: 'pr',
  'pull-request': 'pr',
  mr: 'pr',
  merge_request: 'pr',
  issue: 'issue'
}

/**
 * `orca worktree list --json` → refs per workspace id, keyed the way `workspace.list` names
 * worktrees (`identity:<identity.key>`).
 */
export function parseWorktreeRefs(json: unknown): Map<string, RefView[]> {
  const out = new Map<string, RefView[]>()
  const worktrees = obj(obj(json).result).worktrees
  if (!Array.isArray(worktrees)) return out
  for (const item of worktrees) {
    const raw = obj(item)
    const key = str(obj(raw.identity).key)
    if (!key || !Array.isArray(raw.linkedItems)) continue
    const refs: RefView[] = []
    for (const linked of raw.linkedItems) {
      const l = obj(linked)
      const url = str(l.url)
      const number = typeof l.number === 'number' ? l.number : null
      if (!url || !/^https?:\/\//.test(url)) continue
      const type = (str(l.type) ?? '').toLowerCase()
      refs.push({
        kind: KIND[type] ?? 'other',
        label: number !== null ? `#${number}` : (str(l.title)?.slice(0, 24) ?? 'link'),
        title: str(l.title) ?? url,
        url
      })
    }
    // Pull requests first: they are what a reviewer opens.
    refs.sort((a, b) => Number(b.kind === 'pr') - Number(a.kind === 'pr'))
    if (refs.length > 0) out.set(`identity:${key}`, refs)
  }
  return out
}

/** Which worktree a worktree was created from, and by which Orca agent session when known. */
export interface WorktreeLineage {
  /** `workspace.list` id of the parent worktree. */
  parentWorkspaceId: string
  origin: string | null
  /** Orca's own session id of the creator (not the provider session id), or null. */
  creatorOrcaSessionId: string | null
}

const CREATOR_PREFIX = 'orca_session_id:'

/**
 * `orca worktree list --json` → lineage per child workspace id (same keys as `parseWorktreeRefs`).
 * The parent shares the child's host part: `wt2:local:<child>` → `identity:wt2:local:<parent>`.
 */
export function parseWorktreeLineage(json: unknown): Map<string, WorktreeLineage> {
  const out = new Map<string, WorktreeLineage>()
  const worktrees = obj(obj(json).result).worktrees
  if (!Array.isArray(worktrees)) return out
  for (const item of worktrees) {
    const raw = obj(item)
    const key = str(obj(raw.identity).key)
    const lineage = obj(raw.lineage)
    const parent = str(lineage.parentWorktreeInstanceId)
    if (!key || !parent) continue
    const host = key.slice(0, key.lastIndexOf(':'))
    const handle = str(lineage.createdByTerminalHandle)
    out.set(`identity:${key}`, {
      parentWorkspaceId: `identity:${host}:${parent}`,
      origin: str(lineage.origin),
      creatorOrcaSessionId: handle?.startsWith(CREATOR_PREFIX) ? str(handle.slice(CREATOR_PREFIX.length)) : null
    })
  }
  return out
}

/**
 * Orca session id → provider session id, through the pane keys (`structured-agent-session-<id>:<chat>`)
 * that agent status events tied to a session.
 */
/** `orca agent list --json` → Orca session id → title, for every row that has both. */
export function parseOrcaTitles(json: unknown): Map<string, string> {
  const out = new Map<string, string>()
  const agents = obj(obj(json).result).agents
  if (!Array.isArray(agents)) return out
  for (const item of agents) {
    const raw = obj(item)
    const id = str(raw.orcaSessionId)
    const title = str(raw.title)
    if (id && title) out.set(id, title)
  }
  return out
}

export function resolveOrcaSession(orcaSessionId: string, panes: ReadonlyMap<string, string>): string | null {
  const prefix = `structured-agent-session-${orcaSessionId}:`
  for (const [paneKey, sessionId] of panes) if (paneKey.startsWith(prefix)) return sessionId
  return null
}

export interface MessageTarget {
  key: string
  sessionId: string | null
  agent: string | null
  title: string | null
  /** Normalized worktree path of its workspace. */
  path: string | null
}

/**
 * Pairs each agent row with its last message. Exact when an `agent.status.changed` event already
 * tied the pane to the row's session (`paneToSession`); otherwise the same worktree and agent kind,
 * plus the same title when several agents of that kind share the worktree.
 */
export function matchLastMessages(
  rows: readonly MessageTarget[],
  listed: readonly ListedAgent[],
  paneToSession: ReadonlyMap<string, string>
): Map<string, string> {
  const out = new Map<string, string>()
  const used = new Set<ListedAgent>()
  const bySession = new Map(rows.filter((r) => r.sessionId).map((r) => [r.sessionId!, r]))
  for (const entry of listed) {
    const sid = entry.paneKey ? paneToSession.get(entry.paneKey) : undefined
    const row = sid ? bySession.get(sid) : undefined
    if (row) {
      out.set(row.key, entry.lastMessage)
      used.add(entry)
    }
  }
  for (const row of rows) {
    if (out.has(row.key) || !row.path) continue
    const candidates = listed.filter(
      (e) => !used.has(e) && e.path === row.path && (e.agent ?? '') === (row.agent ?? '')
    )
    // Guessing by worktree alone is only safe when this row is the only agent of its kind there.
    const siblings = rows.filter((r) => r.path === row.path && (r.agent ?? '') === (row.agent ?? '')).length
    const byTitle = candidates.find((e) => e.title !== null && e.title === row.title)
    const pick = byTitle ?? (siblings === 1 && candidates.length === 1 ? candidates[0] : undefined)
    if (pick) {
      out.set(row.key, pick.lastMessage)
      used.add(pick)
    }
  }
  return out
}

/** True when `json` has the shape `parseAgentList` reads (`result.agents` is an array). */
export function isAgentListShape(json: unknown): boolean {
  return Array.isArray(obj(obj(json).result).agents)
}

/** True when `json` has the shape `parseWorktreeRefs` reads (`result.worktrees` is an array). */
export function isWorktreeListShape(json: unknown): boolean {
  return Array.isArray(obj(obj(json).result).worktrees)
}

/** True when `json` has the shape `parseInstalledAgents` reads (`result.agents` is an array). */
export function isInstalledShape(json: unknown): boolean {
  return Array.isArray(obj(obj(json).result).agents)
}

/**
 * `orca agent installed --json` → the agents the create-worktree form offers, the default first.
 * Rows without an id are skipped; a row without a name is labelled from its id.
 */
export function parseInstalledAgents(json: unknown): LaunchableAgent[] {
  const agents = obj(obj(json).result).agents
  if (!Array.isArray(agents)) return []
  const rows: { agent: LaunchableAgent; isDefault: boolean }[] = []
  for (const item of agents) {
    const raw = obj(item)
    const id = str(raw.id)
    if (!id) continue
    const label = str(raw.name) ?? id.charAt(0).toUpperCase() + id.slice(1)
    rows.push({ agent: { id, label }, isDefault: raw.default === true })
  }
  rows.sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
  return rows.map((r) => r.agent)
}
