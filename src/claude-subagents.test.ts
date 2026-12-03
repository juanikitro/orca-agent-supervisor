import { assert, test } from 'orca/testing'
import { ClaudeSubagents } from './claude-subagents'

const call = (over: Record<string, unknown> = {}) => ({
  agent: 'claude',
  terminalId: 't1',
  tool: 'Agent',
  callId: 'c1',
  input: { description: 'Map the auth flow', subagent_type: 'Explore' },
  ...over
})

test('an Agent/Task call starts a running subagent and its result finishes it', () => {
  const tracker = new ClaudeSubagents()
  assert.equal(tracker.before(call(), 1000), true)
  assert.deepEqual(
    tracker.forTerminal('t1', 1000).map((s) => [s.label, s.status]),
    [['Map the auth flow (Explore)', 'running']]
  )
  assert.equal(tracker.after(call({ output: { is_error: true } }), 2000), true)
  assert.equal(tracker.forTerminal('t1', 2000)[0].status, 'failed')
})

test('other tools, and calls without a terminal, are ignored', () => {
  const tracker = new ClaudeSubagents()
  assert.equal(tracker.before(call({ tool: 'Bash' }), 1), false)
  assert.equal(tracker.before(call({ terminalId: undefined }), 1), false)
  assert.deepEqual(tracker.forTerminal('t1', 1), [])
})

test('finished subagents fade after 30 minutes; running ones stay', () => {
  const tracker = new ClaudeSubagents()
  tracker.before(call({ callId: 'a' }), 0)
  tracker.before(call({ callId: 'b' }), 0)
  tracker.after(call({ callId: 'a' }), 0)
  const later = tracker.forTerminal('t1', 31 * 60_000)
  assert.deepEqual(
    later.map((s) => s.id),
    ['c:b']
  )
})

test('retain drops terminals no agent uses anymore', () => {
  const tracker = new ClaudeSubagents()
  tracker.before(call(), 0)
  tracker.retain(new Set())
  assert.deepEqual(tracker.forTerminal('t1', 0), [])
})

test('two calls without a callId in the same millisecond get different ids', () => {
  const claude = new ClaudeSubagents()
  assert.equal(claude.before(call({ callId: undefined, input: { description: 'one' } }), 1000), true)
  assert.equal(claude.before(call({ callId: undefined, input: { description: 'two' } }), 1000), true)
  assert.equal(claude.forTerminal('t1', 1000).length, 2)
})

test('a very long subagent description is capped', () => {
  const claude = new ClaudeSubagents()
  claude.before(call({ input: { description: 'D'.repeat(500) } }), 1000)
  assert.ok(claude.forTerminal('t1', 1000)[0].label.length <= 200)
})
