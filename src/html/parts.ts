// Small shared pieces: badge, agent mark, switch, icon button, folded section.
import { agentLabel } from '../domain'
import { agentIconSrc } from '../view/icons'
import type { Tone } from '../view/layout'
import { html, useState, type Out } from './h'
import { openExternal } from './host'
import { Icon, type IconName } from './icons'

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children?: Out }): Out {
  return html`<span class=${`badge ${tone}`}>${children}</span>`
}

/** The agent's 11 px icon, or its name as a badge when none ships (or it fails to load). */
export function AgentMark({ agent, scheme }: { agent: string | null; scheme: 'light' | 'dark' }): Out {
  const [failed, setFailed] = useState<string | null>(null)
  const src = agentIconSrc(agent, scheme)
  if (!src || failed === src) return html`<${Badge}>${agentLabel(agent)}<//>`
  // Asset paths are relative to the plugin root; resolve them from this module (src/html/), not
  // from the page Orca generates around the entry.
  const url = new URL(`../../${src}`, import.meta.url).href
  return html`<img class="mark" src=${url} alt=${agentLabel(agent)} width="11" height="11" onError=${() => setFailed(src)} />`
}

export function IconButton(props: {
  icon: IconName
  label: string
  onClick: (event: MouseEvent) => void
  disabled?: boolean
  danger?: boolean
  pressed?: boolean
  expanded?: boolean
  dataAdd?: string
}): Out {
  return html`<button
    type="button"
    class=${`icon-btn${props.danger ? ' danger' : ''}${props.pressed ? ' on' : ''}`}
    aria-label=${props.label}
    title=${props.label}
    aria-expanded=${props.expanded}
    disabled=${props.disabled}
    data-add-for=${props.dataAdd}
    onClick=${props.onClick}
  >
    <${Icon} name=${props.icon} />
  </button>`
}

/** A segmented control: one choice of a few, as a radio group. */
export function Segmented<V extends string>(props: {
  label: string
  value: V
  options: { value: V; label: string }[]
  onChange(value: V): void
}): Out {
  return html`<div class="segmented" role="radiogroup" aria-label=${props.label}>
    ${props.options.map(
      (option) => html`<button
        key=${option.value}
        type="button"
        role="radio"
        class=${`seg${option.value === props.value ? ' on' : ''}`}
        aria-checked=${option.value === props.value}
        onClick=${() => props.onChange(option.value)}
      >${option.label}</button>`
    )}
  </div>`
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }): Out {
  return html`<label class="switch">
    <input type="checkbox" role="switch" checked=${checked} onChange=${(e: Event) => onChange((e.currentTarget as HTMLInputElement).checked)} />
    <span class="track" aria-hidden="true"></span>
    <span>${label}</span>
  </label>`
}

/** A folded section (Subagents, Messages): closed by default, state owned by the caller. */
export function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children?: Out }): Out {
  return html`<div class="section">
    <button type="button" class="section-toggle" aria-expanded=${open} onClick=${onToggle}>
      <${Icon} name=${open ? 'down' : 'right'} size=${10} />
      <span>${title}</span>
    </button>
    ${open ? html`<div class="section-body">${children}</div>` : null}
  </div>`
}

/**
 * A linked PR or issue. It has no `href` on purpose: a real anchor lets middle-click, Ctrl/Shift-click
 * or "open in new window" navigate the panel's frame. It opens only through Orca (which asks first),
 * from the click or Enter that is its user gesture.
 */
export function RefLink({ item }: { item: { url: string; title: string; label: string } }): Out {
  return html`<a
    class="ref"
    role="link"
    tabindex="0"
    title=${item.title}
    onClick=${(event: MouseEvent) => {
      event.preventDefault()
      openExternal(item.url)
    }}
    onAuxClick=${(event: MouseEvent) => event.preventDefault()}
    onKeyDown=${(event: KeyboardEvent) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      event.stopPropagation()
      openExternal(item.url)
    }}
  >${item.label}</a>`
}
