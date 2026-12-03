// Sample snapshots shared by the panel tests and `plugin check` scenarios. Never loaded by Orca.
import type { AgentView, LaunchableAgent, Snapshot } from './protocol'

const now = Date.now()

const launchableAgents: LaunchableAgent[] = [
  { id: 'claude', label: 'Claude' },
  { id: 'codex', label: 'Codex' }
]

function agentRow(over: Partial<AgentView> & Pick<AgentView, 'key' | 'state' | 'column'>): AgentView {
  return {
    workspaceId: 'w1',
    workspaceName: 'main',
    branch: 'main',
    terminalId: null,
    sessionId: null,
    agent: 'claude',
    title: null,
    since: now - 5 * 60_000,
    outcome: null,
    subagents: [],
    messages: [],
    linkGroup: null,
    lastMessage: null,
    refs: [],
    ...over
  }
}

export const busySnapshot: Snapshot = {
  status: 'ready',
  projects: [
    {
      id: 'p1',
      name: 'Acme Web',
      canCreateWorktree: true,
      hostId: 'local',
      counts: { attention: 2, working: 1, completed: 1 },
      workspaces: [
        { id: 'w1', name: 'main', branch: 'main' },
        { id: 'w2', name: 'login fix', branch: 'fix/login' }
      ],
      agents: [
        agentRow({
          key: 's:a',
          sessionId: 'a',
          state: 'blocked',
          column: 'attention',
          title: 'Fix login redirect',
          branch: 'fix/login',
          terminalId: 't1',
          linkGroup: 1,
          subagents: [
            { id: 'w:1', kind: 'worker', label: 'Refactor store', agent: 'codex', status: 'running', since: now - 60_000, sessionId: 'c' },
            { id: 'c:1', kind: 'claude-subagent', label: 'Map the auth flow (Explore)', agent: 'claude', status: 'done', since: now - 120_000, sessionId: null }
          ],
          messages: [
            { id: 'm1', direction: 'in', type: 'question', subject: 'Which session store should I keep?', peerSessionId: 'c', peerLabel: 'Refactor store', at: now - 30_000, needsReply: true },
            { id: 'm2', direction: 'out', type: 'dispatch', subject: 'Refactor the session store', peerSessionId: 'c', peerLabel: 'Refactor store', at: now - 600_000, needsReply: false }
          ]
        }),
        agentRow({ key: 's:b', state: 'waiting', column: 'attention', agent: 'aider', title: 'Migrate payments', branch: 'feat/payments' }),
        agentRow({ key: 's:c', sessionId: 'c', state: 'working', column: 'working', agent: 'codex', title: 'Refactor store', branch: 'feat/store-refactor', since: now - 12 * 60_000, linkGroup: 1 }),
        agentRow({ key: 's:d', state: 'done', column: 'completed', title: 'Add tests', branch: 'fix/tests', terminalId: 't4', outcome: 'failure' })
      ]
    },
    {
      id: 'p2',
      name: 'Billing API',
      canCreateWorktree: true,
      hostId: 'ssh:build-box',
      counts: { attention: 0, working: 1, completed: 0 },
      workspaces: [{ id: 'w3', name: 'password-change', branch: 'feat/password-change' }],
      agents: [
        agentRow({ key: 's:e', state: 'working', column: 'working', agent: 'codex', workspaceName: 'Allow changing the password without the current one', branch: 'feat/password-change' })
      ]
    },
    { id: 'p3', name: 'Marketing Site', counts: { attention: 0, working: 0, completed: 0 }, agents: [], workspaces: [], canCreateWorktree: false, hostId: null }
  ],
  totals: { attention: 2, working: 2, completed: 1 },
  warnings: [],
  error: null,
  syncedAt: now,
  launchableAgents
}

export const emptySnapshot: Snapshot = {
  status: 'ready',
  projects: [{ id: 'p3', name: 'Marketing Site', counts: { attention: 0, working: 0, completed: 0 }, agents: [], workspaces: [], canCreateWorktree: false, hostId: null }],
  totals: { attention: 0, working: 0, completed: 0 },
  warnings: [],
  error: null,
  syncedAt: now,
  launchableAgents
}

export const errorSnapshot: Snapshot = {
  status: 'error',
  projects: [],
  totals: { attention: 0, working: 0, completed: 0 },
  warnings: [],
  error: 'Could not read projects and workspaces (unavailable: starting)',
  syncedAt: null,
  launchableAgents: []
}

export const partialSnapshot: Snapshot = {
  ...busySnapshot,
  warnings: ['Could not read agents in "main" (action_failed: boom); showing what was last known.']
}

/** A project whose agent has waited longer than LONG_WAIT_MS, and one that has not. */
export const longWaitSnapshot: Snapshot = {
  ...busySnapshot,
  projects: [
    {
      ...busySnapshot.projects[0],
      agents: busySnapshot.projects[0].agents.map((a) =>
        a.key === 's:a' ? { ...a, since: now - 25 * 60_000 } : a
      )
    },
    busySnapshot.projects[1]
  ]
}

/** The project with agents needing attention is listed second: Attention first must lift it. */
export const attentionLastSnapshot: Snapshot = {
  ...busySnapshot,
  projects: [busySnapshot.projects[1], busySnapshot.projects[0]]
}
