// Data the host API does not expose, from Orca's own CLI: orchestration workers and mail, each
// agent's last reply, the PRs and issues linked to worktrees, and which agents are installed.
// Each source fails on its own, and valid JSON in an unexpected shape is reported apart from an
// empty answer, so a changed CLI output never looks like "nothing to show".
import { findOrcaCli, runOrcaCli, type ReadOnlyCommand } from '../orca-cli'
import {
  buildOrchestration,
  isInboxShape,
  isWorkerListShape,
  parseMessages,
  parseWorkers,
  type OrchestrationView
} from '../orchestration'
import type { LaunchableAgent, RefView } from '../protocol'
import {
  isAgentListShape,
  isInstalledShape,
  isWorktreeListShape,
  parseAgentList,
  parseInstalledAgents,
  parseWorktreeLineage,
  parseWorktreeRefs,
  type ListedAgent,
  type WorktreeLineage
} from '../workspace-extras'
import { describe } from './util'

/**
 * How the worker finds and runs the Orca CLI. Tests replace these before `mountWorker` (and
 * restore them after) to drive the real data path without a process.
 */
export const cliDeps: {
  find: () => string | null
  run: (cli: string, command: ReadOnlyCommand) => Promise<unknown>
} = { find: () => findOrcaCli(), run: runOrcaCli }

/** Mailbox messages older than this are not shown (ms). */
const MESSAGE_WINDOW_MS = 48 * 60 * 60_000
/** Most messages and workers shown per session. */
const PER_SESSION = 8

const shapeWarning = (command: string, hidden: string) =>
  `Orca CLI output for \`orca ${command}\` changed shape; ${hidden}.`

export class CliData {
  orchestration: OrchestrationView | null = null
  listedAgents: ListedAgent[] = []
  refs = new Map<string, RefView[]>()
  /** Child workspace id → the worktree it was created from. */
  lineage = new Map<string, WorktreeLineage>()
  /** Null until Orca's CLI named them; the caller falls back to Claude and Codex. */
  installed: LaunchableAgent[] | null = null
  /** Why part of this data is missing, from the latest read. */
  warnings: string[] = []

  constructor(
    private readonly cli: string | null,
    private readonly log: (message: string) => void
  ) {}

  async read(sessions: ReadonlyMap<string, { title: string; agent: string | null }>): Promise<void> {
    const cli = this.cli
    if (!cli) {
      this.orchestration = null
      this.warnings = [
        'Orca CLI not found next to Orca: orchestration, last replies and linked PRs are hidden.'
      ]
      return
    }
    const run = (command: ReadOnlyCommand) => cliDeps.run(cli, command)
    const [workers, inbox, agents, worktrees, installed] = await Promise.allSettled([
      run('worker-list'),
      run('inbox'),
      run('agent-list'),
      run('worktree-list'),
      run('agent-installed')
    ])
    const failed: string[] = []
    const warnings: string[] = []

    if (workers.status === 'fulfilled' && inbox.status === 'fulfilled') {
      const workersOk = isWorkerListShape(workers.value)
      const inboxOk = isInboxShape(inbox.value)
      if (!workersOk) warnings.push(shapeWarning('orchestration worker-list', 'orchestration workers are hidden'))
      if (!inboxOk) warnings.push(shapeWarning('orchestration inbox', 'orchestration messages are hidden'))
      this.orchestration = buildOrchestration(
        workersOk ? parseWorkers(workers.value) : [],
        inboxOk ? parseMessages(inbox.value) : [],
        { now: Date.now(), windowMs: MESSAGE_WINDOW_MS, perSession: PER_SESSION, sessions }
      )
    } else {
      const reason = workers.status === 'rejected' ? workers.reason : (inbox as PromiseRejectedResult).reason
      failed.push(`orchestration (${describe(reason)})`)
    }

    if (agents.status === 'fulfilled') {
      if (isAgentListShape(agents.value)) this.listedAgents = parseAgentList(agents.value)
      else {
        this.listedAgents = []
        warnings.push(shapeWarning('agent list', 'last replies are hidden'))
      }
    } else failed.push(`last replies (${describe(agents.reason)})`)

    if (worktrees.status === 'fulfilled') {
      if (isWorktreeListShape(worktrees.value)) {
        this.refs = parseWorktreeRefs(worktrees.value)
        this.lineage = parseWorktreeLineage(worktrees.value)
      } else {
        this.refs = new Map()
        this.lineage = new Map()
        warnings.push(shapeWarning('worktree list', 'linked PRs, issues and worktree lineage are hidden'))
      }
    } else failed.push(`linked PRs and issues (${describe(worktrees.reason)})`)

    if (installed.status === 'fulfilled') {
      if (isInstalledShape(installed.value)) this.installed = parseInstalledAgents(installed.value)
      else {
        this.installed = null
        warnings.push(shapeWarning('agent installed', 'the create-worktree form offers Claude and Codex'))
      }
    } else {
      // Older Orca versions have no such command: the fallback list is a normal answer.
      this.log(`orca agent installed failed: ${describe(installed.reason)}`)
    }

    if (failed.length > 0) warnings.unshift(`Could not read ${failed.join(', ')}; showing what was last known.`)
    this.warnings = warnings
  }
}
