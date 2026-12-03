// Pure presentation rules of the panel: which projects and cards show, in what order, and the
// small facts each card needs. No DOM, no host calls: the renderer in ../html only draws these.
import { COLUMNS } from '../domain'
import {
  LONG_WAIT_MS,
  type AgentView,
  type Column,
  type Counts,
  type MessageView,
  type ProjectView,
  type RefView,
  type SubagentView
} from '../protocol'

export { COLUMNS }

export const COLUMN_LABEL: Record<Column, string> = {
  attention: 'Needs attention',
  working: 'Working',
  completed: 'Completed'
}

export type Tone = 'neutral' | 'warning' | 'danger' | 'accent' | 'success'

export interface ViewOptions {
  hideEmpty: boolean
  attentionFirst: boolean
}

/** Projects to list: empty ones hidden (unless nothing has an agent), attention ones first when asked. */
export function visibleProjects(projects: readonly ProjectView[], opts: ViewOptions): ProjectView[] {
  const anyAgent = projects.some((p) => p.agents.length > 0)
  const shown = !anyAgent ? [] : opts.hideEmpty ? projects.filter((p) => p.agents.length > 0) : [...projects]
  // Array.sort is stable, so projects keep their order inside each group.
  return opts.attentionFirst ? shown.sort((a, b) => Number(b.counts.attention > 0) - Number(a.counts.attention > 0)) : shown
}

/**
 * Agents shown on one card. Orca can only open a chat agent's worktree, not the chat itself, so
 * chat agents of one worktree in one column share a card: one click, one place. Terminal agents
 * are focused exactly and keep their own card.
 */
export function cardsOf(agents: readonly AgentView[]): AgentView[][] {
  const cards: AgentView[][] = []
  const byWorktree = new Map<string, AgentView[]>()
  for (const agent of agents) {
    if (agent.terminalId !== null) {
      cards.push([agent])
      continue
    }
    const shared = byWorktree.get(agent.workspaceId)
    if (shared) shared.push(agent)
    else {
      const card = [agent]
      byWorktree.set(agent.workspaceId, card)
      cards.push(card)
    }
  }
  return cards
}

/** Chat agents of the card's worktree that sit on other cards (other columns): the `+N` marker. */
export function elsewhereCount(project: ProjectView, card: readonly AgentView[]): number {
  if (card[0].terminalId !== null) return 0
  const chats = project.agents.filter((a) => a.terminalId === null && a.workspaceId === card[0].workspaceId).length
  return chats - card.length
}

/** A Needs attention wait this long is about the person; waits in other columns are not. */
export function isLongWait(agent: AgentView, now: number): boolean {
  return agent.column === 'attention' && now - agent.since >= LONG_WAIT_MS
}

export interface Badge {
  label: string
  tone: Tone
}

export function badgeOf(agent: AgentView): Badge | null {
  if (agent.state === 'blocked') return { label: 'blocked', tone: 'danger' }
  if (agent.state === 'waiting') return { label: 'waiting', tone: 'warning' }
  if (agent.state === 'done') {
    // A finished turn is not a verified success: name the outcome only when Orca reports it.
    if (agent.outcome === 'failure') return { label: 'failed', tone: 'danger' }
    if (agent.outcome === 'cancellation') return { label: 'cancelled', tone: 'neutral' }
    if (agent.outcome === 'interruption') return { label: 'interrupted', tone: 'neutral' }
    if (agent.outcome === 'superseded') return { label: 'superseded', tone: 'neutral' }
  }
  // The Completed column already says done; a badge would only repeat it.
  return null
}

export const SUBAGENT_TONE: Record<SubagentView['status'], Tone> = {
  running: 'accent',
  waiting: 'warning',
  done: 'success',
  failed: 'danger',
  stopped: 'neutral'
}

export interface CardFacts {
  /** The first agent: its key, workspace, branch and refs stand for the card. */
  first: AgentView
  title: string
  where: string
  canClose: boolean
  groups: number[]
  refs: RefView[]
  subagents: SubagentView[]
  messages: MessageView[]
  subagentsTitle: string | null
  messagesTitle: string | null
  /** `worktree:<workspace id>`: the highlight mark of the `+N` marker. */
  worktreeMark: string
  /** Whether a highlight mark (`link:<group>` or `worktree:<id>`) outlines this card. */
  isLit(mark: string | null): boolean
  /** Whether the row under the summary (refs, markers, close) has anything to show. */
  hasFooter(elsewhere: number): boolean
}

export function cardFacts(agents: readonly AgentView[]): CardFacts {
  const first = agents[0]
  // The title falls back to the workspace name: never print it twice.
  const where = first.branch ?? (agents.every((a) => a.title === null) ? 'folder' : first.workspaceName)
  const single = agents.length === 1 ? first : null
  const canClose = single !== null && single.state === 'done' && single.terminalId !== null
  const groups = [...new Set(agents.map((a) => a.linkGroup).filter((g): g is number => g !== null))]
  const worktreeMark = `worktree:${first.workspaceId}`
  const subagents = agents.flatMap((a) => a.subagents)
  const messages = agents.flatMap((a) => a.messages).sort((a, b) => b.at - a.at)
  const running = subagents.filter((s) => s.status === 'running').length
  const unanswered = messages.filter((m) => m.needsReply).length
  return {
    first,
    title: first.title ?? first.workspaceName,
    where,
    canClose,
    groups,
    refs: first.refs,
    subagents,
    messages,
    subagentsTitle: subagents.length > 0 ? `Subagents · ${subagents.length}${running > 0 ? ` (${running} running)` : ''}` : null,
    messagesTitle: messages.length > 0 ? `Messages · ${messages.length}${unanswered > 0 ? ` (${unanswered} unanswered)` : ''}` : null,
    worktreeMark,
    isLit: (mark) => mark !== null && (mark === worktreeMark || groups.some((g) => mark === `link:${g}`)),
    hasFooter: (elsewhere) => first.refs.length > 0 || groups.length > 0 || elsewhere > 0 || canClose
  }
}

/** Keys of every listed card, so subagents and messages can jump to the card of a session. */
export function listedKeys(projects: readonly ProjectView[]): Set<string> {
  return new Set(projects.flatMap((p) => p.agents.map((a) => a.key)))
}

/** The card key of a listed session, else null. */
export function sessionKey(sessionId: string | null, listed: ReadonlySet<string>): string | null {
  if (!sessionId) return null
  const key = `s:${sessionId}`
  return listed.has(key) ? key : null
}

/** "<1m", "5m", "2h 15m", "2d 1h": a duration rounded down, short enough for a card corner. */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 > 0 ? `${hours}h ${minutes % 60}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  return hours % 24 > 0 ? `${days}d ${hours % 24}h` : `${days}d`
}

export function projectSummary(counts: Counts): string {
  return `${counts.attention} attention · ${counts.working} working · ${counts.completed} completed`
}
