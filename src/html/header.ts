// The panel header: totals, switches and the refresh button.
import type { Snapshot } from '../protocol'
import { ANY_PROJECT } from '../view/guards'
import type { Prefs } from '../view/prefs'
import { html, type Out } from './h'
import { Badge, IconButton, Segmented, Switch } from './parts'

export const HEADER_CSS = `
.header-settings { position: relative; }
.header-settings > summary { cursor: pointer; color: var(--orca-muted-foreground); }
.header-settings[open] { display: flex; align-items: center; gap: 8px; }
.header-settings-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
`

export function Header(props: {
  totals: Snapshot['totals']
  prefs: Prefs
  refreshing: boolean
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void
  refresh(): void
  /** Opens the Create worktree form for any project; absent while the snapshot is not ready. */
  create?: () => void
}): Out {
  const { attention, working, completed } = props.totals
  const { prefs, setPref } = props
  return html`<header class="header">
    <div class="row wrap">
      <${Badge} tone=${attention > 0 ? 'warning' : 'neutral'}>${`${attention} Needs attention`}<//>
      <${Badge} tone=${working > 0 ? 'accent' : 'neutral'}>${`${working} Working`}<//>
      <${Badge} tone=${completed > 0 ? 'success' : 'neutral'}>${`${completed} Completed`}<//>
    </div>
    <div class="row wrap">
      <${Segmented}
        label="View"
        value=${prefs.view}
        options=${[
          { value: 'board', label: 'Board' },
          { value: 'queue', label: `Queue (${attention})` },
          { value: 'graph', label: 'Graph' },
          { value: 'feed', label: 'Feed' }
        ]}
        onChange=${(v: Prefs['view']) => setPref('view', v)}
      />
      <${Switch} label="Attention first" checked=${prefs.attentionFirst} onChange=${(v: boolean) => setPref('attentionFirst', v)} />
      <details class="header-settings">
        <summary>Settings</summary>
        <div class="header-settings-controls">
          <${Switch} label="Compact" checked=${prefs.density === 'compact'} onChange=${(v: boolean) => setPref('density', v ? 'compact' : 'comfortable')} />
          <${Switch} label="Notify" checked=${prefs.notifyOnAttention} onChange=${(v: boolean) => setPref('notifyOnAttention', v)} />
          <${Switch} label="Hide empty projects" checked=${prefs.hideEmpty} onChange=${(v: boolean) => setPref('hideEmpty', v)} />
        </div>
      </details>
      <${IconButton}
        icon="plus"
        label="Create worktree in any project"
        dataAdd=${ANY_PROJECT}
        disabled=${!props.create}
        onClick=${() => props.create?.()}
      />
      <${IconButton} icon="refresh" label="Refresh: read every project, workspace and agent again" disabled=${props.refreshing} onClick=${props.refresh} />
    </div>
  </header>`
}
