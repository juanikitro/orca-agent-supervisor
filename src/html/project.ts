// A project: its header (collapse, counters, "+") and its three-column table.
import type { Column, ProjectView, Snapshot } from '../protocol'
import { cardsOf, COLUMN_LABEL, COLUMNS, elsewhereCount, projectSummary, type Tone } from '../view/layout'
import { AgentCard, type CardContext } from './card'
import { html, type Out } from './h'
import { Badge, IconButton } from './parts'

const COLUMN_TONE: Record<Column, Tone> = { attention: 'warning', working: 'accent', completed: 'success' }

export interface ProjectActions {
  toggleCollapsed(id: string): void
  toggleCompleted(id: string): void
  openCreate(id: string): void
}

export function ProjectTable(props: {
  project: ProjectView
  collapsed: boolean
  modalOpen: boolean
  ctx: CardContext
  actions: ProjectActions
  launchable: Snapshot['launchableAgents']
  narrow: boolean
  completedExpanded: boolean
}): Out {
  const { project, collapsed, ctx, actions, narrow, completedExpanded } = props
  return html`<section class="project" aria-label=${project.name}>
    <div class="project-head">
      <span class="row">
        <${IconButton}
          icon=${collapsed ? 'right' : 'down'}
          label=${collapsed ? `Expand ${project.name}` : `Collapse ${project.name}`}
          expanded=${!collapsed}
          onClick=${() => actions.toggleCollapsed(project.id)}
        />
        <h2 class="project-name">${project.name}</h2>
        <span class="muted">${projectSummary(project.counts)}</span>
      </span>
      ${project.canCreateWorktree
        ? html`<${IconButton}
            icon="plus"
            label="Create worktree"
            dataAdd=${project.id}
            onClick=${() => actions.openCreate(project.id)}
          />`
        : null}
    </div>
    ${collapsed
      ? null
      : html`<div class="cols">
          ${COLUMNS.map((column) => {
            const columnAgents = project.agents.filter((a) => a.column === column)
            const failed = columnAgents.filter((agent) => agent.outcome === 'failure').length
            const isFolded = column === 'completed' && columnAgents.length > 0 && narrow && !completedExpanded
            return html`<div class="col" key=${column}>
              ${column === 'completed' && columnAgents.length > 0 && narrow
                ? html`<button type="button" class="col-head completed-toggle" aria-expanded=${!isFolded}
                    aria-label=${`Completed: ${columnAgents.length} agents${failed ? `, ${failed} failed` : ''}`}
                    onClick=${() => actions.toggleCompleted(project.id)}>
                    <span>${COLUMN_LABEL[column]}</span>
                    <${Badge} tone=${columnAgents.length > 0 ? COLUMN_TONE[column] : 'neutral'}>${String(columnAgents.length)}<//>
                    ${failed ? html`<${Badge} tone="danger">${String(failed)} failed<//>` : null}
                  </button>`
                : html`<h3 class="col-head">
                <span class="muted">${COLUMN_LABEL[column]}</span>
                <${Badge} tone=${columnAgents.length > 0 ? COLUMN_TONE[column] : 'neutral'}>${String(columnAgents.length)}<//>
              </h3>`}
              ${isFolded ? null : columnAgents.length === 0
                ? html`<span class="muted">—</span>`
                : cardsOf(columnAgents).map(
                    (card) => html`<${AgentCard} key=${card[0].key} agents=${card} elsewhere=${elsewhereCount(project, card)} ctx=${ctx} />`
                  )}
            </div>`
          })}
        </div>`}
  </section>`
}
