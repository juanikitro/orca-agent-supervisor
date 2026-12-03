// The communication feed: orchestration messages across sessions, newest first, grouped by day.
import type { Snapshot } from '../protocol'
import type { Tone } from '../view/layout'
import { feedEntries, feedFacets, filterFeed, groupByDay, type FeedEntry, type FeedSide } from '../view/feed'
import { clockText } from '../view/extras'
import type { CardContext } from './card'
import { html, useMemo, useState, type Out } from './h'
import { Badge, Switch } from './parts'

export const FEED_CSS = `
.feed { display: flex; flex-direction: column; gap: 6px; padding: 8px; }
.feed-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.feed-bar select {
  max-width: 100%; padding: 3px 6px; background: var(--orca-popover); color: var(--orca-popover-foreground);
  border: 1px solid var(--orca-input); border-radius: calc(var(--orca-radius) - 2px);
}
.feed-day {
  margin: 6px 0 0; padding: 2px 0; font-size: 11px; font-weight: 600; color: var(--orca-muted-foreground);
  border-bottom: 1px solid var(--orca-border);
}
.feed-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.feed-row {
  display: flex; align-items: center; gap: 6px; min-width: 0; padding: 3px 4px;
  border-radius: calc(var(--orca-radius) - 2px);
}
.feed-row.unanswered {
  background: color-mix(in srgb, var(--sup-warning) 14%, transparent); box-shadow: inset 2px 0 0 var(--sup-warning);
}
.feed-time { flex-shrink: 0; color: var(--orca-muted-foreground); font-variant-numeric: tabular-nums; }
.feed-sides { display: inline-flex; align-items: center; gap: 4px; flex: 0 1 auto; min-width: 0; max-width: 55%; }
.feed-side { min-width: 0; max-width: 100%; }
button.feed-side {
  padding: 0 2px; background: transparent; border: 1px solid transparent; cursor: pointer;
  border-radius: calc(var(--orca-radius) - 2px); color: var(--orca-primary); text-align: left;
}
button.feed-side:hover { background: var(--orca-muted); }
button.feed-side:focus-visible { outline: 2px solid var(--orca-ring); outline-offset: 1px; }
.feed-arrow { flex-shrink: 0; color: var(--orca-muted-foreground); }
.feed-subject { flex: 1 1 0; min-width: 0; }
.feed-foot { margin-top: 6px; font-size: 11px; }
`

const FOOTER = 'Orca orchestration mail of the last 48 h (newest 8 per session).'

function typeTone(type: string): Tone {
  return type === 'question' ? 'warning' : type === 'escalation' ? 'danger' : 'neutral'
}

function Side({ side, ctx }: { side: FeedSide; ctx: CardContext }): Out {
  if (side.listed && side.sessionId) {
    const key = `s:${side.sessionId}`
    if (ctx.listed.has(key)) {
      return html`<button type="button" class="feed-side trunc" title=${`Open ${side.label}`} onClick=${() => ctx.open(key)}>${side.label}</button>`
    }
  }
  return html`<span class="feed-side trunc">${side.label}</span>`
}

function Row({ entry, ctx }: { entry: FeedEntry; ctx: CardContext }): Out {
  return html`<li class=${`feed-row${entry.needsReply ? ' unanswered' : ''}`}>
    <span class="feed-time">${clockText(entry.at, entry.at)}</span>
    <span class="feed-sides">
      <${Side} side=${entry.from} ctx=${ctx} />
      <span class="feed-arrow" aria-label="to">→</span>
      <${Side} side=${entry.to} ctx=${ctx} />
    </span>
    <${Badge} tone=${typeTone(entry.type)}>${entry.type}<//>
    ${entry.needsReply ? html`<${Badge} tone="warning">unanswered<//>` : null}
    <span class="feed-subject trunc" title=${entry.subject}>${entry.subject}</span>
  </li>`
}

export function FeedView({ snapshot, ctx }: { snapshot: Snapshot; ctx: CardContext }): Out {
  const [projectId, setProjectId] = useState<string | null>(null)
  const [type, setType] = useState<string | null>(null)
  const [questionsOnly, setQuestionsOnly] = useState(false)

  const all = useMemo(() => feedEntries(snapshot), [snapshot])
  const facets = useMemo(() => feedFacets(all), [all])
  // A filter value that vanished from a refreshed snapshot must not hide everything.
  const projectValue = facets.projects.some((p) => p.id === projectId) ? projectId : null
  const typeValue = type !== null && facets.types.includes(type) ? type : null
  const shown = useMemo(
    () => filterFeed(all, { projectId: projectValue, type: typeValue, questionsOnly }),
    [all, projectValue, typeValue, questionsOnly]
  )
  const days = useMemo(() => groupByDay(shown, ctx.now), [shown, ctx.now])

  if (all.length === 0) {
    return html`<div class="empty">
      <span>No orchestration messages</span>
      <span class="muted">${FOOTER}</span>
    </div>`
  }

  return html`<div class="feed">
    <div class="feed-bar">
      <select aria-label="Project" value=${projectValue ?? ''} onChange=${(e: Event) => setProjectId((e.currentTarget as HTMLSelectElement).value || null)}>
        <option value="">All projects</option>
        ${facets.projects.map((p) => html`<option key=${p.id} value=${p.id}>${p.name}</option>`)}
      </select>
      <select aria-label="Type" value=${typeValue ?? ''} onChange=${(e: Event) => setType((e.currentTarget as HTMLSelectElement).value || null)}>
        <option value="">All types</option>
        ${facets.types.map((t) => html`<option key=${t} value=${t}>${t}</option>`)}
      </select>
      <${Switch} label="Questions only" checked=${questionsOnly} onChange=${setQuestionsOnly} />
    </div>
    ${days.length === 0
      ? html`<div class="empty"><span class="muted">No messages match these filters.</span></div>`
      : days.map(
          (day) => html`<section key=${day.label} aria-label=${day.label}>
            <h3 class="feed-day">${day.label}</h3>
            <ul class="feed-list">
              ${day.entries.map((entry) => html`<${Row} key=${entry.id} entry=${entry} ctx=${ctx} />`)}
            </ul>
          </section>`
        )}
    <div class="feed-foot muted">${FOOTER}</div>
  </div>`
}
