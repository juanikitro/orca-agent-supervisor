import { assert, test } from 'orca/testing'
import type { VNode } from '../../vendor/preact/preact.js'
import { busySnapshot, emptySnapshot } from '../fixtures'
import type { CardContext } from './card'
import { AgentMark } from './parts'
import { ProjectTable } from './project'

// Walk the actual component output without mounting a host or running AgentMark's image hook.
function elements(value: unknown): VNode[] {
  if (Array.isArray(value)) return value.flatMap(elements)
  if (!value || typeof value !== 'object' || !('props' in value)) return []
  const node = value as VNode
  if (node.type === AgentMark) return []
  if (typeof node.type === 'function') return elements(node.type(node.props))
  return [node, ...elements(node.props.children)]
}

function boardFixture() {
  const project = structuredClone(busySnapshot.projects[0])
  project.agents.push({
    ...project.agents[3], key: 's:done', title: 'Write release notes', terminalId: null, outcome: null
  })
  project.counts.completed += 1
  const calls: string[] = []
  let completedExpanded = false
  const ctx: CardContext = {
    now: busySnapshot.syncedAt ?? 0, scheme: 'dark', listed: new Set(['s:c']), highlighted: null,
    related: new Set(), tipKey: null, busyKey: null, openSections: {},
    open: (key) => calls.push(`open:${key}`), close: (key) => calls.push(`close:${key}`),
    highlight: () => {}, hover: () => {}, menu: (key) => calls.push(`menu:${key}`),
    toggleSection: (id) => { ctx.openSections[id] = !ctx.openSections[id] }
  }
  const props = {
    project, ctx, collapsed: false, modalOpen: false, launchable: [], narrow: true, completedExpanded,
    actions: { toggleCollapsed: (id: string) => calls.push(`collapse:${id}`), toggleCompleted: (id: string) => { calls.push(`completed:${id}`); completedExpanded = !completedExpanded; props.completedExpanded = completedExpanded }, openCreate: (id: string) => calls.push(`create:${id}`) }
  }
  return { props, ctx, calls }
}

const button = (nodes: VNode[], label: string) => nodes.find((node) => node.type === 'button' && node.props['aria-label'] === label)
const click = (node: VNode | undefined) => (node?.props.onClick as (() => void) | undefined)?.()

test('Board exposes a narrow Completed disclosure with count and distinct finished outcomes without duplicating cards', () => {
  const { props } = boardFixture()
  const nodes = elements(ProjectTable(props))
  const disclosure = button(nodes, 'Completed: 2 agents, 1 failed')
  assert.equal(disclosure?.props['aria-expanded'], false)
  assert.deepEqual(nodes.flatMap((node) => node.props['data-card-key'] ?? []), ['s:a', 's:b', 's:c'])
  click(disclosure)
  const expanded = elements(ProjectTable(props))
  assert.equal(button(expanded, 'Completed: 2 agents, 1 failed')?.props['aria-expanded'], true)
  assert.deepEqual(expanded.flatMap((node) => node.props['data-card-key'] ?? []), ['s:a', 's:b', 's:c', 's:d', 's:done'])
  assert.equal(expanded.some((node) => node.props.class === 'badge danger' && node.props.children === 'failed'), true)
  assert.equal(expanded.some((node) => node.props.class === 'badge success' && node.props.children === '2'), true)
  assert.equal(expanded.some((node) => node.props.class === 'badge accent' && node.props.children === '1'), true)
})

test('Board retains the project and card actions and does not offer controls for empty or collapsed content', () => {
  const { props, calls, ctx } = boardFixture()
  props.narrow = false
  ctx.openSections['s:a:subagents'] = true
  const nodes = elements(ProjectTable(props))
  const terminalClose = 'Close terminal: focus it, check the agent is still done, then close it'
  assert.equal(nodes.filter((node) => node.props['aria-label'] === terminalClose).length, 1)
  click(button(nodes, terminalClose))
  click(button(nodes, 'Open Refactor store'))
  click(button(nodes, "Open this worker's card"))
  click(button(nodes, 'Collapse Acme Web'))
  click(button(nodes, 'Create worktree'))
  assert.deepEqual(calls, ['close:s:d', 'open:s:c', 'open:s:c', 'collapse:p1', 'create:p1'])
  assert.equal(elements(ProjectTable({ ...props, collapsed: true })).some((node) => node.props['data-card-key']), false)
  const empty = elements(ProjectTable({ ...props, project: emptySnapshot.projects[0] }))
  assert.equal(empty.some((node) => node.props['aria-expanded'] === false), false)
  assert.equal(empty.some((node) => node.props['data-card-key']), false)
  props.narrow = true
  const narrowEmpty = elements(ProjectTable({ ...props, project: emptySnapshot.projects[0] }))
  assert.equal(narrowEmpty.some((node) => node.props['aria-expanded'] === false), false)
  assert.equal(narrowEmpty.some((node) => node.props.class === 'muted' && node.props.children === '—'), true)
})
