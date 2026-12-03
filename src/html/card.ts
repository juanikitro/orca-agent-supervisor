// One agent card, with its footer and its folded Subagents and Messages sections.
import type { AgentView, MessageView, SubagentView } from '../protocol'
import { badgeOf, cardFacts, formatDuration, isLongWait, SUBAGENT_TONE, sessionKey } from '../view/layout'
import { TIP_ID } from './popups'
import { html, type Out } from './h'
import { Icon } from './icons'
import { AgentMark, Badge, IconButton, RefLink, Section } from './parts'

/** What every card needs from the app: state to read and actions to call. */
export interface CardContext {
  now: number
  scheme: 'light' | 'dark'
  listed: ReadonlySet<string>
  highlighted: string | null
  /** Keys of the cards related to the hovered or focused one: drawn like a pressed highlight. */
  related: ReadonlySet<string>
  /** Key of the card the tooltip describes, if any. */
  tipKey: string | null
  busyKey: string | null
  openSections: Record<string, boolean>
  open(key: string): void
  close(key: string): void
  highlight(mark: string): void
  /** The pointer or keyboard focus entered (el set) or left (null) a card. */
  hover(key: string | null, el?: HTMLElement): void
  /** Opens the context menu of a card at a viewport point. */
  menu(key: string, at: { x: number; y: number }): void
  toggleSection(id: string): void
}

function SummaryLine({ agent, ctx }: { agent: AgentView; ctx: CardContext }): Out {
  const badge = badgeOf(agent)
  const long = isLongWait(agent, ctx.now)
  return html`<span class="line">
    <span class="row">
      <${AgentMark} agent=${agent.agent} scheme=${ctx.scheme} />
      <span class="title trunc">${agent.title ?? agent.workspaceName}</span>
      <span class=${`time${long ? ' danger' : ''}`}>${formatDuration(ctx.now - agent.since)}</span>
    </span>
    ${badge || agent.lastMessage
      ? html`<span class="row sub">
          ${badge ? html`<${Badge} tone=${badge.tone}>${badge.label}<//>` : null}
          ${agent.lastMessage ? html`<span class="muted trunc">${agent.lastMessage}</span>` : null}
        </span>`
      : null}
  </span>`
}

