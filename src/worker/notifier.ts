// Optional desktop notification when an agent starts needing a person. Off unless the panel's
// header toggle (`notifyOnAttention` in the plugin storage) is on.
import type { OrcaWorkerApi } from 'orca/worker'
import { agentLabel } from '../domain'
import { detectNewWaits } from '../notify'
import { STORAGE_KEYS, type Snapshot } from '../protocol'
import { describe } from './util'

export class Notifier {
  private enabled = false
  /** Null until the first ready snapshot, which is only a baseline. */
  private known: Map<string, number> | null = null
  /** Keys in the queue at the last snapshot, to tell a wait changing kind from a new wait. */
  private waiting: ReadonlySet<string> = new Set()
  private subscription: { dispose(): void } | null = null

  constructor(private readonly orca: OrcaWorkerApi) {}

  async start(): Promise<void> {
    await this.reload()
    try {
      this.subscription = this.orca.storage.onDidChange(({ key }) => {
        if (key === STORAGE_KEYS.notifyOnAttention) void this.reload()
      })
    } catch (error) {
      this.orca.log(`Could not watch the notification setting (${describe(error)}).`)
    }
  }

  private async reload(): Promise<void> {
    try {
      this.enabled = (await this.orca.storage.get(STORAGE_KEYS.notifyOnAttention)) === true
    } catch (error) {
      this.orca.log(`Could not read the notification setting (${describe(error)}).`)
    }
  }

  /** Called for every published snapshot. Never awaits the host: a slow toast must not stall a sync. */
  observe(snapshot: Snapshot): void {
    if (snapshot.status !== 'ready') return
    // A partial read may miss agents that are already waiting: it must not become the baseline.
    const partial = snapshot.warnings.some((w) => w.startsWith('Could not read agents') || w.startsWith('Last refresh failed'))
    if (partial && this.known === null) return
    const rows = snapshot.projects.flatMap((project) =>
      project.agents
        .filter((a) => a.column === 'attention')
        .map((a) => ({
          key: a.key,
          since: a.since,
          agent: a.agent,
          title: a.title ?? a.workspaceName,
          project: project.name
        }))
    )
    const step = detectNewWaits(this.known, rows, this.waiting)
    this.known = step.next
    this.waiting = new Set(rows.map((r) => r.key))
    if (!this.enabled) return
    for (const row of step.fresh) {
      this.orca.host
        .call('notifications.show', {
          title: `${agentLabel(row.agent)} needs you`,
          body: `${row.title} · ${row.project}`
        })
        .catch((error: unknown) => this.orca.log(`notifications.show failed: ${describe(error)}`))
    }
  }

  dispose(): void {
    this.subscription?.dispose()
    this.subscription = null
  }
}
