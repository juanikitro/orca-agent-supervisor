import { assert, test } from 'orca/testing'
import type { AgentView, MessageView, ProjectView, Snapshot } from '../protocol'
import { feedEntries, feedFacets, filterFeed, groupByDay } from './feed'

const NOW = new Date(2026, 5, 15, 13, 0).getTime()
const at = (daysAgo: number, h = 10, m = 0) => new Date(2026, 5, 15 - daysAgo, h, m).getTime()

function msg(over: Partial<MessageView> & Pick<MessageView, 'id' | 'direction'>): MessageView {
  return { type: 'status', subject: 's', peerSessionId: null, peerLabel: 'peer', at: at(0), needsReply: false, ...over }
}

function agent(sessionId: string | null, title: string | null, messages: MessageView[]): AgentView {
  return {
    key: sessionId ? `s:${sessionId}` : 'k', workspaceId: 'w', workspaceName: 'ws', branch: null, terminalId: null, sessionId,
    agent: 'claude', title, state: 'working', column: 'working', since: 0, outcome: null, subagents: [], messages,
    linkGroup: null, lastMessage: null, refs: []
  } as AgentView
}

function project(id: string, name: string, agents: AgentView[]): ProjectView {
  return { id, name, agents, counts: { attention: 0, working: 0, completed: 0 }, workspaces: [], canCreateWorktree: false, hostId: null }
}

function snap(...projects: ProjectView[]): Snapshot {
  return { status: 'ready', projects, totals: { attention: 0, working: 0, completed: 0 }, warnings: [], error: null, syncedAt: 0, launchableAgents: [] }
}

test('a message in both mailboxes shows once, from sender to recipient', () => {
  const s = snap(
    project('p1', 'Alpha', [
      agent('A', 'Lead', [msg({ id: 'm1', direction: 'out', peerSessionId: 'B', peerLabel: 'x', subject: 'go' })]),
      agent('B', 'Worker', [msg({ id: 'm1', direction: 'in', peerSessionId: 'A', peerLabel: 'y', subject: 'go' })])
    ])
  )
  const list = feedEntries(s)
  assert.equal(list.length, 1)
  assert.equal(list[0].from.label, 'Lead')
  assert.equal(list[0].to.label, 'Worker')
  assert.equal(list[0].from.sessionId, 'A')
  assert.equal(list[0].to.listed, true)
})

test('an unlisted peer keeps the label Orca gave and is not listed', () => {
  const s = snap(project('p1', 'Alpha', [agent('A', 'Lead', [
    msg({ id: 'm1', direction: 'out', peerSessionId: 'Z', peerLabel: 'Gone worker' }),
    msg({ id: 'm2', direction: 'in', peerSessionId: null, peerLabel: 'Coordinator', at: at(0, 9) })
  ])]))
  const list = feedEntries(s)
  const m1 = list.find((e) => e.id === 'm1')!
  assert.equal(m1.to.label, 'Gone worker')
  assert.equal(m1.to.listed, false)
  assert.equal(m1.to.projectId, null)
  assert.equal(m1.from.projectName, 'Alpha')
  const m2 = list.find((e) => e.id === 'm2')!
  assert.equal(m2.from.label, 'Coordinator')
  assert.equal(m2.from.sessionId, null)
  assert.equal(m2.to.label, 'Lead')
})

test('a listed session without a title falls back to its workspace name', () => {
  const s = snap(project('p1', 'Alpha', [agent('A', null, [msg({ id: 'm1', direction: 'out' })])]))
  assert.equal(feedEntries(s)[0].from.label, 'ws')
})

test('needsReply is true when the recipient side marked it, whichever list is read first', () => {
  const out = agent('A', 'Lead', [msg({ id: 'q', direction: 'out', type: 'question', peerSessionId: 'B' })])
  const inn = agent('B', 'Worker', [msg({ id: 'q', direction: 'in', type: 'question', peerSessionId: 'A', needsReply: true })])
  assert.equal(feedEntries(snap(project('p', 'P', [out, inn])))[0].needsReply, true)
  assert.equal(feedEntries(snap(project('p', 'P', [inn, out])))[0].needsReply, true)
  // a sender-side copy never marks it
  const only = agent('A', 'Lead', [msg({ id: 'q2', direction: 'out', type: 'question', needsReply: true })])
  assert.equal(feedEntries(snap(project('p', 'P', [only])))[0].needsReply, false)
})

test('newest first across projects, ties broken by id', () => {
  const s = snap(
    project('p1', 'A', [agent('A', 'a', [msg({ id: 'old', direction: 'out', at: at(1) }), msg({ id: 'b', direction: 'out', at: at(0, 11) })])]),
    project('p2', 'B', [agent('B', 'b', [msg({ id: 'new', direction: 'out', at: at(0, 12) }), msg({ id: 'a', direction: 'out', at: at(0, 11) })])])
  )
  assert.deepEqual(feedEntries(s).map((e) => e.id), ['new', 'a', 'b', 'old'])
})

const fixture = () =>
  feedEntries(
    snap(
      project('p1', 'Alpha', [agent('A', 'Lead', [
        msg({ id: 'm1', direction: 'out', type: 'dispatch', peerSessionId: 'B' }),
        msg({ id: 'm2', direction: 'out', type: 'question', peerSessionId: 'Z', peerLabel: 'ext' })
      ])]),
      project('p2', 'Beta', [agent('B', 'Worker', [
        msg({ id: 'm1', direction: 'in', type: 'dispatch', peerSessionId: 'A' }),
        msg({ id: 'm3', direction: 'out', type: 'escalation', at: at(2) })
      ])])
    )
  )

