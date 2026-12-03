// The pane key -> session id map, learned from `agent.status.changed`. Persisting it lets last
// replies match exactly after a worker restart. A storage failure never breaks the worker.
import type { OrcaWorkerApi } from 'orca/worker'
import { STORAGE_KEYS } from '../protocol'
import { describe } from './util'

/** Most entries kept; the oldest are dropped first. */
export const MAX_PANES = 500
/** Writes are at most this often (ms). */
const WRITE_INTERVAL_MS = 10_000

export class PaneStore {
  private map = new Map<string, string>()
  private lastWrite = 0
  private dirty = false
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly storage: OrcaWorkerApi['storage'],
    private readonly log: (message: string) => void,
    private readonly options: { now?: () => number; intervalMs?: number } = {}
  ) {}

  get entries(): ReadonlyMap<string, string> {
    return this.map
  }

  async load(): Promise<void> {
    try {
      const value = await this.storage.get(STORAGE_KEYS.paneToSession)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return
      for (const [pane, session] of Object.entries(value)) {
        if (typeof session === 'string' && !this.map.has(pane)) this.map.set(pane, session)
      }
      this.trim()
    } catch (error) {
      this.log(`Could not read the saved pane map (${describe(error)}).`)
    }
  }

  set(paneKey: string, sessionId: string): void {
    if (this.map.get(paneKey) === sessionId) return
    this.map.delete(paneKey) // re-inserting moves it to the newest position
    this.map.set(paneKey, sessionId)
    this.trim()
    this.dirty = true
    this.schedule()
  }

  /** Writes now when something changed; used on shutdown. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    await this.write()
  }

  private trim(): void {
    while (this.map.size > MAX_PANES) this.map.delete(this.map.keys().next().value as string)
  }

  private now(): number {
    return (this.options.now ?? Date.now)()
  }

  /** The first change writes at once; later ones collapse into one write per interval. */
  private schedule(): void {
    if (this.timer) return
    const wait = Math.max(0, this.lastWrite + (this.options.intervalMs ?? WRITE_INTERVAL_MS) - this.now())
    this.timer = setTimeout(() => {
      this.timer = null
      void this.write()
    }, wait)
    ;(this.timer as { unref?: () => void }).unref?.()
  }

  private async write(): Promise<void> {
    if (!this.dirty) return
    this.dirty = false
    this.lastWrite = this.now()
    try {
      await this.storage.set(STORAGE_KEYS.paneToSession, Object.fromEntries(this.map))
    } catch (error) {
      this.dirty = true
      this.log(`Could not save the pane map (${describe(error)}).`)
    }
  }
}
