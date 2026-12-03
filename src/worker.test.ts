// Runs src/worker.ts's activate(orca) over a mock host that answers like Orca 1.4.287 did.
import { assert, hostError, mockHost, mountWorker, test } from 'orca/testing'
import type { RawAgent } from './domain'
import * as main from './worker'

type Fixture = { agents: Record<string, RawAgent[]>; failing?: Set<string> }

function orcaLike(fixture: Fixture) {
  return mockHost({
    results: {
      'project.list': {
        projects: [
          { id: 'p1', name: 'App', kind: 'git', hostId: 'local', path: 'C:/app' },
          { id: 'p2', name: 'Docs', kind: 'git', hostId: 'local', path: 'C:/docs' }
        ],
        truncated: false
      },
      'workspace.list': {
        workspaces: [
          { id: 'w1', kind: 'worktree', name: 'main', project: 'App', projectId: 'p1', path: 'C:/app', branch: 'main', hostId: 'local' },
          { id: 'w2', kind: 'worktree', name: 'fix', project: 'App', projectId: 'p1', path: 'C:/wt/fix', branch: 'fix/login', hostId: 'local' },
          { id: 'w3', kind: 'worktree', name: 'main', project: 'Docs', projectId: 'p2', path: 'C:/docs', branch: 'main', hostId: 'local' }
        ],
        truncated: false
      },
      'agents.list': ({ workspaceId }: { workspaceId: string }) => {
        if (fixture.failing?.has(workspaceId)) throw hostError('action_failed', 'boom')
        return { agents: fixture.agents[workspaceId] ?? [] }
      },
      'terminal.focus': { focused: true },
      'terminal.close': { closed: true },
      'workspace.open': { opened: true },
      'statusBar.update': { ok: true },
      'agent.listSessions': (params?: { workspaceId?: string }) => ({
        sessions: params?.workspaceId
          ? []
          : [{ sessionId: 'a', agent: 'claude', title: 'Real session title', workspaceId: 'w1', hostId: 'local', branch: 'main', createdAt: 1, updatedAt: 2, messageCount: 3, totalTokens: 4, running: true }],
        truncated: false
      })
    }
  })
}

const agent = (over: Partial<RawAgent>): RawAgent => ({
  terminalId: null,
  title: null,
  agent: 'claude',
  state: 'working',
  stateStartedAt: 100,
  sessionId: 's',
  task: null,
  ...over
})

