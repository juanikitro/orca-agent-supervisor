import { assert, test } from 'orca/testing'
import { agentStateLabel, projectGraph, projectOptions, projectPositions, validProjectFocus } from './graph-focus'
import type { Graph } from './graph'

const graph: Graph = {
  nodes: [
    { id: 'p:a', kind: 'project', label: 'Alpha', size: 'lg', parentId: null },
    { id: 'a:one', kind: 'agent', label: 'One', size: 'md', parentId: 'p:a' },
    { id: 'r:one', kind: 'ref', label: '#1', size: 'sm', parentId: 'a:one', url: 'https://example.test/1' },
    { id: 'p:b', kind: 'project', label: 'Beta', size: 'lg', parentId: null },
    { id: 'a:two', kind: 'agent', label: 'Two', size: 'md', parentId: 'p:b' }
  ],
  edges: [
    { id: 'p:a>a:one', source: 'p:a', target: 'a:one', kind: 'structure' },
    { id: 'a:one>r:one', source: 'a:one', target: 'r:one', kind: 'structure' },
    { id: 'p:b>a:two', source: 'p:b', target: 'a:two', kind: 'structure' },
    { id: 'a:one>a:two', source: 'a:one', target: 'a:two', kind: 'relation' }
  ]
}

test('project focus preserves only its hierarchy and communication within that project', () => {
  const focused = projectGraph(graph, 'p:a')
  assert.deepEqual(focused.nodes.map((n) => n.id), ['p:a', 'a:one', 'r:one'])
  assert.deepEqual(focused.edges.map((e) => e.id), ['p:a>a:one', 'a:one>r:one'])
})

test('project options are stable and include All projects first', () => {
  assert.deepEqual(projectOptions(graph), [
    { id: null, label: 'All projects' },
    { id: 'p:a', label: 'Alpha' },
    { id: 'p:b', label: 'Beta' }
  ])
})

test('Fit positions use only visible graph nodes', () => {
  const positions = [
    { id: 'p:a', x: 0, y: 0, r: 15 },
    { id: 'a:one', x: 10, y: 20, r: 10 },
    { id: 'p:b', x: 1000, y: 1000, r: 15 }
  ]
  assert.deepEqual(projectPositions(projectGraph(graph, 'p:a'), positions).map((node) => node.id), ['p:a', 'a:one'])
})

test('a disappeared focused project falls back to All projects', () => {
  const withoutAlpha: Graph = { nodes: graph.nodes.filter((node) => node.id !== 'p:a' && node.id !== 'a:one' && node.id !== 'r:one'), edges: [graph.edges[2]] }
  assert.equal(validProjectFocus(withoutAlpha, 'p:a'), null)
  assert.deepEqual(projectGraph(withoutAlpha, validProjectFocus(withoutAlpha, 'p:a')).nodes.map((node) => node.id), ['p:b', 'a:two'])
})

test('agent state labels distinguish the three states and preserve failed outcomes', () => {
  assert.equal(agentStateLabel('attention', null), 'Needs attention')
  assert.equal(agentStateLabel('working', null), 'Working')
  assert.equal(agentStateLabel('completed', null), 'Completed')
  assert.equal(agentStateLabel('completed', 'failure'), 'Completed · Failed')
})
