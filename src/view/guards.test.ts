import { assert, test } from 'orca/testing'
import { ANY_PROJECT, isWebUrl, pruneCollapsed, shouldKeepModal, validAnchor } from './guards'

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

test('shouldKeepModal: while the snapshot is ready, whichever project opened it (it picks its own)', () => {
  assert.equal(shouldKeepModal('p1', { status: 'ready' }), true)
  assert.equal(shouldKeepModal('gone', { status: 'ready' }), true)
  assert.equal(shouldKeepModal(ANY_PROJECT, { status: 'ready' }), true)
  assert.equal(shouldKeepModal('p1', { status: 'error' }), false)
  assert.equal(shouldKeepModal('p1', { status: 'loading' }), false)
  assert.equal(shouldKeepModal(null, { status: 'ready' }), false)
})

test('validAnchor rejects empty or non-finite rects', () => {
  assert.equal(validAnchor({ x: 1, y: 2, w: 30, h: 10 }), true)
  assert.equal(validAnchor({ x: 0, y: 0, w: 0, h: 0 }), false)
  assert.equal(validAnchor({ x: 0, y: 0, w: 10, h: 0 }), false)
  assert.equal(validAnchor({ x: NaN, y: 0, w: 10, h: 10 }), false)
})
