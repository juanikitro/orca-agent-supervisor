import { assert, test } from 'orca/testing'
import { attentionLastSnapshot, busySnapshot, longWaitSnapshot } from '../fixtures'
import { LONG_WAIT_MS, type AgentView } from '../protocol'
import {
  badgeOf,
  cardFacts,
  cardsOf,
  elsewhereCount,
  formatDuration,
  isLongWait,
  listedKeys,
  projectSummary,
  sessionKey,
  visibleProjects
} from './layout'

const names = (ps: { name: string }[]) => ps.map((p) => p.name)
const agents = busySnapshot.projects[0].agents
const byKey = (key: string) => agents.find((a) => a.key === key) as AgentView

test('hides projects without agents by default and shows them on request', () => {
  const opts = { hideEmpty: true, attentionFirst: false }
  assert.deepEqual(names(visibleProjects(busySnapshot.projects, opts)), ['Acme Web', 'Billing API'])
  assert.deepEqual(names(visibleProjects(busySnapshot.projects, { ...opts, hideEmpty: false })), [
    'Acme Web',
    'Billing API',
    'Marketing Site'
  ])
})

test('when no project has an agent nothing is listed', () => {
  const empty = busySnapshot.projects.map((p) => ({ ...p, agents: [] }))
  assert.deepEqual(visibleProjects(empty, { hideEmpty: false, attentionFirst: false }), [])
})

test('Attention first lifts projects that need attention and keeps the rest in order', () => {
  const projects = attentionLastSnapshot.projects
  assert.deepEqual(names(visibleProjects(projects, { hideEmpty: true, attentionFirst: false })), ['Billing API', 'Acme Web'])
  assert.deepEqual(names(visibleProjects(projects, { hideEmpty: true, attentionFirst: true })), ['Acme Web', 'Billing API'])
})

test('chat agents of one worktree in one column share a card; terminal agents keep their own', () => {
  const base = agents[0]
  const chat = (key: string, workspaceId: string) => ({ ...base, key, workspaceId, terminalId: null })
  const cards = cardsOf([chat('a', 'w1'), { ...base, key: 't', workspaceId: 'w1', terminalId: 'term' }, chat('b', 'w1'), chat('c', 'w2')])
  assert.deepEqual(
    cards.map((c) => c.map((a) => a.key)),
    [['a', 'b'], ['t'], ['c']]
  )
})

test('the +N marker counts chat agents of the same worktree on other cards', () => {
  const project = structuredClone(busySnapshot.projects[0])
  const [a, , c] = project.agents
  for (const x of [a, c]) {
    x.workspaceId = 'shared'
    x.terminalId = null
  }
  assert.equal(elsewhereCount(project, [a]), 1)
  assert.equal(elsewhereCount(project, [c]), 1)
  assert.equal(elsewhereCount(project, [project.agents[1]]), 0)
  // A terminal agent is focused exactly: no marker.
  assert.equal(elsewhereCount(project, [{ ...a, terminalId: 't9' }]), 0)
})

test('a wait of 10 minutes or more in Needs attention is a long wait; other columns are not', () => {
  const now = Date.now()
  const waiting = byKey('s:a')
  assert.equal(isLongWait({ ...waiting, since: now - LONG_WAIT_MS }, now), true)
  assert.equal(isLongWait({ ...waiting, since: now - LONG_WAIT_MS + 1000 }, now), false)
  assert.equal(isLongWait({ ...byKey('s:c'), since: now - 60 * 60_000 }, now), false)
  const longs = longWaitSnapshot.projects[0].agents.filter((a) => isLongWait(a, now))
  assert.deepEqual(longs.map((a) => a.key), ['s:a'])
  assert.equal(busySnapshot.projects[0].agents.filter((a) => isLongWait(a, now)).length, 0)
})

