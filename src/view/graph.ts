// The graph view's model: which nodes and edges a snapshot draws. No DOM, no layout, no host
// calls: ../html/graph.ts only positions and draws what this returns.
import type { AgentView, Column, ProjectView, RefView, Snapshot } from '../protocol'

export type NodeKind = 'project' | 'worktree' | 'agent' | 'ref'

export interface GraphNode {
  /** `p:<project id>`, `w:<workspace id>`, `a:<agent key>` or `r:<url>`. */
  id: string
  kind: NodeKind
  label: string
  /** Drawing weight: projects are large, PRs and issues small. */
  size: 'lg' | 'md' | 'sm'
  /** The node this one hangs from: where it first appears in the layout. */
  parentId: string | null
  /** Agent nodes: the board column that gives the node its color. */
  column?: Column
  /** Agent nodes: the agent kind (`claude`, `codex`, ...) for the icon. */
  agentKind?: string | null
  /** Agent nodes: the row key `supervisor.open` takes. */
  key?: string
  /** Ref nodes: where a click goes. */
  url?: string
  /** Ref nodes: the PR or issue title, for a native tooltip. */
  title?: string
}

export interface GraphEdge {
  id: string
  /** Node ids. For `relation` edges between a coordinator and a worker, source is the coordinator. */
  source: string
  target: string
  /** `structure` edges form the tree (project, worktree, agent, ref); `relation` edges are drawn dashed. */
  kind: 'structure' | 'relation'
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export interface GraphOptions {
  hideEmpty: boolean
}

/**
 * Nodes and edges of the snapshot. A worktree gets a node only when it lists two or more agents;
 * with a single agent the project links straight to it and the worktree's PRs and issues attach to
 * that agent. Unlike the board, a project without agents shows as a lone node when empty projects
 * are not hidden, even if no project has an agent at all.
 */
export function buildGraph(snapshot: Pick<Snapshot, 'projects'>, opts: GraphOptions): Graph {
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, GraphEdge>()
  const add = (node: GraphNode) => {
    if (!nodes.has(node.id)) nodes.set(node.id, node)
  }
  const link = (source: string, target: string) => {
    const id = `${source}>${target}`
    if (!edges.has(id)) edges.set(id, { id, source, target, kind: 'structure' })
  }
  const attachRefs = (owner: string, refs: readonly RefView[]) => {
    for (const ref of refs) {
      add({ id: `r:${ref.url}`, kind: 'ref', label: ref.label, size: 'sm', parentId: owner, url: ref.url, title: ref.title })
      link(owner, `r:${ref.url}`)
    }
  }

  const projects = opts.hideEmpty ? snapshot.projects.filter((p) => p.agents.length > 0) : snapshot.projects
  const listed: AgentView[] = []
  for (const project of projects) {
    const projectId = `p:${project.id}`
    add({ id: projectId, kind: 'project', label: project.name, size: 'lg', parentId: null })
    for (const group of byWorktree(project)) {
      const shared = group.length > 1
      const worktreeId = `w:${group[0].workspaceId}`
      if (shared) {
        add({ id: worktreeId, kind: 'worktree', label: group[0].branch ?? group[0].workspaceName, size: 'md', parentId: projectId })
        link(projectId, worktreeId)
        attachRefs(worktreeId, group.flatMap((a) => a.refs))
      }
      for (const agent of group) {
        const id = `a:${agent.key}`
        const parent = shared ? worktreeId : projectId
        add({
          id,
          kind: 'agent',
          label: agent.title ?? agent.workspaceName,
          size: 'md',
          parentId: parent,
          column: agent.column,
          agentKind: agent.agent,
          key: agent.key
        })
        link(parent, id)
        if (!shared) attachRefs(id, agent.refs)
        listed.push(agent)
      }
    }
  }

  for (const edge of relationEdges(listed)) edges.set(edge.id, edge)
  return { nodes: [...nodes.values()], edges: [...edges.values()] }
}

/** A project's agents grouped by worktree, in first-seen order. */
function byWorktree(project: ProjectView): AgentView[][] {
  const groups = new Map<string, AgentView[]>()
  for (const agent of project.agents) {
    const group = groups.get(agent.workspaceId)
    if (group) group.push(agent)
    else groups.set(agent.workspaceId, [agent])
  }
  return [...groups.values()]
}

/**
 * Relations between listed agents: a coordinator to each worker it started, then message peers
 * (undirected). One edge per pair of agents; the worker edge wins over the messages.
 */
function relationEdges(listed: readonly AgentView[]): GraphEdge[] {
  const bySession = new Map<string, AgentView>()
  for (const agent of listed) if (agent.sessionId) bySession.set(agent.sessionId, agent)
  const out = new Map<string, GraphEdge>()
  const pairs = new Set<string>()
  const relate = (first: AgentView, second: AgentView, directed: boolean) => {
    if (first.key === second.key) return
    // Message edges have no direction: draw them in a stable order so the same pair never flips.
    const [from, to] = directed || first.key < second.key ? [first, second] : [second, first]
    const pair = [from.key, to.key].sort().join('|')
    if (pairs.has(pair)) return
    pairs.add(pair)
    const id = `a:${from.key}>a:${to.key}`
    out.set(id, { id, source: `a:${from.key}`, target: `a:${to.key}`, kind: 'relation' })
  }
  for (const agent of listed) {
    for (const sub of agent.subagents) {
      const worker = sub.kind === 'worker' && sub.sessionId ? bySession.get(sub.sessionId) : undefined
      if (worker) relate(agent, worker, true)
    }
  }
  for (const agent of listed) {
    for (const message of agent.messages) {
      const peer = message.peerSessionId ? bySession.get(message.peerSessionId) : undefined
      if (peer) relate(agent, peer, false)
    }
  }
  return [...out.values()]
}
