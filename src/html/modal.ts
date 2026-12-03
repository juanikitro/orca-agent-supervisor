// The Create worktree modal: a dimmed backdrop and a centered dialog over the panel. It never
// takes part in the list's layout. Escape, the backdrop, X and Cancel close it; Tab stays inside.
import type { LaunchableAgent, ProjectView } from '../protocol'
import { nextFocusIndex } from '../view/focus'
import { afterCreate, agentOptions, buildCreateInput, emptyForm, hostLabel, MAX_NAME_CHARS, MAX_PROMPT_CHARS, NO_AGENT, resolveAgent, type WorktreeForm } from '../view/form'
import { html, useEffect, useRef, useState, type Out } from './h'
import { messageOf } from './host'
import { IconButton } from './parts'

const FOCUSABLE = 'button, input, select, textarea, summary, [tabindex]'

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('disabled') && el.tabIndex >= 0 && el.getClientRects().length > 0
  )
}

export function CreateWorktreeModal(props: { project: ProjectView; launchable: LaunchableAgent[]; onClose: () => void }): Out {
  const [form, setForm] = useState<WorktreeForm>(() => emptyForm(props.launchable))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement | null>(null)
  const nameInput = useRef<HTMLInputElement | null>(null)
  const mounted = useRef(true)
  // The key handler is installed once: it reads the latest values from here.
  const latest = useRef({ form, busy, props })
  latest.current = { form, busy, props }

  const patch = (change: Partial<WorktreeForm>) => setForm((prev) => ({ ...prev, ...change }))
  const agent = resolveAgent(form.agent, props.launchable)

  async function submit(): Promise<void> {
    const { form: current, busy: running, props: p } = latest.current
    if (running) return
    setBusy(true)
    setError(null)
    try {
      const input = buildCreateInput(p.project.id, { ...current, agent: resolveAgent(current.agent, p.launchable) })
      const result = await orca.plugin.request('supervisor.createWorktree', input)
      if (!mounted.current) return
      if (!result.ok) {
        setError(result.reason ?? 'The worktree was not created.')
        return
      }
      const next = afterCreate(current)
      if (next.keepOpen) {
        setForm(next.form)
        setTimeout(() => nameInput.current?.focus(), 0)
      } else {
        p.onClose()
      }
    } catch (e) {
      if (mounted.current) setError(messageOf(e))
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  useEffect(() => {
    mounted.current = true
    nameInput.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      const root = dialog.current
      if (!root) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (!latest.current.busy) latest.current.props.onClose()
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        void submit()
      } else if (event.key === 'Tab') {
        const items = focusables(root)
        const at = items.indexOf(document.activeElement as HTMLElement)
        const next = nextFocusIndex(items.length, at, event.shiftKey)
        if (next < 0) {
          event.preventDefault()
          root.focus()
        } else if (at < 0 || (event.shiftKey ? at === 0 : at === items.length - 1)) {
          event.preventDefault()
          items[next].focus()
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      mounted.current = false
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])

  const { project } = props
  return html`<div
    class="backdrop"
    onMouseDown=${(e: MouseEvent) => {
      if (e.target === e.currentTarget && !busy) props.onClose()
    }}
  >
    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="wt-title" tabindex="-1" ref=${dialog}>
      <form
        onSubmit=${(e: Event) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div class="dialog-head">
          <h2 id="wt-title">Create worktree</h2>
          <${IconButton} icon="close" label="Close" onClick=${props.onClose} disabled=${busy} />
        </div>
        <dl class="facts">
          <div><dt>Project</dt><dd>${project.name}</dd></div>
          <div><dt>Run on</dt><dd>${hostLabel(project.hostId)}</dd></div>
        </dl>
        <div class="field">
          <label for="wt-name">Name</label>
          <input
            id="wt-name"
            ref=${nameInput}
            type="text"
            autocomplete="off"
            placeholder="Name or branch (blank: Orca picks one)"
            maxLength=${MAX_NAME_CHARS}
            value=${form.name}
            disabled=${busy}
            onInput=${(e: Event) => patch({ name: (e.currentTarget as HTMLInputElement).value })}
          />
        </div>
        <div class="field">
          <label for="wt-agent">Agent (optional)</label>
          <select
            id="wt-agent"
            value=${agent || NO_AGENT}
            disabled=${busy}
            onChange=${(e: Event) => {
              const value = (e.currentTarget as HTMLSelectElement).value
              patch({ agent: value === NO_AGENT ? '' : value })
            }}
          >
            ${agentOptions(props.launchable).map(
              (o) => html`<option key=${o.value} value=${o.value} selected=${o.value === (agent || NO_AGENT)}>${o.label}</option>`
            )}
          </select>
        </div>
        ${agent
          ? html`<div class="field">
              <label for="wt-prompt">Prompt (optional)</label>
              <textarea
                id="wt-prompt"
                rows="3"
                maxLength=${MAX_PROMPT_CHARS}
                value=${form.prompt}
                disabled=${busy}
                onInput=${(e: Event) => patch({ prompt: (e.currentTarget as HTMLTextAreaElement).value })}
              ></textarea>
            </div>`
          : null}
        <details class="advanced">
          <summary>Advanced</summary>
          <label class="check">
            <input type="checkbox" checked=${form.skipSetup} disabled=${busy} onChange=${(e: Event) => patch({ skipSetup: (e.currentTarget as HTMLInputElement).checked })} />
            <span>Skip setup script</span>
          </label>
          <label class="check">
            <input type="checkbox" checked=${form.open} disabled=${busy} onChange=${(e: Event) => patch({ open: (e.currentTarget as HTMLInputElement).checked })} />
            <span>Open when created</span>
          </label>
        </details>
        <label class="switch more">
          <input type="checkbox" role="switch" checked=${form.createMore} disabled=${busy} onChange=${(e: Event) => patch({ createMore: (e.currentTarget as HTMLInputElement).checked })} />
          <span class="track" aria-hidden="true"></span>
          <span>Create more</span>
        </label>
        ${error ? html`<div class="callout warn" role="alert">${error}</div>` : null}
        <div class="dialog-actions">
          <button type="button" class="btn" disabled=${busy} onClick=${props.onClose}>Cancel</button>
          <button type="submit" class="btn primary" disabled=${busy}>${busy ? 'Creating…' : 'Create'}</button>
        </div>
      </form>
    </div>
  </div>`
}
