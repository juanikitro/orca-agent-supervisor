import { assert, test } from 'orca/testing'
import { detectNewWaits } from './notify'

const row = (key: string, since: number) => ({ key, since })

test('the first snapshot is a baseline and never notifies', () => {
  const step = detectNewWaits(null, [row('a', 1), row('b', 2)])
  assert.deepEqual(step.fresh, [])
  assert.deepEqual([...step.next], [['a', 1], ['b', 2]])
})

test('a new wait notifies once, a known (key, since) never again', () => {
  const base = detectNewWaits(null, [row('a', 1)]).next
  const second = detectNewWaits(base, [row('a', 1), row('b', 5)])
  assert.deepEqual(second.fresh, [row('b', 5)])
  const third = detectNewWaits(second.next, [row('a', 1), row('b', 5)])
  assert.deepEqual(third.fresh, [])
})

test('the same agent waiting again later (new since) notifies again', () => {
  const base = detectNewWaits(null, [row('a', 1)]).next
  const gone = detectNewWaits(base, [])
  assert.deepEqual(gone.fresh, [])
  const back = detectNewWaits(gone.next, [row('a', 9)])
  assert.deepEqual(back.fresh, [row('a', 9)])
})

test('a wait that vanishes and returns unchanged stays quiet', () => {
  const base = detectNewWaits(null, [row('a', 1)]).next
  const gone = detectNewWaits(base, [])
  assert.deepEqual(detectNewWaits(gone.next, [row('a', 1)]).fresh, [])
})

test('a wait that stays in the queue but changes since does not notify again', () => {
  const base = detectNewWaits(null, [row('a', 1)])
  const turned = detectNewWaits(base.next, [row('a', 9)], new Set(['a']))
  assert.deepEqual(turned.fresh, [])
  assert.equal(turned.next.get('a'), 9)
})