test('a failed turn is not shown as a plain success; plain done has no badge', () => {
  assert.deepEqual(badgeOf(byKey('s:d')), { label: 'failed', tone: 'danger' })
  assert.deepEqual(badgeOf(byKey('s:a')), { label: 'blocked', tone: 'danger' })
  assert.deepEqual(badgeOf(byKey('s:b')), { label: 'waiting', tone: 'warning' })
  assert.equal(badgeOf(byKey('s:c')), null)
  const done = { ...byKey('s:d') }
  assert.equal(badgeOf({ ...done, outcome: null }), null)
  assert.equal(badgeOf({ ...done, outcome: 'success' }), null)
  assert.deepEqual(badgeOf({ ...done, outcome: 'cancellation' }), { label: 'cancelled', tone: 'neutral' })
  assert.deepEqual(badgeOf({ ...done, outcome: 'interruption' }), { label: 'interrupted', tone: 'neutral' })
  assert.deepEqual(badgeOf({ ...done, outcome: 'superseded' }), { label: 'superseded', tone: 'neutral' })
})

test('Close is offered only for finished agents with a terminal, on single-agent cards', () => {
  assert.deepEqual(
    agents.filter((a) => cardFacts([a]).canClose).map((a) => a.key),
    ['s:d']
  )
  const done = byKey('s:d')
  assert.equal(cardFacts([done, { ...done, key: 'x' }]).canClose, false)
  assert.equal(cardFacts([{ ...done, terminalId: null }]).canClose, false)
})

test('card facts: where, link groups, section titles, newest message first', () => {
  const facts = cardFacts([byKey('s:a')])
  assert.equal(facts.where, 'fix/login')
  assert.deepEqual(facts.groups, [1])
  assert.equal(facts.subagentsTitle, 'Subagents · 2 (1 running)')
  assert.equal(facts.messagesTitle, 'Messages · 2 (1 unanswered)')
  assert.deepEqual(
    facts.messages.map((m) => m.id),
    ['m1', 'm2']
  )
  const plain = cardFacts([byKey('s:c')])
  assert.equal(plain.subagentsTitle, null)
  assert.equal(plain.messagesTitle, null)
  assert.equal(plain.title, 'Refactor store')
})

test('where falls back to the workspace name, or "folder" when the title is the workspace name', () => {
  const noBranch = { ...byKey('s:c'), branch: null }
  assert.equal(cardFacts([noBranch]).where, noBranch.workspaceName)
  const untitled = { ...noBranch, title: null }
  assert.equal(cardFacts([untitled]).where, 'folder')
  assert.equal(cardFacts([untitled, { ...untitled, key: 'y' }]).where, 'folder')
  assert.equal(cardFacts([untitled]).title, untitled.workspaceName)
})

test('link groups and worktrees highlight their cards', () => {
  const a = cardFacts([byKey('s:a')])
  const c = cardFacts([byKey('s:c')])
  const b = cardFacts([byKey('s:b')])
  assert.equal(a.isLit('link:1'), true)
  assert.equal(c.isLit('link:1'), true)
  assert.equal(b.isLit('link:1'), false)
  assert.equal(a.isLit(null), false)
  assert.equal(b.isLit('worktree:w1'), true)
  assert.equal(b.isLit('worktree:other'), false)
})

test('a card shows the refs of its first agent; hasFooter tells when the footer row is needed', () => {
  const withRef = { ...byKey('s:c'), refs: [{ kind: 'pr' as const, label: '#3016', title: 'Fix', url: 'https://github.com/o/r/pull/3016' }] }
  assert.equal(cardFacts([withRef]).refs[0].label, '#3016')
  assert.equal(cardFacts([withRef]).hasFooter(0), true)
  assert.equal(cardFacts([byKey('s:b')]).hasFooter(0), false)
  assert.equal(cardFacts([byKey('s:b')]).hasFooter(2), true)
})

test('sessions are findable only when their card is listed', () => {
  const listed = listedKeys(busySnapshot.projects)
  assert.equal(listed.has('s:d'), true)
  assert.equal(sessionKey('c', listed), 's:c')
  assert.equal(sessionKey('zzz', listed), null)
  assert.equal(sessionKey(null, listed), null)
})

test('durations are short and rounded down', () => {
  assert.equal(formatDuration(5_000), '<1m')
  assert.equal(formatDuration(-1), '<1m')
  assert.equal(formatDuration(5 * 60_000 + 59_000), '5m')
  assert.equal(formatDuration(60 * 60_000), '1h')
  assert.equal(formatDuration(135 * 60_000), '2h 15m')
  assert.equal(formatDuration(49 * 3_600_000), '2d 1h')
})

test('project summary line', () => {
  assert.equal(projectSummary(busySnapshot.projects[0].counts), '2 attention · 1 working · 1 completed')
})