test('project filter matches when either side belongs to the project', () => {
  const e = fixture()
  const ids = (p: string) => filterFeed(e, { projectId: p, type: null, questionsOnly: false }).map((x) => x.id).sort()
  assert.deepEqual(ids('p1'), ['m1', 'm2'])
  assert.deepEqual(ids('p2'), ['m1', 'm3'])
  assert.equal(filterFeed(e, { projectId: null, type: null, questionsOnly: false }).length, 3)
})

test('type filter and questions-only filter', () => {
  const e = fixture()
  assert.deepEqual(filterFeed(e, { projectId: null, type: 'escalation', questionsOnly: false }).map((x) => x.id), ['m3'])
  assert.deepEqual(filterFeed(e, { projectId: null, type: null, questionsOnly: true }).map((x) => x.id), ['m2'])
  assert.equal(filterFeed(e, { projectId: 'p2', type: null, questionsOnly: true }).length, 0)
})

test('unresolved questions require a reply and respect the existing project and type filters', () => {
  const s = snap(project('p1', 'Alpha', [agent('A', 'Lead', [])]))
  const from = { sessionId: null, label: 'Worker' }
  const to = { sessionId: 'A', label: 'Lead' }
  const pending = { id: 'pending', type: 'question', subject: 'Needs a decision', at: at(0, 9), from, to, needsReply: true }
  s.mail = [
    { ...pending, id: 'answered', at: at(0, 12), needsReply: false },
    { ...pending, id: 'unlisted', at: at(0, 11), to: from },
    { ...pending, id: 'status', at: at(0, 10), type: 'status' },
    pending,
    pending
  ]
  const entries = feedEntries(s)
  const all = { projectId: null, type: null, questionsOnly: false }
  const unresolved = { ...all, unresolvedOnly: true }
  const ids = (filter: Parameters<typeof filterFeed>[1]) => filterFeed(entries, filter).map((e) => e.id)

  assert.deepEqual(ids(unresolved), ['unlisted', 'pending'])
  assert.deepEqual(ids({ ...unresolved, projectId: 'p1', type: 'question' }), ['pending'])
  assert.deepEqual(ids({ ...unresolved, type: 'status' }), [])
  assert.deepEqual(ids({ ...all, questionsOnly: true }), ['answered', 'unlisted', 'pending'])
  assert.deepEqual(ids(all), ['answered', 'unlisted', 'status', 'pending'])
})

test('facets list the projects and types present, sorted', () => {
  const f = feedFacets(fixture())
  assert.deepEqual(f.projects, [{ id: 'p1', name: 'Alpha' }, { id: 'p2', name: 'Beta' }])
  assert.deepEqual(f.types, ['dispatch', 'escalation', 'question'])
  assert.deepEqual(feedFacets([]), { projects: [], types: [] })
})

test('days: Today and Yesterday labels, midnight boundaries, then the date', () => {
  const mk = (id: string, t: number) => feedEntries(snap(project('p', 'P', [agent('A', 'a', [msg({ id, direction: 'out', at: t })])])))[0]
  const entries = [
    mk('t1', NOW),
    mk('t2', new Date(2026, 5, 15, 0, 0).getTime()),
    mk('y1', new Date(2026, 5, 14, 23, 59).getTime()),
    mk('y2', new Date(2026, 5, 14, 0, 0).getTime()),
    mk('d1', new Date(2026, 5, 13, 23, 59).getTime())
  ]
  const days = groupByDay(entries, NOW)
  assert.deepEqual(days.map((d) => d.label), ['Today', 'Yesterday', new Date(2026, 5, 13).toLocaleDateString()])
  assert.deepEqual(days.map((d) => d.entries.map((e) => e.id)), [['t1', 't2'], ['y1', 'y2'], ['d1']])
  assert.deepEqual(groupByDay([], NOW), [])
})

test('snapshot.mail feeds the whole mailbox: unlisted sides are plain labels, listed sides open', () => {
  const s = snap(project('p1', 'Alpha', [agent('A', 'Lead', [])]))
  s.mail = [
    { id: 'n2', type: 'question', subject: 'q', at: at(0, 11), needsReply: true, from: { sessionId: 'GONE', label: 'Old chat' }, to: { sessionId: 'A', label: 'Lead' } },
    { id: 'n1', type: 'status', subject: 'x', at: at(0, 9), needsReply: false, from: { sessionId: null, label: 'Worker' }, to: { sessionId: 'GONE2', label: 'Other' } }
  ]
  const list = feedEntries(s)
  assert.deepEqual(list.map((e) => e.id), ['n2', 'n1'])
  assert.equal(list[0].from.listed, false)
  assert.equal(list[0].from.label, 'Old chat')
  assert.equal(list[0].from.projectId, null)
  assert.equal(list[0].to.listed, true)
  assert.equal(list[0].to.projectId, 'p1')
  assert.equal(list[0].needsReply, true)
  assert.equal(list[1].from.listed && list[1].to.listed, false)
  assert.equal(filterFeed(list, { projectId: 'p1', type: null, questionsOnly: false }).length, 1)
  assert.deepEqual(feedFacets(list).projects, [{ id: 'p1', name: 'Alpha' }])
})
