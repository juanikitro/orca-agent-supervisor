import { assert, test } from 'orca/testing'
import { fitTransform, toWorld, zoomAround } from './viewport'

test('fit centers the bounds in the viewport and never zooms in past the cap', () => {
  const t = fitTransform({ minX: -100, minY: -50, maxX: 100, maxY: 50 }, { w: 400, h: 300 }, { pad: 0, maxScale: 2 })
  assert.equal(t.k, 2)
  assert.deepEqual({ x: t.x, y: t.y }, { x: 200, y: 150 })
  const wide = fitTransform({ minX: 0, minY: 0, maxX: 1000, maxY: 100 }, { w: 500, h: 500 }, { pad: 0, maxScale: 2 })
  assert.equal(wide.k, 0.5)
  assert.deepEqual({ x: wide.x, y: wide.y }, { x: 0, y: 225 })
})

test('fit of an empty or zero-size viewport falls back to the identity', () => {
  assert.deepEqual(fitTransform(null, { w: 400, h: 300 }), { x: 200, y: 150, k: 1 })
  assert.deepEqual(fitTransform({ minX: 0, minY: 0, maxX: 1, maxY: 1 }, { w: 0, h: 0 }), { x: 0, y: 0, k: 1 })
})

test('zooming keeps the world point under the cursor where it was, within the scale limits', () => {
  const t = { x: 10, y: 20, k: 1 }
  const at = { x: 110, y: 120 }
  const before = toWorld(t, at)
  const zoomed = zoomAround(t, at, 2, { min: 0.2, max: 4 })
  assert.equal(zoomed.k, 2)
  assert.deepEqual(toWorld(zoomed, at), before)
  assert.equal(zoomAround(t, at, 100, { min: 0.2, max: 4 }).k, 4)
  assert.equal(zoomAround(t, at, 0.001, { min: 0.2, max: 4 }).k, 0.2)
})
