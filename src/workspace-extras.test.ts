import { assert, test } from 'orca/testing'
import {
  isAgentListShape,
  isInstalledShape,
  isWorktreeListShape,
  matchLastMessages,
  parseAgentList,
  parseInstalledAgents,
  parseWorktreeRefs,
  plainText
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
