import { assert, test } from 'orca/testing'
import { isWebUrl, pruneCollapsed, shouldKeepModal, validAnchor } from './guards'

test('isWebUrl accepts only http and https', () => {
  assert.equal(isWebUrl('https://github.com/a/b/pull/1'), true)
  assert.equal(isWebUrl('http://example.com'), true)
  assert.equal(isWebUrl('javascript:alert(1)'), false)
  assert.equal(isWebUrl('file:///c:/x'), false)
  assert.equal(isWebUrl(' https://x'), false)
  assert.equal(isWebUrl(''), false)
})

test('pruneCollapsed drops ids of projects that no longer exist and keeps the same object when nothing changes', () => {
  const same = { a: true, b: true }
  assert.equal(pruneCollapsed(same, ['a', 'b', 'c']), same)
  assert.deepEqual(pruneCollapsed({ a: true, gone: true }, ['a']), { a: true })
  assert.deepEqual(pruneCollapsed({ gone: true }, []), {})
})

test('shouldKeepModal: only for a ready snapshot with that project still able to create worktrees', () => {
  const projects = [{ id: 'p1', canCreateWorktree: true }, { id: 'p2', canCreateWorktree: false }]
  assert.equal(shouldKeepModal('p1', { status: 'ready', projects }), true)
  assert.equal(shouldKeepModal('p2', { status: 'ready', projects }), false)
  assert.equal(shouldKeepModal('p9', { status: 'ready', projects }), false)
  assert.equal(shouldKeepModal('p1', { status: 'error', projects }), false)
  assert.equal(shouldKeepModal('p1', { status: 'loading', projects }), false)
  assert.equal(shouldKeepModal(null, { status: 'ready', projects }), false)
})

test('validAnchor rejects empty or non-finite rects', () => {
  assert.equal(validAnchor({ x: 1, y: 2, w: 30, h: 10 }), true)
  assert.equal(validAnchor({ x: 0, y: 0, w: 0, h: 0 }), false)
  assert.equal(validAnchor({ x: 0, y: 0, w: 10, h: 0 }), false)
  assert.equal(validAnchor({ x: NaN, y: 0, w: 10, h: 10 }), false)
})
