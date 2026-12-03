// Tracks Claude subagents (its Agent/Task tool) from Orca's agent.tool.before/after hooks.
// Hooks only fire for agents in Orca terminals on this machine, so chat sessions never show here.
import type { SubagentView } from './protocol'

const SUBAGENT_TOOLS = new Set(['Agent', 'Task'])
const KEEP_PER_TERMINAL = 10
/** Finished subagents disappear after this long (ms). */
const KEEP_FINISHED_MS = 30 * 60_000

export interface ToolHookEvent {
  agent: string
  terminalId?: string
  tool: string
  input: unknown
  callId?: string
  output?: unknown
}

/** A hook can carry a whole prompt; the panel needs a line. */
const MAX_LABEL_CHARS = 200
const clip = (text: string) => (text.length > MAX_LABEL_CHARS ? `${text.slice(0, MAX_LABEL_CHARS - 1)}…` : text)

function describe(input: unknown): string {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const pick = (k: string) => (typeof raw[k] === 'string' && raw[k] ? (raw[k] as string) : null)
  const what = pick('description') ?? pick('prompt')?.slice(0, 80) ?? 'Subagent'
  const type = pick('subagent_type')
  return clip(type && type !== 'general-purpose' ? `${what} (${type})` : what)
}

function failed(output: unknown): boolean {
  if (!output || typeof output !== 'object') return false
  const o = output as Record<string, unknown>
  return o.is_error === true || o.isError === true || typeof o.error === 'string'
}

export class ClaudeSubagents {
  private byTerminal = new Map<string, SubagentView[]>()
  /** Distinguishes calls without a callId made in the same millisecond. */
  private counter = 0

  /** Returns true when the event changed what is shown. Never throws, never awaits. */
  before(event: ToolHookEvent, now: number): boolean {
    if (!event.terminalId || !SUBAGENT_TOOLS.has(event.tool)) return false
    const list = this.byTerminal.get(event.terminalId) ?? []
    const id = `c:${event.callId ?? `${event.terminalId}:${now}:${this.counter++}`}`
    if (list.some((s) => s.id === id)) return false
    list.unshift({
      id,
      kind: 'claude-subagent',
      label: describe(event.input),
      agent: 'claude',
      status: 'running',
      since: now,
      sessionId: null
    })
    this.byTerminal.set(event.terminalId, list.slice(0, KEEP_PER_TERMINAL))
    return true
  }

  after(event: ToolHookEvent, now: number): boolean {
    if (!event.terminalId || !SUBAGENT_TOOLS.has(event.tool)) return false
    const list = this.byTerminal.get(event.terminalId)
    if (!list) return false
    const id = event.callId ? `c:${event.callId}` : null
    const index = id ? list.findIndex((s) => s.id === id) : list.findIndex((s) => s.status === 'running')
    if (index < 0) return false
    list[index] = { ...list[index], status: failed(event.output) ? 'failed' : 'done', since: now }
    return true
  }

  forTerminal(terminalId: string | null, now: number): SubagentView[] {
    if (!terminalId) return []
    const list = this.byTerminal.get(terminalId)
    if (!list) return []
    const kept = list.filter((s) => s.status === 'running' || now - (s.since ?? now) < KEEP_FINISHED_MS)
    if (kept.length === 0) this.byTerminal.delete(terminalId)
    else this.byTerminal.set(terminalId, kept)
    return kept
  }

  /** Drops terminals that no listed agent uses anymore. */
  retain(terminalIds: ReadonlySet<string>): void {
    for (const id of [...this.byTerminal.keys()]) if (!terminalIds.has(id)) this.byTerminal.delete(id)
  }
}
