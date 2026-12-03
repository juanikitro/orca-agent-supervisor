import { assert, test } from 'orca/testing'
import { MAX_PANES, PaneStore } from './pane-store'

/** A storage double over a value, counting writes. */
function memory(initial?: unknown) {
  const writes: unknown[] = []
  const storage = {
    get: async () => (initial ?? null) as never,
    set: async (_k: string, v: unknown) => void writes.push(v),
    delete: async () => {},
    keys: async () => [],
    onDidChange: () => ({ dispose() {} })
  }
  return { storage: storage as never, writes }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 20))

test('keeps the newest 500 panes, dropping the oldest', async () => {
  const { storage } = memory()
  const store = new PaneStore(storage, () => {})
  for (let i = 0; i < MAX_PANES + 20; i++) store.set(`p${i}`, `s${i}`)
  assert.equal(store.entries.size, MAX_PANES)
  assert.equal(store.entries.has('p0'), false)
  assert.equal(store.entries.get(`p${MAX_PANES + 19}`), `s${MAX_PANES + 19}`)
  await store.flush()
})

test('writes at most once per interval and again on flush', async () => {
  const { storage, writes } = memory()
  let now = 1_000_000
  const store = new PaneStore(storage, () => {}, { now: () => now, intervalMs: 10_000 })
  store.set('a', '1') // first change: nothing was written yet, so the timer is 0
  await tick()
  assert.equal(writes.length, 1)
  now += 1000
  store.set('b', '2') // within the interval: waits for the timer
  store.set('c', '3')
  await tick()
  assert.equal(writes.length, 1)
  await store.flush()
  assert.equal(writes.length, 2)
  assert.deepEqual(writes[1], { a: '1', b: '2', c: '3' })
})

test('ignores malformed saved data and storage errors', async () => {
  const logs: string[] = []
  await new PaneStore(memory(['not', 'a map']).storage, (m) => logs.push(m)).load()
  const failing = {
    get: async () => {
      throw new Error('boom')
    }
  } as never
  const store = new PaneStore(failing, (m) => logs.push(m))
  await store.load()
  assert.equal(store.entries.size, 0)
  assert.equal(logs.length, 1)
  const loaded = new PaneStore(memory({ a: 's', b: 5 }).storage, () => {})
  await loaded.load()
  assert.deepEqual([...loaded.entries], [['a', 's']])
})
