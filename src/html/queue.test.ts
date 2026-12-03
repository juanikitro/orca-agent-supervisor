import { assert, test } from 'orca/testing'
import { busySnapshot, emptySnapshot, longWaitSnapshot } from '../fixtures'
import type { CardContext } from './card'
import { QueueView } from './queue'

// Inspect the actual Preact output without a DOM or mounting hook-based children.
interface Node {
  type: string | ((props: Node['props']) => unknown)
  props: Record<string, unknown> & { children?: unknown }
}
function nodes(value: unknown): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const vnode = value as Node
  return [vnode, ...nodes(vnode.props.children)]
}
function content(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(content).join(' ')
  return nodes(value).slice(0, 1).map((node) => content(node.props.children)).join('')
}

test('Queue puts the unresolved question first and uses Waiting when no reason was reported', () => {
  const ctx = context()
  const view = QueueView({ snapshot: longWaitSnapshot, ctx })
  const rows = queueRows(view)
  const summaries = rows.map((row) => button(row, 'summary'))
  assert.deepEqual(rows.map((row) => row.props['data-card-key']), ['s:a', 's:b'])
  assert.equal(rows.length, longWaitSnapshot.totals.attention)
  const question = content(summaries[0])
  assert.equal(question.startsWith('Which session store should I keep?'), true)
  assert.equal(question.includes('Fix login redirect'), true)
  assert.equal(question.includes('Acme Web'), true)
  assert.equal(content(summaries[1]).startsWith('Waiting'), true)
  assert.equal(content(QueueView({ snapshot: emptySnapshot, ctx })).includes('Nobody needs you'), true)
})

test('Queue row activation expands details without opening the session', () => {
  const opened: string[] = []
  const ctx = context(opened)
  const firstRow = () => queueRows(QueueView({ snapshot: busySnapshot, ctx }))[0]
  const closed = button(firstRow(), 'summary')
  assert.equal(closed.props['aria-expanded'], false)
  assert.equal(String(closed.props['aria-label']).includes('Which session store should I keep?'), true)
  assert.equal(String(closed.props['aria-label']).includes('Claude'), true)
  ;(closed.props.onClick as () => void)()
  const expanded = button(firstRow(), 'summary')
  assert.equal(expanded.props['aria-expanded'], true)
  const detail = nodes(firstRow()).find((node) => node.props.id === expanded.props['aria-controls'])
  assert.equal(content(detail).includes('Refactor store'), true)
  assert.deepEqual(opened, [])
  const action = nodes(firstRow()).find((node) => node.type === 'button' && content(node) === 'Open session')!
  const secondAction = nodes(queueRows(QueueView({ snapshot: busySnapshot, ctx }))[1]).find((node) => node.type === 'button' && content(node) === 'Open session')!
  assert.equal(content(action), 'Open session')
  assert.notEqual(action.props['aria-label'], secondAction.props['aria-label'])
  assert.equal(String(action.props['aria-label']).includes('Claude'), true)
  assert.equal(String(secondAction.props['aria-label']).includes('Aider'), true)
  ;(action.props.onClick as () => void)()
  assert.deepEqual(opened, ['s:a'])
  ctx.busyKey = 's:a'
  assert.equal(button(firstRow(), 'summary').props.disabled, undefined)
  assert.equal(nodes(firstRow()).find((node) => node.type === 'button' && content(node) === 'Open session')?.props.disabled, true)
})

function queueRows(view: unknown): Node[] {
  const list = nodes(view).find((node) => node.type === 'ul')!
  return nodes(list.props.children).map((row) => (row.type as (props: Node['props']) => Node)(row.props))
}

function button(row: Node, name: string): Node {
  return nodes(row).find((node) => node.type === 'button' && String(node.props.class).split(' ').includes(name))!
}

function context(opened: string[] = []): CardContext {
  const ctx: CardContext = {
    now: busySnapshot.syncedAt ?? 0,
    scheme: 'dark',
    listed: new Set(),
    highlighted: null,
    related: new Set(),
    tipKey: null,
    busyKey: null,
    openSections: {},
    open: (key) => { opened.push(key) },
    close: () => {},
    highlight: () => {},
    hover: () => {},
    menu: () => {},
    toggleSection: (id) => { ctx.openSections[id] = !ctx.openSections[id] }
  }
  return ctx
}