test('groups every agent of every workspace under its project and updates the status bar', async () => {
  const host = orcaLike({
    agents: {
      w1: [agent({ sessionId: 'a', state: 'blocked', terminalId: 't1' })],
      w2: [agent({ sessionId: 'b', state: 'working', agent: 'codex' })],
      w3: [agent({ sessionId: 'c', state: 'done' })]
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('supervisor.snapshot')
  assert.equal(snap.status, 'ready')
  assert.deepEqual(
    snap.projects.map((p) => [p.name, p.counts]),
    [
      ['App', { attention: 1, working: 1, completed: 0 }],
      ['Docs', { attention: 0, working: 0, completed: 1 }]
    ]
  )
  assert.deepEqual(snap.totals, { attention: 1, working: 1, completed: 1 })
  const bar = host.callsOf('statusBar.update').at(-1) as { text: string; tone: string }
  assert.equal(bar.text, '1 attention · 1 working · 1 done')
  assert.equal(bar.tone, 'warning')
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('a status event moves the agent between columns without a re-read', async () => {
  const fixture: Fixture = { agents: { w1: [agent({ sessionId: 'a', state: 'working' })] } }
  const worker = await mountWorker(main, { host: orcaLike(fixture) })
  await worker.request('supervisor.snapshot')
  const reads = worker.host.callsOf('agents.list').length
  await worker.emit('agent.status.changed', {
    workspaceId: 'internal',
    workspaceListId: 'w1',
    paneKey: 'pane',
    sessionId: 'a',
    state: 'waiting',
    receivedAt: 500
  })
  const last = worker.posts.at(-1) as { event: string; payload: { totals: unknown } }
  assert.equal(last.event, 'supervisor.changed')
  assert.deepEqual(last.payload.totals, { attention: 1, working: 0, completed: 0 })
  assert.equal(worker.host.callsOf('agents.list').length, reads)
  await worker.deactivate()
})

test('one workspace failing keeps the others and reports partial data', async () => {
  const worker = await mountWorker(main, {
    host: orcaLike({ agents: { w1: [agent({ sessionId: 'a' })] }, failing: new Set(['w3']) })
  })
  const snap = await worker.request('supervisor.snapshot')
  assert.equal(snap.status, 'ready')
  assert.equal(snap.totals.working, 1)
  const agentWarnings = snap.warnings.filter((x) => x.startsWith('Could not read agents'))
  assert.equal(agentWarnings.length, 1)
  assert.match(agentWarnings[0], /Could not read agents in "main"/)
  await worker.deactivate()
})

test('close re-checks the state and refuses an agent that is working again', async () => {
  const fixture: Fixture = { agents: { w1: [agent({ sessionId: 'a', state: 'done', terminalId: 't1' })] } }
  const worker = await mountWorker(main, { host: orcaLike(fixture) })
  await worker.request('supervisor.snapshot')
  fixture.agents.w1 = [agent({ sessionId: 'a', state: 'working', terminalId: 't1', stateStartedAt: 900 })]
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.deepEqual(result, { ok: false, reason: 'Not closed: the agent is working.' })
  assert.equal(worker.host.callsOf('terminal.focus').length, 0)
  assert.equal(worker.host.callsOf('terminal.close').length, 0)
  await worker.deactivate()
})

test('close focuses the terminal, checks again, then closes a done agent', async () => {
  const fixture: Fixture = { agents: { w2: [agent({ sessionId: 'a', state: 'done', terminalId: 't7' })] } }
  const worker = await mountWorker(main, { host: orcaLike(fixture) })
  await worker.request('supervisor.snapshot')
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(
    worker.host.callsOf('terminal.focus'),
    [{ terminalId: 't7' }]
  )
  assert.deepEqual(
    worker.host.callsOf('terminal.close'),
    [{ terminalId: 't7' }]
  )
  await worker.deactivate()
})

test('close is refused for agents without a terminal and never touches terminals', async () => {
  const worker = await mountWorker(main, {
    host: orcaLike({ agents: { w1: [agent({ sessionId: 'a', state: 'done', terminalId: null })] } })
  })
  await worker.request('supervisor.snapshot')
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.equal(result.ok, false)
  assert.equal(worker.host.callsOf('terminal.close').length, 0)
  await worker.deactivate()
})

test('open focuses a terminal agent and opens the workspace of a chat agent', async () => {
  const worker = await mountWorker(main, {
    host: orcaLike({
      agents: {
        w1: [agent({ sessionId: 'a', terminalId: 't1' })],
        w3: [agent({ sessionId: 'b', terminalId: null })]
      }
    })
  })
  await worker.request('supervisor.snapshot')
  assert.deepEqual(await worker.request('supervisor.open', { key: 's:a' }), { ok: true })
  assert.deepEqual(await worker.request('supervisor.open', { key: 's:b' }), { ok: true })
  assert.deepEqual(
    worker.host.callsOf('workspace.open'),
    [{ workspaceId: 'w3' }]
  )
  assert.equal(worker.host.callsOf('terminal.focus').length, 1)
  await worker.deactivate()
})

test('a failing workspace list yields an error snapshot', async () => {
  const host = mockHost({
    results: {
      'project.list': () => {
        throw hostError('unavailable', 'starting')
      },
      'workspace.list': { workspaces: [], truncated: false },
      'statusBar.update': { ok: true }
    }
  })
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('supervisor.snapshot')
  assert.equal(snap.status, 'error')
  assert.match(snap.error ?? '', /unavailable/)
  await worker.deactivate()
})

test('a failed status bar update is retried on the next refresh', async () => {
  let calls = 0
  const host = mockHost({
    results: {
      'project.list': { projects: [], truncated: false },
      'workspace.list': { workspaces: [], truncated: false },
      'statusBar.update': () => {
        calls += 1
        if (calls === 1) throw hostError('consent_required', 'reloading')
        return { ok: true }
      }
    }
  })
  const worker = await mountWorker(main, { host })
  await worker.request('supervisor.snapshot')
  await worker.request('supervisor.refresh')
  assert.equal(calls, 2)
  await worker.deactivate()
})

test('close refuses when Orca cannot confirm the state, even if the cached row says done', async () => {
  const fixture: Fixture = { agents: { w1: [agent({ sessionId: 'a', state: 'done', terminalId: 't1' })] } }
  const worker = await mountWorker(main, { host: orcaLike(fixture) })
  await worker.request('supervisor.snapshot')
  fixture.failing = new Set(['w1'])
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.deepEqual(result, { ok: false, reason: 'Could not confirm the agent is done, so it was not closed.' })
  assert.equal(worker.host.callsOf('terminal.focus').length, 0)
  assert.equal(worker.host.callsOf('terminal.close').length, 0)
  await worker.deactivate()
})

test('close refuses when the agent ran a new turn while its terminal was being focused', async () => {
  const fixture: Fixture = {
    agents: { w1: [agent({ sessionId: 'a', state: 'done', terminalId: 't1', stateStartedAt: 100 })] }
  }
  const host = orcaLike(fixture)
  host.respond('terminal.focus', () => {
    fixture.agents.w1 = [agent({ sessionId: 'a', state: 'done', terminalId: 't1', stateStartedAt: 200 })]
    return { focused: true }
  })
  const worker = await mountWorker(main, { host })
  await worker.request('supervisor.snapshot')
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.deepEqual(result, { ok: false, reason: 'Not closed: the agent ran again meanwhile.' })
  assert.equal(worker.host.callsOf('terminal.close').length, 0)
  await worker.deactivate()
})

test('shows the real session title from Orca history', async () => {
  const worker = await mountWorker(main, { host: orcaLike({ agents: { w1: [agent({ sessionId: 'a' })] } }) })
  const snap = await worker.request('supervisor.snapshot')
  assert.equal(snap.projects[0].agents[0].title, 'Real session title')
  await worker.deactivate()
})

test('a Claude Agent tool call in a terminal shows as a running subagent without blocking it', async () => {
  const worker = await mountWorker(main, {
    host: orcaLike({ agents: { w1: [agent({ sessionId: 'a', terminalId: 't1' })] } })
  })
  await worker.request('supervisor.snapshot')
  const decision = await worker.hooks.fire('agent.tool.before', {
    agent: 'claude',
    workspaceId: null,
    terminalId: 't1',
    tool: 'Agent',
    input: { description: 'Explore the repo' },
    callId: 'call-1'
  })
  assert.equal(decision.kind, 'continue')
  const last = worker.posts.at(-1) as { payload: { projects: { agents: { subagents: { label: string; status: string }[] }[] }[] } }
  assert.deepEqual(
    last.payload.projects[0].agents[0].subagents.map((s) => [s.label, s.status]),
    [['Explore the repo', 'running']]
  )
  await worker.deactivate()
})

test('agents unreadable in many workspaces are summed up in one warning', async () => {
  const worker = await mountWorker(main, {
    host: orcaLike({ agents: {}, failing: new Set(['w1', 'w2', 'w3']) })
  })
  const snap = await worker.request('supervisor.snapshot')
  const agentWarnings = snap.warnings.filter((x) => x.startsWith('Could not read agents'))
  assert.deepEqual(agentWarnings, ['Could not read agents in 3 workspaces (action_failed: boom); showing what was last known.'])
  await worker.deactivate()
})

test('a refresh refused while Orca re-applies consent is retried shortly', async () => {
  // Live, both the activation read and the first panel request land inside the consent window.
  let refusals = 2
  const host = mockHost({
    results: {
      'project.list': () => {
        if (refusals-- > 0) throw hostError('consent_required', 'plugin is not enabled with current consent')
        return { projects: [{ id: 'p1', name: 'App', kind: 'git', hostId: 'local', path: 'C:/app' }], truncated: false }
      },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'main', project: 'App', projectId: 'p1', path: 'C:/app', branch: 'main', hostId: 'local' }],
        truncated: false
      },
      'agents.list': { agents: [agent({ sessionId: 'a' })] },
      'statusBar.update': { ok: true },
      'agent.listSessions': { sessions: [], truncated: false }
    }
  })
  // No events: the retry alone must bring the panel back (live, no event follows a reload).
  const worker = await mountWorker(main, { host, events: [] })
  const first = await worker.request('supervisor.snapshot')
  assert.equal(first.status, 'error')
  // No further request: only the worker's own retry can publish a ready snapshot.
  await new Promise((r) => setTimeout(r, 2600))
  const last = worker.posts.at(-1) as { payload: { status: string; totals: { working: number } } }
  assert.equal(last.payload.status, 'ready')
  assert.equal(last.payload.totals.working, 1)
  await worker.deactivate()
})

test('close trusts Orca\'s fresh answer over a newer cached state from an event', async () => {
  // A "done" event stamps the row with its receive time (200); Orca then reports the agent working
  // again with an earlier stateStartedAt (150). The cached "done" must not authorize the close.
  const fixture: Fixture = { agents: { w1: [agent({ sessionId: 'a', state: 'working', terminalId: 't1', stateStartedAt: 100 })] } }
  const worker = await mountWorker(main, { host: orcaLike(fixture), events: ['agent.status.changed'] })
  await worker.request('supervisor.snapshot')
  await worker.emit('agent.status.changed', { workspaceId: null, workspaceListId: 'w1', paneKey: 'p', sessionId: 'a', state: 'done', receivedAt: 200 })
  fixture.agents.w1 = [agent({ sessionId: 'a', state: 'working', terminalId: 't1', stateStartedAt: 150 })]
  const result = await worker.request('supervisor.close', { key: 's:a' })
  assert.deepEqual(result, { ok: false, reason: 'Not closed: the agent is working.' })
  assert.equal(worker.host.callsOf('terminal.close').length, 0)
  await worker.deactivate()
})

test('a tool hook never throws into Orca, even when publishing fails', async () => {
  const host = orcaLike({ agents: { w1: [agent({ sessionId: 'a', terminalId: 't1' })] } })
  const worker = await mountWorker(main, { host })
  await worker.request('supervisor.snapshot')
  host.respond('statusBar.update', () => {
    throw new Error('boom')
  })
  const decision = await worker.hooks.fire('agent.tool.before', {
    agent: 'claude', workspaceId: null, terminalId: 't1', tool: 'Agent', input: { description: 'x' }, callId: 'c1'
  })
  assert.equal(decision.kind, 'continue')
  await worker.deactivate()
})
