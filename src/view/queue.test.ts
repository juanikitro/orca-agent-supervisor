import { assert, test } from 'orca/testing'
import { busySnapshot } from '../fixtures'
import { LONG_WAIT_MS, type AgentView, type MessageView, type ProjectView, type Snapshot } from '../protocol'
import { queueItems, queueSummary } from './queue'

function agent(over: Partial<AgentView> & Pick<AgentView, 'key'>): AgentView {
  return {
    workspaceId: 'w1',
    workspaceName: 'main',
    branch: 'main',
    terminalId: null,
    sessionId: null,
    agent: 'claude',
    title: null,
    state: 'waiting',
    column: 'attention',
    since: 0,
    outcome: null,
    subagents: [],
    messages: [],
    linkGroup: null,
    lastMessage: null,
    refs: [],
    ...over
  }
}

function project(id: string, agents: AgentView[]): ProjectView {
  return { id, name: `Project ${id}`, agents, counts: { attention: 0, working: 0, completed: 0 }, workspaces: [], canCreateWorktree: true, hostId: null }
}

const snap = (projects: ProjectView[]): Snapshot => ({ ...busySnapshot, projects })
const message = (over: Partial<MessageView> & Pick<MessageView, 'id'>): MessageView => ({
  direction: 'in',
  type: 'question',
  subject: 'Which db?',
  peerSessionId: null,
  peerLabel: 'Peer',
  at: 0,
  needsReply: true,
  ...over
})

test('only agents in Needs attention are queued, from every project', () => {
  const items = queueItems(
    snap([
      project('p1', [agent({ key: 'a', since: 5 }), agent({ key: 'b', column: 'working', state: 'working' })]),
      project('p2', [agent({ key: 'c', since: 6, state: 'blocked' }), agent({ key: 'd', column: 'completed', state: 'done' })])
    ]),
    100
  )
  assert.deepEqual(items.map((i) => i.key), ['a', 'c'])
  assert.equal(items[0].projectName, 'Project p1')
  assert.equal(items[1].projectName, 'Project p2')
  assert.equal(items[1].state, 'blocked')
})

test('the longest wait comes first and ties break by key', () => {
  const items = queueItems(
    snap([project('p1', [agent({ key: 'z', since: 50 }), agent({ key: 'b', since: 90 }), agent({ key: 'a', since: 90 }), agent({ key: 'old', since: 10 })])]),
    100
  )
  assert.deepEqual(items.map((i) => i.key), ['old', 'z', 'a', 'b'])
  assert.equal(items[0].waitMs, 90)
})

test('a wait of LONG_WAIT_MS or more is flagged long, a shorter one is not', () => {
  const now = 10 * LONG_WAIT_MS
  const items = queueItems(snap([project('p1', [agent({ key: 'long', since: now - LONG_WAIT_MS }), agent({ key: 'short', since: now - LONG_WAIT_MS + 1 })])]), now)
  const byKey = Object.fromEntries(items.map((i) => [i.key, i.long]))
  assert.deepEqual(byKey, { long: true, short: false })
})

test('unanswered questions are the messages that need a reply', () => {
  const items = queueItems(
    snap([
      project('p1', [
        agent({
          key: 'a',
          messages: [
            message({ id: 'm1', peerLabel: 'Ana', subject: 'Which db?' }),
            message({ id: 'm2', needsReply: false }),
            message({ id: 'm3', direction: 'out', needsReply: false })
          ]
        })
      ])
    ]),
    100
  )
  assert.deepEqual(items[0].questions, [{ peer: 'Ana', subject: 'Which db?' }])
})

test('an item carries its branch, last reply and refs; a missing branch falls back to the workspace name', () => {
  const ref = { kind: 'pr' as const, label: '#1', title: 'PR', url: 'https://example.test/1' }
  const [a, b] = queueItems(
    snap([project('p1', [agent({ key: 'a', since: 1, branch: null, workspaceName: 'wt', lastMessage: 'Need input', refs: [ref] }), agent({ key: 'b', since: 2, branch: 'feat/x' })])]),
    100
  )
  assert.equal(a.where, 'wt')
  assert.equal(a.lastMessage, 'Need input')
  assert.deepEqual(a.refs, [ref])
  assert.equal(b.where, 'feat/x')
})

test('the empty summary counts working and completed agents across projects', () => {
  const s = snap([
    project('p1', [agent({ key: 'a', column: 'working', state: 'working' }), agent({ key: 'b', column: 'completed', state: 'done' })]),
    project('p2', [agent({ key: 'c', column: 'working', state: 'working' }), agent({ key: 'd' })])
  ])
  assert.deepEqual(queueSummary(s), { working: 2, completed: 1 })
  assert.deepEqual(queueItems(snap([project('p1', [agent({ key: 'x', column: 'working', state: 'working' })])]), 1), [])
})
