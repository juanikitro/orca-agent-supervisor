import { assert, test } from 'orca/testing'
import { isNarrowBoardWidth } from './board'

test('Board width selects the narrow layout from its own measured container', () => {
  assert.equal(isNarrowBoardWidth(379), true)
  assert.equal(isNarrowBoardWidth(640), true)
  assert.equal(isNarrowBoardWidth(641), false)
  assert.equal(isNarrowBoardWidth(1247), false)
})
