import { assert, test } from 'orca/testing'
import { buildOrchestration, isInboxShape, isWorkerListShape, parseMessages, parseWorkers } from './orchestration'

const NOW = Date.parse('2026-12-02T14:00:00Z')
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString()

// Shapes as `orca orchestration worker-list --json --full` and `inbox --json --full` print them.
const workersJson = {
  ok: true,
  result: {
    workers: [
      {
        dispatchId: 'ctx_w1',
        taskId: 'task_1',
        runId: 'run_a',
        workerState: 'running',
        dispatchStatus: 'running',
        agentTerminalHandle: 'structworker_aaa',
        resource: { endpointIncarnation: 'structured:sess-worker1' },
        projection: { attention: { requiresAction: false } }
      },
      {
        dispatchId: 'ctx_w2',
        taskId: 'task_2',
        runId: 'run_a',
        workerState: 'stopped',
        dispatchStatus: 'failed',
        agentTerminalHandle: 'structworker_bbb',
        resource: { endpointIncarnation: 'structured:sess-worker2' }
      },
      { taskId: 'no dispatch id: skipped' }
    ]
  }
}

const msg = (over: Record<string, unknown>) => ({
  id: 'm',
  run_id: 'run_a',
  from_handle: 'x',
  to_handle: 'y',
  subject: 'Subject',
  type: 'status',
  read: 1,
  created_at: iso(5),
  payload: null,
  ...over
})

const inboxJson = {
  ok: true,
  result: {
    messages: [
      msg({ id: 'm1', from_handle: 'orca_session_id:sess-coord', to_handle: 'dispatch:ctx_w1', type: 'dispatch', subject: 'Do it' }),
      msg({ id: 'm2', from_handle: 'structworker_aaa', to_handle: 'run:run_a', type: 'question', read: 0, subject: 'Which DB?' }),
      msg({ id: 'm3', from_handle: 'orca_session_id:sess-x', to_handle: 'orca_session_id:sess-y', type: 'status', created_at: iso(60 * 72) }),
      msg({ id: 'bad', created_at: 'not a date' })
    ]
  }
}

const sessions = new Map([
  ['sess-coord', { title: 'Coordinator chat', agent: 'claude' }],
  ['sess-worker1', { title: 'Worker one', agent: 'codex' }]
])

test('parses workers with their own session and a coarse status', () => {
  const workers = parseWorkers(workersJson)
  assert.deepEqual(
    workers.map((w) => [w.dispatchId, w.sessionId, w.status]),
    [
      ['ctx_w1', 'sess-worker1', 'running'],
      ['ctx_w2', 'sess-worker2', 'failed']
    ]
  )
})

test('parses messages and skips rows without a date', () => {
  const messages = parseMessages(inboxJson)
  assert.deepEqual(
    messages.map((m) => m.id),
    ['m1', 'm2', 'm3']
  )
  assert.equal(messages[1].read, false)
})

test('workers become subagents of the session that coordinates their run', () => {
  const view = buildOrchestration(parseWorkers(workersJson), parseMessages(inboxJson), {
    now: NOW,
    windowMs: 48 * 60 * 60_000,
    perSession: 8,
    sessions
  })
  const subs = view.workersBySession.get('sess-coord') ?? []
  assert.deepEqual(
    subs.map((s) => [s.label, s.agent, s.status, s.sessionId]),
    [
      ['Worker one', 'codex', 'running', 'sess-worker1'],
      ['Worker task_2', null, 'failed', 'sess-worker2']
    ]
  )
})

test('messages appear on both ends, unread questions need a reply, old ones are dropped', () => {
  const view = buildOrchestration(parseWorkers(workersJson), parseMessages(inboxJson), {
    now: NOW,
    windowMs: 48 * 60 * 60_000,
    perSession: 8,
    sessions
  })
  const coord = view.messagesBySession.get('sess-coord') ?? []
  assert.deepEqual(
    coord.map((m) => [m.id, m.direction, m.peerLabel, m.needsReply]),
    [
      ['m1', 'out', 'Worker one', false],
      ['m2', 'in', 'Worker one', true]
    ]
  )
  assert.equal(view.messagesBySession.has('sess-x'), false, 'a 72 h old message is outside the window')
})

test('links pair sessions that talked or work together', () => {
  const view = buildOrchestration(parseWorkers(workersJson), parseMessages(inboxJson), {
    now: NOW,
    windowMs: 48 * 60 * 60_000,
    perSession: 8,
    sessions
  })
  const pairs = view.links.map((p) => p.join('|')).sort()
  assert.deepEqual(pairs, ['sess-coord|sess-worker1', 'sess-coord|sess-worker2'])
})

test('a run without a known coordinator leaves its workers unattached', () => {
  const view = buildOrchestration(parseWorkers(workersJson), [], { now: NOW, windowMs: 1, perSession: 8, sessions })
  assert.equal(view.workersBySession.size, 0)
})

test('garbage input yields nothing instead of throwing', () => {
  assert.deepEqual(parseWorkers(null), [])
  assert.deepEqual(parseMessages({ result: { messages: 'x' } }), [])
})

test('shape detection tells an unexpected structure from an empty list', () => {
  assert.equal(isWorkerListShape({ ok: true, result: { workers: [] } }), true)
  assert.equal(isWorkerListShape({ ok: true, result: {} }), false)
  assert.equal(isWorkerListShape({ ok: true, result: { workers: 'x' } }), false)
  assert.equal(isWorkerListShape(null), false)
  assert.equal(isInboxShape({ ok: true, result: { messages: [] } }), true)
  assert.equal(isInboxShape({ ok: true, result: { items: [] } }), false)
  assert.equal(isInboxShape({ ok: true, result: { messages: {} } }), false)
})

test('a long message subject and worker label are capped', () => {
  const long = 'S'.repeat(500)
  const inbox = { result: { messages: [{ id: 'm', run_id: 'run_a', from_handle: 'orca_session_id:a', to_handle: 'dispatch:ctx_w1', subject: long, type: 'dispatch', read: 1, created_at: iso(5), payload: null }] } }
  assert.ok(parseMessages(inbox)[0].subject.length <= 200)
  const view = buildOrchestration(parseWorkers(workersJson), parseMessages(inboxJson), {
    now: NOW,
    windowMs: 48 * 3_600_000,
    perSession: 8,
    sessions: new Map([['sess-worker1', { title: long, agent: 'claude' }]])
  })
  const labels = [...view.workersBySession.values()].flat().map((w) => w.label)
  assert.ok(labels.length > 0 && labels.every((l) => l.length <= 200))
})
