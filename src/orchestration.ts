// Pure parsing of Orca's orchestration data (`orca orchestration worker-list` and `inbox`, both
// `--json --full`). It turns workers and mailbox messages into per-session subagents, messages
// and links. Nothing here runs a process; src/orca-cli.ts does.
import type { MailSide, MailView, MessageView, SubagentView } from './protocol'

/** Texts from the CLI are shown on one line: cap them. */
const MAX_TEXT_CHARS = 200
const clip = (text: string) => (text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS - 1)}…` : text)

export type WorkerStatus = SubagentView['status']

export interface WorkerRecord {
  dispatchId: string
  taskId: string | null
  runId: string | null
  /** The worker's own agent session, from `endpointIncarnation: "structured:<sessionId>"`. */
  sessionId: string | null
  terminalHandle: string | null
  status: WorkerStatus
}

export interface MessageRecord {
  id: string
  runId: string | null
  from: string
  to: string
  type: string
  subject: string
  read: boolean
  at: number
  dispatchId: string | null
}

type Json = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})

function workerStatus(raw: Json): WorkerStatus {
  const projection = obj(raw.projection)
  const attention = obj(projection.attention)
  const values = [raw.workerState, raw.dispatchStatus, projection.outcome, obj(projection.stage).worker]
    .map((v) => (typeof v === 'string' ? v.toLowerCase() : ''))
  if (attention.requiresAction === true) return 'waiting'
  if (values.some((v) => v === 'failed' || v === 'error')) return 'failed'
  if (values.some((v) => v === 'succeeded' || v === 'completed' || v === 'done')) return 'done'
  if (values.some((v) => v === 'stopped' || v === 'abandoned' || v === 'cancelled')) return 'stopped'
  if (values.some((v) => v === 'waiting' || v === 'blocked' || v === 'asking')) return 'waiting'
  return 'running'
}

/** `orca orchestration worker-list --json --full` → worker records (unknown rows skipped). */
export function parseWorkers(json: unknown): WorkerRecord[] {
  const workers = obj(obj(json).result).workers
  if (!Array.isArray(workers)) return []
  const out: WorkerRecord[] = []
  for (const item of workers) {
    const raw = obj(item)
    const dispatchId = str(raw.dispatchId)
    if (!dispatchId) continue
    const incarnation = str(obj(raw.resource).endpointIncarnation)
    out.push({
      dispatchId,
      taskId: str(raw.taskId),
      runId: str(raw.runId),
      sessionId: incarnation?.startsWith('structured:') ? incarnation.slice('structured:'.length) : null,
      terminalHandle: str(raw.agentTerminalHandle) ?? str(obj(raw.resource).terminalHandle),
      status: workerStatus(raw)
    })
  }
  return out
}

/** `orca orchestration inbox --json --full` → message records (unknown rows skipped). */
export function parseMessages(json: unknown): MessageRecord[] {
  const messages = obj(obj(json).result).messages
  if (!Array.isArray(messages)) return []
  const out: MessageRecord[] = []
  for (const item of messages) {
    const raw = obj(item)
    const id = str(raw.id)
    const from = str(raw.from_handle)
    const to = str(raw.to_handle)
    const at = Date.parse(str(raw.created_at) ?? '')
    if (!id || !from || !to || Number.isNaN(at)) continue
    let dispatchId: string | null = null
    try {
      const payload = typeof raw.payload === 'string' ? JSON.parse(raw.payload) : raw.payload
      dispatchId = str(obj(payload).dispatchId)
    } catch {
      // A payload that is not JSON carries no dispatch id.
    }
    out.push({
      id,
      runId: str(raw.run_id),
      from,
      to,
      type: str(raw.type) ?? 'message',
      subject: clip(str(raw.subject) ?? ''),
      read: raw.read === 1 || raw.read === true,
      at,
      dispatchId
    })
  }
  return out
}

/** Session ids the orchestration data refers to, resolved as far as the data allows. */
export class EndpointResolver {
  private byDispatch = new Map<string, WorkerRecord>()
  private byTerminal = new Map<string, WorkerRecord>()
  /** Run id → the session that coordinates it (inferred, see `inferCoordinators`). */
  readonly coordinators = new Map<string, string>()

  /**
   * @param toProvider turns an Orca session id (what the mailbox and workers name) into the agent
   *   provider's session id (what agents are listed by); identity when it cannot.
   */
  constructor(
    workers: readonly WorkerRecord[],
    messages: readonly MessageRecord[],
    private readonly toProvider: (orcaSessionId: string) => string = (id) => id
  ) {
    for (const w of workers) {
      this.byDispatch.set(w.dispatchId, w)
      if (w.terminalHandle) this.byTerminal.set(w.terminalHandle, w)
    }
    this.inferCoordinators(messages)
  }

  /** The worker a handle names (`dispatch:ctx_…`, `ctx_…`, `structworker_…`), if known. */
  worker(handle: string): WorkerRecord | null {
    if (handle.startsWith('dispatch:')) return this.byDispatch.get(handle.slice('dispatch:'.length)) ?? null
    if (handle.startsWith('ctx_')) return this.byDispatch.get(handle) ?? null
    return this.byTerminal.get(handle) ?? null
  }

  /** The session a handle names, as agents are listed (provider session id when known). */
  session(handle: string): string | null {
    const raw = this.rawSession(handle)
    return raw ? this.toProvider(raw) : null
  }

  /** The session a handle names, as Orca names it (Orca session id). */
  rawSession(handle: string): string | null {
    if (handle.startsWith('orca_session_id:')) return handle.slice('orca_session_id:'.length)
    if (handle.startsWith('run:')) return this.coordinators.get(handle.slice('run:'.length)) ?? null
    return this.worker(handle)?.sessionId ?? null
  }

  /**
   * Orca does not name a Run's coordinator session. The coordinator is the session that sends
   * to that Run's workers as `orca_session_id:<session>`, so the newest such sender wins.
   */
  private inferCoordinators(messages: readonly MessageRecord[]): void {
    const newest = new Map<string, number>()
    for (const m of messages) {
      if (!m.from.startsWith('orca_session_id:')) continue
      // A message to `run:<id>` comes from a worker asking its coordinator, so only messages
      // addressed to a known worker of the Run count.
      const target = this.worker(m.to)
      const runId = target?.runId
      if (!runId) continue
      const sender = m.from.slice('orca_session_id:'.length)
      if (sender === target?.sessionId) continue
      if ((newest.get(runId) ?? -1) < m.at) {
        newest.set(runId, m.at)
        this.coordinators.set(runId, sender)
      }
    }
  }
}

export interface OrchestrationView {
  /** Orca-orchestrated workers per coordinator session id. */
  workersBySession: Map<string, SubagentView[]>
  messagesBySession: Map<string, MessageView[]>
  /** Pairs of session ids that talked or work together. */
  links: [string, string][]
}

export interface OrchestrationOptions {
  now: number
  /** Messages older than this are ignored (ms). */
  windowMs: number
  /** Most messages and workers kept per session. */
  perSession: number
  /** sessionId → title and agent kind, from `agent.listSessions`. */
  sessions: ReadonlyMap<string, { title: string; agent: string | null }>
  /** Orca session id → provider session id, when known (from status events' pane keys). */
  toProvider?: (orcaSessionId: string) => string | null
  /** Orca session id → title, from `orca agent list`: the fallback title of unlisted sessions. */
  orcaTitles?: ReadonlyMap<string, string>
}

export function buildOrchestration(
  workers: readonly WorkerRecord[],
  messages: readonly MessageRecord[],
  options: OrchestrationOptions
): OrchestrationView {
  const norm = (id: string) => options.toProvider?.(id) ?? id
  const resolver = new EndpointResolver(workers, messages, norm)
  const recent = messages
    .filter((m) => options.now - m.at <= options.windowMs)
    .sort((a, b) => b.at - a.at)

  const messagesBySession = new Map<string, MessageView[]>()
  const links = new Map<string, [string, string]>()
  const link = (a: string | null, b: string | null) => {
    if (!a || !b || a === b) return
    const pair: [string, string] = a < b ? [a, b] : [b, a]
    links.set(pair.join('|'), pair)
  }
  const label = (sessionId: string | null, handle: string): string => {
    const raw = resolver.rawSession(handle)
    const orcaTitle = raw ? options.orcaTitles?.get(raw) : undefined
    if (sessionId) return options.sessions.get(sessionId)?.title ?? orcaTitle ?? `Session ${sessionId.slice(0, 8)}`
    if (handle.startsWith('run:')) return 'Run coordinator'
    if (resolver.worker(handle)) return 'Worker'
    return handle.length > 24 ? `${handle.slice(0, 24)}…` : handle
  }
  const push = (sessionId: string, view: MessageView) => {
    const list = messagesBySession.get(sessionId) ?? []
    if (list.length < options.perSession) list.push(view)
    messagesBySession.set(sessionId, list)
  }

  for (const m of recent) {
    const from = resolver.session(m.from)
    const to = resolver.session(m.to)
    link(from, to)
    const base = { id: m.id, type: m.type, subject: m.subject, at: m.at }
    const needsReply = m.type === 'question' && !m.read
    if (from) push(from, { ...base, direction: 'out', peerSessionId: to, peerLabel: label(to, m.to), needsReply: false })
    if (to) push(to, { ...base, direction: 'in', peerSessionId: from, peerLabel: label(from, m.from), needsReply })
  }

  const workersBySession = new Map<string, SubagentView[]>()
  const ordered = [...workers].sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running'))
  for (const w of ordered) {
    const rawCoordinator = w.runId ? resolver.coordinators.get(w.runId) : undefined
    const coordinator = rawCoordinator ? norm(rawCoordinator) : undefined
    const workerSession = w.sessionId ? norm(w.sessionId) : null
    if (!coordinator || coordinator === workerSession) continue
    link(coordinator, workerSession)
    const list = workersBySession.get(coordinator) ?? []
    if (list.length >= options.perSession) continue
    const info = workerSession ? options.sessions.get(workerSession) : undefined
    const orcaTitle = w.sessionId ? options.orcaTitles?.get(w.sessionId) : undefined
    const lastMessage = recent.find((m) => m.dispatchId === w.dispatchId || resolver.worker(m.from) === w)
    list.push({
      id: `w:${w.dispatchId}`,
      kind: 'worker',
      label: clip(info?.title ?? orcaTitle ?? `Worker ${w.taskId ?? w.dispatchId}`),
      agent: info?.agent ?? null,
      status: w.status,
      since: lastMessage?.at ?? null,
      sessionId: workerSession
    })
    workersBySession.set(coordinator, list)
  }

  return { workersBySession, messagesBySession, links: [...links.values()] }
}

export interface MailOptions {
  now: number
  /** Messages older than this are ignored (ms). */
  windowMs: number
  /** Most messages kept. */
  max: number
  /** sessionId → title, from `agent.listSessions`. */
  sessions: ReadonlyMap<string, { title: string; agent: string | null }>
  /** Orca session id → provider session id, when known. */
  toProvider?: (orcaSessionId: string) => string | null
  /** Orca session id → title, from `orca agent list`. */
  orcaTitles?: ReadonlyMap<string, string>
}

/**
 * The whole mailbox of the window, newest first, whoever the sides are (listed sessions or not).
 * A side names its session when the data resolves one; its label is the session title when
 * known, else a short label for the handle.
 */
export function buildMail(
  workers: readonly WorkerRecord[],
  messages: readonly MessageRecord[],
  options: MailOptions
): MailView[] {
  const resolver = new EndpointResolver(workers, messages, (id) => options.toProvider?.(id) ?? id)
  const side = (handle: string): MailSide => {
    const sessionId = resolver.session(handle)
    const raw = resolver.rawSession(handle)
    const title =
      (sessionId ? options.sessions.get(sessionId)?.title : undefined) ?? (raw ? options.orcaTitles?.get(raw) : undefined)
    if (title) return { sessionId, label: clip(title) }
    if (handle.startsWith('run:')) return { sessionId, label: 'Run coordinator' }
    if (handle.startsWith('orca_session_id:')) return { sessionId, label: `Session ${handle.slice('orca_session_id:'.length, 'orca_session_id:'.length + 8)}` }
    if (resolver.worker(handle)) return { sessionId, label: 'Worker' }
    return { sessionId, label: handle.length > 24 ? `${handle.slice(0, 24)}…` : handle }
  }
  return messages
    .filter((m) => options.now - m.at <= options.windowMs)
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .slice(0, options.max)
    .map((m) => ({
      id: m.id,
      type: m.type,
      subject: clip(m.subject),
      at: m.at,
      needsReply: m.type === 'question' && !m.read,
      from: side(m.from),
      to: side(m.to)
    }))
}

/** True when `json` has the shape `parseWorkers` reads (`result.workers` is an array, maybe empty). */
export function isWorkerListShape(json: unknown): boolean {
  return Array.isArray(obj(obj(json).result).workers)
}

/** True when `json` has the shape `parseMessages` reads (`result.messages` is an array, maybe empty). */
export function isInboxShape(json: unknown): boolean {
  return Array.isArray(obj(obj(json).result).messages)
}
