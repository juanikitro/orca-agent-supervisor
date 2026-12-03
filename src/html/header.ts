// The panel header: totals, switches and the refresh button.
import type { Snapshot } from '../protocol'
import type { Prefs } from '../view/prefs'
import { html, type Out } from './h'
import { Badge, IconButton, Segmented, Switch } from './parts'

export function Header(props: {
  totals: Snapshot['totals']
  prefs: Prefs
  refreshing: boolean
  setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void
  refresh(): void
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
          { value: 'queue', label: 'Queue' },
          { value: 'graph', label: 'Graph' },
          { value: 'feed', label: 'Feed' }
        ]}
        onChange=${(v: Prefs['view']) => setPref('view', v)}
      />
      <${Switch} label="Hide empty projects" checked=${prefs.hideEmpty} onChange=${(v: boolean) => setPref('hideEmpty', v)} />
      <${Switch} label="Attention first" checked=${prefs.attentionFirst} onChange=${(v: boolean) => setPref('attentionFirst', v)} />
      <${Switch} label="Compact" checked=${prefs.density === 'compact'} onChange=${(v: boolean) => setPref('density', v ? 'compact' : 'comfortable')} />
      <${Switch} label="Notify" checked=${prefs.notifyOnAttention} onChange=${(v: boolean) => setPref('notifyOnAttention', v)} />
      <${IconButton} icon="refresh" label="Refresh: read every project, workspace and agent again" disabled=${props.refreshing} onClick=${props.refresh} />
    </div>
  </header>`
}
