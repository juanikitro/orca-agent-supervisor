import { assert, test } from 'orca/testing'
import { busySnapshot, emptySnapshot } from '../fixtures'
import { DEFAULT_PREFS, type Prefs } from '../view/prefs'
import { Header } from './header'
import { Segmented, Switch } from './parts'

interface Node {
  type: unknown
  props: Record<string, unknown> & { children?: unknown }
}
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const vnode = value as Node
  return [vnode, ...nodes(vnode.props.children)]
}

test('Header shows the snapshot Queue count alongside all existing views', () => {
  for (const [snapshot, queue] of [[busySnapshot, 'Queue (2)'], [emptySnapshot, 'Queue (0)']] as const) {
    const header = Header({ totals: snapshot.totals, prefs: DEFAULT_PREFS, refreshing: false, setPref: () => {}, refresh: () => {} })
    const segmented = nodes(header).find((node) => node.type === Segmented)!
    assert.deepEqual(segmented.props.options, [
      { value: 'board', label: 'Board' },
      { value: 'queue', label: queue },
      { value: 'graph', label: 'Graph' },
      { value: 'feed', label: 'Feed' }
    ])
  }
})

test('Header groups secondary preferences under Settings without changing the controls’ effects', () => {
  const changes: [keyof Prefs, Prefs[keyof Prefs]][] = []
  const header = Header({
    totals: busySnapshot.totals,
    prefs: DEFAULT_PREFS,
    refreshing: false,
    setPref: (key, value) => { changes.push([key, value]) },
    refresh: () => {}
  })
  const tree = nodes(header)
  const settings = tree.find((node) => node.type === 'details')
  assert.equal(nodes(settings).find((node) => node.type === 'summary')?.props.children, 'Settings')
  const switches = nodes(settings).filter((node) => node.type === Switch)
  assert.deepEqual(switches.map((node) => node.props.label), ['Compact', 'Notify', 'Hide empty projects'])
  const attention = tree.find((node) => node.type === Switch && node.props.label === 'Attention first')!
  assert.equal(nodes(settings).includes(attention), false)
  for (const node of [...switches, attention]) (node.props.onChange as (value: boolean) => void)(!node.props.checked)
  assert.deepEqual(changes, [['density', 'comfortable'], ['notifyOnAttention', true], ['hideEmpty', false], ['attentionFirst', true]])
})
