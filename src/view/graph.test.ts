import { assert, test } from 'orca/testing'
import { busySnapshot } from '../fixtures'
import type { AgentView, ProjectView, RefView, Snapshot } from '../protocol'
import { buildGraph, type GraphEdge, type GraphNode } from './graph'

function agent(over: Partial<AgentView> & Pick<AgentView, 'key'>): AgentView {
  return {
    workspaceId: 'w1',
    workspaceName: 'main',
    branch: 'main',
    terminalId: null,
    sessionId: null,
    agent: 'claude',
    title: null,
    state: 'working',
    column: 'working',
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
const ids = (nodes: GraphNode[]) => nodes.map((n) => n.id).sort()
const edgePairs = (edges: GraphEdge[], kind?: GraphEdge['kind']) =>
  edges
    .filter((e) => kind === undefined || e.kind === kind)
    .map((e) => `${e.source}>${e.target}`)
    .sort()
const opts = { hideEmpty: true }

const pr = (n: number): RefView => ({ kind: 'pr', label: `#${n}`, title: `PR ${n}`, url: `https://example.test/pr/${n}` })

test('a worktree with a single agent has no node: the project links straight to the agent', () => {
  const g = buildGraph(snap([project('p1', [agent({ key: 's:a', workspaceId: 'w1' }), agent({ key: 's:b', workspaceId: 'w2' })])]), opts)
  assert.deepEqual(ids(g.nodes), ['a:s:a', 'a:s:b', 'p:p1'])
  assert.deepEqual(edgePairs(g.edges, 'structure'), ['p:p1>a:s:a', 'p:p1>a:s:b'])
})

test('a worktree with two or more agents gets a node between the project and its agents', () => {
  const g = buildGraph(
    snap([project('p1', [agent({ key: 's:a', workspaceId: 'w1' }), agent({ key: 's:b', workspaceId: 'w1' }), agent({ key: 's:c', workspaceId: 'w2' })])]),
    opts
  )
  assert.deepEqual(ids(g.nodes), ['a:s:a', 'a:s:b', 'a:s:c', 'p:p1', 'w:w1'])
  assert.deepEqual(edgePairs(g.edges, 'structure'), ['p:p1>a:s:c', 'p:p1>w:w1', 'w:w1>a:s:a', 'w:w1>a:s:b'])
  const worktree = g.nodes.find((n) => n.id === 'w:w1')
  assert.equal(worktree?.kind, 'worktree')
  assert.equal(worktree?.label, 'main')
})

test('PRs and issues hang from the agent of a single-agent worktree and from the node of a shared one', () => {
  const g = buildGraph(
    snap([
      project('p1', [
        agent({ key: 's:a', workspaceId: 'w1', refs: [pr(1)] }),
        agent({ key: 's:b', workspaceId: 'w2', refs: [pr(2), pr(3)] }),
        agent({ key: 's:c', workspaceId: 'w2', refs: [pr(2), pr(3)] })
      ])
    ]),
    opts
  )
  assert.deepEqual(
    edgePairs(g.edges, 'structure').filter((e) => e.includes('>r:')),
    ['a:s:a>r:https://example.test/pr/1', 'w:w2>r:https://example.test/pr/2', 'w:w2>r:https://example.test/pr/3']
  )
  const ref = g.nodes.find((n) => n.id === 'r:https://example.test/pr/1')
  assert.equal(ref?.kind, 'ref')
  assert.equal(ref?.label, '#1')
  assert.equal(ref?.url, 'https://example.test/pr/1')
})

test('a coordinator is linked to its listed workers by a structure edge; unlisted workers add nothing', () => {
  const coordinator = agent({
    key: 's:a',
    sessionId: 'a',
    workspaceId: 'w1',
    subagents: [
      { id: '1', kind: 'worker', label: 'W', agent: 'codex', status: 'running', since: null, sessionId: 'b' },
      { id: '2', kind: 'worker', label: 'Gone', agent: 'codex', status: 'done', since: null, sessionId: 'zzz' },
      { id: '3', kind: 'claude-subagent', label: 'Explore', agent: 'claude', status: 'done', since: null, sessionId: 'b' }
    ]
  })
  const g = buildGraph(snap([project('p1', [coordinator, agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2' })])]), opts)
  assert.deepEqual(edgePairs(g.edges, 'structure'), ['a:s:a>a:s:b', 'p:p1>a:s:a'])
  assert.deepEqual(edgePairs(g.edges, 'relation'), [])
})

test('message peers are linked once, whichever direction the messages went, and never twice with a worker edge', () => {
  const msg = (id: string, direction: 'in' | 'out', peer: string) => ({
    id,
    direction,
    type: 'status',
    subject: '',
    peerSessionId: peer,
    peerLabel: peer,
    at: 0,
    needsReply: false
  })
  const a = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', messages: [msg('1', 'out', 'b'), msg('2', 'out', 'b'), msg('3', 'in', 'nobody')] })
  const b = agent({
    key: 's:b',
    sessionId: 'b',
    workspaceId: 'w2',
    messages: [msg('4', 'in', 'a')],
    subagents: [{ id: '9', kind: 'worker', label: 'A', agent: 'claude', status: 'running', since: null, sessionId: 'a' }]
  })
  const c = agent({ key: 's:c', sessionId: 'c', workspaceId: 'w3', messages: [msg('5', 'in', 'a')] })
  const g = buildGraph(snap([project('p1', [a, b, c])]), opts)
  // a-b is already the structure edge b > a; the messages add only a-c.
  assert.deepEqual(edgePairs(g.edges, 'structure').filter((e) => e.startsWith('a:')), ['a:s:b>a:s:a'])
  assert.deepEqual(edgePairs(g.edges, 'relation'), ['a:s:a>a:s:c'])
})

test('hide empty drops projects without agents; otherwise they stay as lone nodes', () => {
  const projects = busySnapshot.projects
  const hidden = buildGraph(snap(projects), { hideEmpty: true })
  assert.equal(hidden.nodes.some((n) => n.id === 'p:p3'), false)
  const shown = buildGraph(snap(projects), { hideEmpty: false })
  assert.equal(shown.nodes.some((n) => n.id === 'p:p3'), true)
  assert.equal(shown.edges.some((e) => e.source === 'p:p3' || e.target === 'p:p3'), false)
})

test('agent nodes carry what the renderer needs: key, column, kind and a title-or-workspace label', () => {
  const g = buildGraph(
    snap([project('p1', [agent({ key: 's:a', title: 'Fix login', column: 'attention', agent: 'codex' }), agent({ key: 's:b', workspaceId: 'w2', workspaceName: 'wt' })])]),
    opts
  )
  const a = g.nodes.find((n) => n.id === 'a:s:a')
  assert.equal(a?.label, 'Fix login')
  assert.equal(a?.column, 'attention')
  assert.equal(a?.agentKind, 'codex')
  assert.equal(a?.key, 's:a')
  assert.equal(g.nodes.find((n) => n.id === 'a:s:b')?.label, 'wt')
  assert.equal(g.nodes.find((n) => n.id === 'p:p1')?.size, 'lg')
})

test('a lineage worker (worktree child agent) hangs from its coordinator', () => {
  const coordinator = agent({
    key: 's:a',
    sessionId: 'a',
    workspaceId: 'w1',
    subagents: [{ id: 'l:s:b', kind: 'worker', label: 'Child', agent: 'codex', status: 'running', since: 1, sessionId: 'b' }]
  })
  const g = buildGraph(snap([project('p1', [coordinator, agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2' })])]), opts)
  assert.equal(g.nodes.find((n) => n.id === 'a:s:b')?.parentId, 'a:s:a')
  assert.deepEqual(edgePairs(g.edges, 'relation'), [])
})

const workerOf = (sessionId: string) => ({ id: `l:${sessionId}`, kind: 'worker' as const, label: 'W', agent: 'codex', status: 'running' as const, since: 1, sessionId })

test('a worker hangs from its coordinator: parent, structure edge, no dashed duplicate, refs stay on the worker', () => {
  const coordinator = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', subagents: [workerOf('b')] })
  const worker = agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2', refs: [pr(7)] })
  const g = buildGraph(snap([project('p1', [coordinator, worker])]), opts)
  assert.equal(g.nodes.find((n) => n.id === 'a:s:b')?.parentId, 'a:s:a')
  assert.deepEqual(edgePairs(g.edges, 'structure'), ['a:s:a>a:s:b', 'a:s:b>r:https://example.test/pr/7', 'p:p1>a:s:a'])
  assert.deepEqual(edgePairs(g.edges, 'relation'), [])
  assert.equal(g.nodes.find((n) => n.id === 'r:https://example.test/pr/7')?.parentId, 'a:s:b')
})

test('other relation edges stay when a worker hangs from its coordinator', () => {
  const coordinator = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', subagents: [workerOf('b')] })
  const msg = { id: '1', direction: 'out' as const, type: 'status', subject: '', peerSessionId: 'c', peerLabel: 'c', at: 0, needsReply: false }
  const g = buildGraph(
    snap([project('p1', [{ ...coordinator, messages: [msg] }, agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2' }), agent({ key: 's:c', sessionId: 'c', workspaceId: 'w3' })])]),
    opts
  )
  assert.deepEqual(edgePairs(g.edges, 'relation'), ['a:s:a>a:s:c'])
})

test('a worktree node is made only from the remaining non-worker agents', () => {
  const coordinator = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', subagents: [workerOf('b')] })
  const worker = agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2' })
  const sibling = agent({ key: 's:c', sessionId: 'c', workspaceId: 'w2' })
  const g = buildGraph(snap([project('p1', [coordinator, worker, sibling])]), opts)
  // w2 keeps only s:c once s:b hangs from its coordinator: single-agent collapse applies.
  assert.deepEqual(ids(g.nodes), ['a:s:a', 'a:s:b', 'a:s:c', 'p:p1'])
  assert.deepEqual(edgePairs(g.edges, 'structure'), ['a:s:a>a:s:b', 'p:p1>a:s:a', 'p:p1>a:s:c'])
  // With two remaining agents the worktree node stays and the worker is not under it.
  const other = agent({ key: 's:d', sessionId: 'd', workspaceId: 'w2' })
  const g2 = buildGraph(snap([project('p1', [coordinator, worker, sibling, other])]), opts)
  assert.deepEqual(edgePairs(g2.edges, 'structure'), ['a:s:a>a:s:b', 'p:p1>a:s:a', 'p:p1>w:w2', 'w:w2>a:s:c', 'w:w2>a:s:d'])
})

test('a worker of several coordinators hangs from the first in snapshot order', () => {
  const first = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', subagents: [workerOf('c')] })
  const second = agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2', subagents: [workerOf('c')] })
  const g = buildGraph(snap([project('p1', [first, second, agent({ key: 's:c', sessionId: 'c', workspaceId: 'w3' })])]), opts)
  assert.equal(g.nodes.find((n) => n.id === 'a:s:c')?.parentId, 'a:s:a')
  assert.deepEqual(edgePairs(g.edges, 'structure').filter((e) => e.endsWith('>a:s:c')), ['a:s:a>a:s:c'])
})

test('coordinator chains nest, and a cycle falls back to the project for the second link', () => {
  const a = agent({ key: 's:a', sessionId: 'a', workspaceId: 'w1', subagents: [workerOf('b')] })
  const b = agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2', subagents: [workerOf('c')] })
  const c = agent({ key: 's:c', sessionId: 'c', workspaceId: 'w3' })
  const chain = buildGraph(snap([project('p1', [c, b, a])]), opts)
  assert.deepEqual(edgePairs(chain.edges, 'structure'), ['a:s:a>a:s:b', 'a:s:b>a:s:c', 'p:p1>a:s:a'])
  const loop = buildGraph(
    snap([project('p1', [{ ...a, subagents: [workerOf('b')] }, { ...agent({ key: 's:b', sessionId: 'b', workspaceId: 'w2' }), subagents: [workerOf('a')] }])]),
    opts
  )
  assert.deepEqual(edgePairs(loop.edges, 'structure'), ['a:s:a>a:s:b', 'p:p1>a:s:a'])
})
