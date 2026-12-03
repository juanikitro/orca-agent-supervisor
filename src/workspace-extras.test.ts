import { assert, test } from 'orca/testing'
import {
  isAgentListShape,
  isInstalledShape,
  isWorktreeListShape,
  matchLastMessages,
  parseOrcaTitles,
  parseAgentList,
  parseInstalledAgents,
  parseWorktreeLineage,
  parseWorktreeRefs,
  plainText,
  resolveOrcaSession
} from './workspace-extras'

// Shapes as `orca agent list --json` and `orca worktree list --json` print them (Orca 1.4.287).
const agentList = {
  ok: true,
  result: {
    agents: [
      {
        orcaSessionId: 'o1',
        agent: 'claude',
        worktreeId: 'repo::C:/Repos/App',
        paneKey: 'structured-agent-session-o1:chat1',
        title: 'Fix login',
        lastAssistantMessage: 'Done: **tests pass**, see [PR #12](https://x/pull/12).\n\nNext: deploy.'
      },
      {
        orcaSessionId: 'o2',
        agent: 'codex',
        worktreeId: 'repo::C:\\Repos\\App\\',
        paneKey: 'structured-agent-session-o2:chat2',
        title: 'Docs',
        lastAssistantMessage: 'Writing docs'
      },
      { orcaSessionId: 'o3', agent: 'claude', worktreeId: 'repo::C:/Repos/App', title: 'Silent' }
    ]
  }
}

test('reads last replies as one plain line and normalizes worktree paths', () => {
  const listed = parseAgentList(agentList)
  assert.equal(listed.length, 2, 'agents without a reply are skipped')
  assert.equal(listed[0].lastMessage, 'Done: tests pass, see PR #12. Next: deploy.')
  assert.equal(listed[0].path, 'c:/repos/app')
  assert.equal(listed[1].path, 'c:/repos/app')
})

test('plainText drops Markdown marks and code blocks but keeps link text', () => {
  assert.equal(plainText('# Title `x` ```js\ncode\n``` [a](b)').replace(/\s+/g, ' ').trim(), 'Title x a')
})

test('matches replies exactly by pane, else by worktree and kind, never guessing between siblings', () => {
  const listed = parseAgentList(agentList)
  const rows = [
    { key: 's:claude-a', sessionId: 'claude-a', agent: 'claude', title: 'Other title', path: 'c:/repos/app' },
    { key: 's:codex-b', sessionId: 'codex-b', agent: 'codex', title: null, path: 'c:/repos/app' },
    { key: 's:claude-c', sessionId: 'claude-c', agent: 'claude', title: 'Unrelated', path: 'c:/repos/app' }
  ]
  // Without a pane mapping, two Claude agents share the worktree and neither title matches: no guess.
  const guessed = matchLastMessages(rows, listed, new Map())
  assert.equal(guessed.get('s:claude-a'), undefined)
  assert.equal(guessed.get('s:claude-c'), undefined)
  assert.equal(guessed.get('s:codex-b'), 'Writing docs', 'the only Codex agent there is safe to match')
  // An event tied the pane to claude-a: exact.
  const exact = matchLastMessages(rows, listed, new Map([['structured-agent-session-o1:chat1', 'claude-a']]))
  assert.equal(exact.get('s:claude-a'), 'Done: tests pass, see PR #12. Next: deploy.')
})

test('reads PRs and issues linked to worktrees, PRs first, keyed like workspace.list', () => {
  const refs = parseWorktreeRefs({
    ok: true,
    result: {
      worktrees: [
        {
          identity: { key: 'wt2:local:abc' },
          linkedItems: [
            { provider: 'github', type: 'issue', number: 3015, title: 'Issue', url: 'https://github.com/o/r/issues/3015' },
            { provider: 'github', type: 'pr', number: 3016, title: 'PR', url: 'https://github.com/o/r/pull/3016' },
            { provider: 'x', type: 'pr', number: 1, url: 'javascript:alert(1)' }
          ]
        },
        { identity: { key: 'wt2:local:none' }, linkedItems: [] }
      ]
    }
  })
  assert.deepEqual(
    (refs.get('identity:wt2:local:abc') ?? []).map((r) => [r.kind, r.label]),
    [
      ['pr', '#3016'],
      ['issue', '#3015']
    ]
  )
  assert.equal(refs.has('identity:wt2:local:none'), false)
})

