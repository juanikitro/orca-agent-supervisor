import { assert, test } from 'orca/testing'
import { isNarrowBoardWidth, observeBoardWidth } from './board'

test('Board width selects the narrow layout from its own measured container', () => {
  assert.equal(isNarrowBoardWidth(379), true)
  assert.equal(isNarrowBoardWidth(640), true)
  assert.equal(isNarrowBoardWidth(641), false)
  assert.equal(isNarrowBoardWidth(1247), false)
})

test('Board observation measures immediately, follows both 640px boundary crossings, and ignores queued callbacks after cleanup', () => {
  let resize: ResizeObserverCallback | undefined
  let observed: Element | null = null
  let disconnects = 0
  const widths: number[] = []
  const element = { getBoundingClientRect: () => ({ width: 641 }) } as HTMLElement
  const stop = observeBoardWidth(element, (width) => widths.push(width), (callback) => {
    resize = callback
    return {
      observe: (target) => { observed = target },
      disconnect: () => { disconnects += 1 }
    }
  })

  assert.equal(observed, element)
  assert.deepEqual(widths, [641])
  assert.equal(isNarrowBoardWidth(widths[0]), false)

  const notify = (width: number) => resize?.([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver)
  notify(640)
  assert.deepEqual(widths, [641, 640])
  assert.equal(isNarrowBoardWidth(widths[1]), true)

  notify(641)
  assert.deepEqual(widths, [641, 640, 641])
  assert.equal(isNarrowBoardWidth(widths[2]), false)

  stop()
  assert.equal(disconnects, 1)
  notify(640)
  assert.deepEqual(widths, [641, 640, 641])
})