function SubagentRow({ sub, ctx }: { sub: SubagentView; ctx: CardContext }): Out {
  const target = sessionKey(sub.sessionId, ctx.listed)
  return html`<div class="item">
    <span class="row">
      ${sub.kind === 'worker' ? html`<${AgentMark} agent=${sub.agent} scheme=${ctx.scheme} />` : html`<${Badge}>subagent<//>`}
      <span class="trunc">${sub.label}</span>
    </span>
    <span class="row end">
      <${Badge} tone=${SUBAGENT_TONE[sub.status]}>${sub.status}<//>
      ${sub.since !== null ? html`<span class="time">${formatDuration(ctx.now - sub.since)}</span>` : null}
      ${target ? html`<${IconButton} icon="next" label="Open this worker's card" onClick=${() => ctx.open(target)} />` : null}
    </span>
  </div>`
}

function MessageRow({ message, ctx }: { message: MessageView; ctx: CardContext }): Out {
  const target = sessionKey(message.peerSessionId, ctx.listed)
  const arrow = message.direction === 'out' ? '→' : '←'
  return html`<div class="item stack">
    <span class="row between">
      <span class="row">
        <${Badge} tone=${message.needsReply ? 'warning' : 'neutral'}>${message.type}<//>
        <span class="muted trunc">${`${arrow} ${message.peerLabel}`}</span>
      </span>
      <span class="row end">
        <span class="time">${formatDuration(ctx.now - message.at)}</span>
        ${target
          ? html`<${IconButton}
              icon="next"
              label=${message.direction === 'out' ? `Go to recipient: ${message.peerLabel}` : `Go to sender: ${message.peerLabel}`}
              onClick=${() => ctx.open(target)}
            />`
          : null}
      </span>
    </span>
    ${message.subject ? html`<span class="trunc">${message.subject}</span>` : null}
  </div>`
}

/**
 * @param elsewhere chat agents of the same worktree on other cards (other columns): opening any
 *   of them opens the same worktree, so the card says so and can highlight them.
 */
export function AgentCard({ agents, elsewhere, ctx }: { agents: AgentView[]; elsewhere: number; ctx: CardContext }): Out {
  const facts = cardFacts(agents)
  const cardKey = facts.first.key
  const busy = agents.some((a) => ctx.busyKey === a.key)
  const lit = facts.isLit(ctx.highlighted) || ctx.related.has(cardKey)
  const sectionOpen = (id: string) => ctx.openSections[`${cardKey}:${id}`] === true
  const worktreeOn = ctx.highlighted === facts.worktreeMark
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    event.preventDefault()
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    ctx.menu(cardKey, { x: rect.left + 8, y: rect.top + Math.min(rect.height, 24) })
  }
  return html`<div
    class=${`card${lit ? ' lit' : ''}`}
    data-card-key=${cardKey}
    onPointerEnter=${(e: Event) => ctx.hover(cardKey, e.currentTarget as HTMLElement)}
    onPointerLeave=${() => ctx.hover(null)}
    onFocusCapture=${(e: Event) => {
      // Only keyboard focus: a click also focuses the button and must not pop a tooltip.
      if ((e.target as HTMLElement).matches(':focus-visible')) ctx.hover(cardKey, e.currentTarget as HTMLElement)
    }}
    onBlurCapture=${(e: FocusEvent) => {
      if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) ctx.hover(null)
    }}
    onContextMenu=${(event: MouseEvent) => {
      event.preventDefault()
      ctx.menu(cardKey, { x: event.clientX, y: event.clientY })
    }}
    onKeyDown=${onKeyDown}
  >
    <button
      type="button"
      class="summary"
      aria-describedby=${ctx.tipKey === cardKey ? TIP_ID : undefined}
      disabled=${busy}
      aria-label=${`Open ${facts.title}`}
      onClick=${() => ctx.open(cardKey)}
    >
      ${agents.map((agent) => html`<${SummaryLine} key=${agent.key} agent=${agent} ctx=${ctx} />`)}
      <span class="muted trunc where">${facts.where}</span>
    </button>
    ${facts.hasFooter(elsewhere)
      ? html`<div class="footer">
          <span class="refs">${facts.refs.map((item) => html`<${RefLink} key=${item.url} item=${item} />`)}</span>
          <span class="row end">
            ${elsewhere > 0
              ? html`<button
                  type="button"
                  class=${`chip${worktreeOn ? ' on' : ''}`}
                  aria-pressed=${worktreeOn}
                  title=${`${elsewhere} more agent${elsewhere === 1 ? '' : 's'} in this worktree, in another column. Orca opens the worktree, not a single chat, so any of them opens the same place. Click to highlight them.`}
                  onClick=${() => ctx.highlight(facts.worktreeMark)}
                >
                  <${Icon} name="layers" size=${10} />${`+${elsewhere}`}
                </button>`
              : null}
            ${facts.groups.map((group) => {
              const mark = `link:${group}`
              const on = ctx.highlighted === mark
              return html`<button
                key=${mark}
                type="button"
                class=${`chip accent${on ? ' on' : ''}`}
                aria-pressed=${on}
                title="Highlight the sessions this one talks or works with"
                onClick=${() => ctx.highlight(mark)}
              >
                <${Icon} name="link" size=${10} />${String(group)}
              </button>`
            })}
            ${facts.canClose
              ? html`<${IconButton}
                  icon="close"
                  label="Close terminal: focus it, check the agent is still done, then close it"
                  danger
                  disabled=${busy}
                  onClick=${() => ctx.close(cardKey)}
                />`
              : null}
          </span>
        </div>`
      : null}
    ${facts.subagentsTitle
      ? html`<${Section} title=${facts.subagentsTitle} open=${sectionOpen('subagents')} onToggle=${() => ctx.toggleSection(`${cardKey}:subagents`)}>
          ${facts.subagents.map((sub) => html`<${SubagentRow} key=${sub.id} sub=${sub} ctx=${ctx} />`)}
        <//>`
      : null}
    ${facts.messagesTitle
      ? html`<${Section} title=${facts.messagesTitle} open=${sectionOpen('messages')} onToggle=${() => ctx.toggleSection(`${cardKey}:messages`)}>
          ${facts.messages.map((message) => html`<${MessageRow} key=${`${message.id}:${message.direction}`} message=${message} ctx=${ctx} />`)}
        <//>`
      : null}
  </div>`
}