test('shape detection for agent list, worktree list and installed agents (synthetic fixtures)', () => {
  assert.equal(isAgentListShape({ ok: true, result: { agents: [] } }), true)
  assert.equal(isAgentListShape({ ok: true, result: { agent: [] } }), false)
  assert.equal(isWorktreeListShape({ ok: true, result: { worktrees: [] } }), true)
  assert.equal(isWorktreeListShape({ ok: true, result: [] }), false)
  assert.equal(isInstalledShape({ ok: true, result: { agents: [] } }), true)
  assert.equal(isInstalledShape({ ok: true, result: { installed: [] } }), false)
})

test('parseInstalledAgents puts the default first and skips malformed rows', () => {
  const json = {
    ok: true,
    result: {
      agents: [
        { id: 'claude', name: 'Claude', default: false },
        { id: 'codex', name: 'Codex', default: true },
        { name: 'No id' },
        { id: 'gemini' }
      ]
    }
  }
  assert.deepEqual(parseInstalledAgents(json), [
    { id: 'codex', label: 'Codex' },
    { id: 'claude', label: 'Claude' },
    { id: 'gemini', label: 'Gemini' }
  ])
})

test('a huge reply is cut to a few KB before its Markdown is stripped', () => {
  const reply = `start \`\`\`${'z'.repeat(5000)}\`\`\` end`
  const [listed] = parseAgentList({ result: { agents: [{ orcaSessionId: 'o', agent: 'claude', worktreeId: 'r::C:/a', lastAssistantMessage: reply }] } })
  // Unbounded, the whole fence would be dropped and only "start end" would remain.
  assert.notEqual(listed.lastMessage, 'start end')
  assert.ok(listed.lastMessage.length <= 240)
})

test('reads which worktree each worktree was created from (synthetic fixtures)', () => {
  const lineage = parseWorktreeLineage({
    ok: true,
    result: {
      worktrees: [
        {
          identity: { key: 'wt2:local:child1' },
          lineage: {
            parentWorktreeInstanceId: 'parent1',
            origin: 'orchestration',
            createdByTerminalHandle: 'orca_session_id:osess-1'
          }
        },
        { identity: { key: 'wt2:local:child2' }, lineage: { parentWorktreeInstanceId: 'parent1', origin: null } },
        { identity: { key: 'wt2:local:root' }, lineage: null },
        { identity: { key: 'wt2:local:nopar' }, lineage: { origin: 'orchestration' } },
        { lineage: { parentWorktreeInstanceId: 'parent1' } }
      ]
    }
  })
  assert.deepEqual([...lineage.keys()], ['identity:wt2:local:child1', 'identity:wt2:local:child2'])
  assert.deepEqual(lineage.get('identity:wt2:local:child1'), {
    parentWorkspaceId: 'identity:wt2:local:parent1',
    origin: 'orchestration',
    creatorOrcaSessionId: 'osess-1'
  })
  assert.equal(lineage.get('identity:wt2:local:child2')?.creatorOrcaSessionId, null)
  assert.equal(lineage.get('identity:wt2:local:child2')?.origin, null)
  assert.equal(parseWorktreeLineage({ result: {} }).size, 0)
})

test('resolves an Orca session id to the provider session through the pane map', () => {
  const panes = new Map([
    ['structured-agent-session-osess-1:chat9', 'prov-1'],
    ['structured-agent-session-osess-10:chat1', 'prov-10']
  ])
  assert.equal(resolveOrcaSession('osess-1', panes), 'prov-1')
  assert.equal(resolveOrcaSession('osess-10', panes), 'prov-10')
  assert.equal(resolveOrcaSession('osess-2', panes), null)
})

test('parseOrcaTitles maps every agent-list row to its title by Orca session id', () => {
  const titles = parseOrcaTitles({ ok: true, result: { agents: [
    { orcaSessionId: 'o1', title: 'Fix login' },
    { orcaSessionId: 'o2', title: null },
    { title: 'no id' }
  ] } })
  assert.deepEqual([...titles], [['o1', 'Fix login']])
})
