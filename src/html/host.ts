// Everything the panel asks of Orca and the worker, in one place. Failures never throw out of here.
import { PREF_KEYS, parsePrefs, type Prefs } from '../view/prefs'
import type { ActionResult, Snapshot } from '../protocol'
import { isWebUrl } from '../view/guards'

/** The worker reads the Orca CLI only while a panel says it is visible; it expects this often. */
const HEARTBEAT_MS = 60_000

export function messageOf(error: unknown): string {
  const e = error as { code?: string; message?: string }
  return e?.code ? `${e.code}: ${e.message ?? ''}`.trim() : String(e?.message ?? error)
}

export function readSnapshot(): Promise<Snapshot> {
  return orca.plugin.request('supervisor.snapshot', undefined, { timeoutMs: 60_000 })
}

export function refreshSnapshot(): Promise<Snapshot> {
  return orca.plugin.request('supervisor.refresh', undefined, { timeoutMs: 60_000 })
}

export function act(kind: 'supervisor.open' | 'supervisor.close', key: string): Promise<ActionResult> {
  return orca.plugin.request(kind, { key })
}

export function onSnapshot(handler: (next: Snapshot) => void): () => void {
  const subscription = orca.plugin.on('supervisor.changed', handler)
  return () => subscription.dispose()
}

/** Opens a linked PR or issue. Needs a user gesture: call it from the click handler. */
export function openExternal(url: string): void {
  if (!isWebUrl(url)) return
  try {
    void orca.shell?.openExternal(url).catch(() => undefined)
  } catch {
    // The person cancelled, or this Orca has no shell: nothing to do.
  }
}

/** Loads the remembered switches; a missing or unreadable store gives the defaults. */
export async function loadPrefs(): Promise<Prefs> {
  const read = (key: string) => orca.storage.get(key).catch(() => null)
  const [hideEmpty, attentionFirst, notifyOnAttention, collapsed, density, view] = await Promise.all([
    read(PREF_KEYS.hideEmpty),
    read(PREF_KEYS.attentionFirst),
    read(PREF_KEYS.notifyOnAttention),
    read(PREF_KEYS.collapsed),
    read(PREF_KEYS.density),
    read(PREF_KEYS.view)
  ])
  return parsePrefs({
    hideEmpty: hideEmpty ?? undefined,
    attentionFirst: attentionFirst ?? undefined,
    notifyOnAttention: notifyOnAttention ?? undefined,
    collapsed: collapsed ?? undefined,
    density: density ?? undefined,
    view: view ?? undefined
  })
}

export function savePref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
  orca.storage.set(PREF_KEYS[key], value).catch(() => undefined)
}

/**
 * Tells the worker this panel is visible: now, when the page is shown or hidden, and every 60 s
 * while it is shown. Returns the cleanup.
 */
export function startHeartbeat(): () => void {
  const tell = (visible: boolean) => {
    // An older worker may not know the request: ignore every failure.
    orca.plugin.request('supervisor.visible', { visible }).catch(() => undefined)
  }
  const shown = () => document.visibilityState === 'visible'
  const onChange = () => tell(shown())
  const onHide = () => tell(false)
  tell(shown())
  document.addEventListener('visibilitychange', onChange)
  window.addEventListener('pagehide', onHide)
  const timer = setInterval(() => {
    if (shown()) tell(true)
  }, HEARTBEAT_MS)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
    window.removeEventListener('pagehide', onHide)
    tell(false)
  }
}

export function currentScheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}
