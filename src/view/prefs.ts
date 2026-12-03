// What the panel remembers, and where. No DOM, no host calls.
import { STORAGE_KEYS } from '../protocol'

/** Keys in the plugin storage. `notifyOnAttention` is shared: the worker reads it. */
export const PREF_KEYS = {
  hideEmpty: 'hideEmpty',
  attentionFirst: 'attentionFirst',
  notifyOnAttention: STORAGE_KEYS.notifyOnAttention,
  collapsed: 'collapsed',
  density: 'density',
  view: 'view'
} as const

export interface Prefs {
  hideEmpty: boolean
  attentionFirst: boolean
  notifyOnAttention: boolean
  /** Project ids whose table is folded. */
  collapsed: Record<string, boolean>
  /** Compact is the original look; comfortable adds spacing and lets text wrap to two lines. */
  density: Density
  /** Which view fills the panel: the board, the "needs me" queue, the graph or the message feed. */
  view: View
}

export type Density = 'compact' | 'comfortable'
export type View = 'board' | 'queue' | 'graph' | 'feed'
export const VIEWS: readonly View[] = ['board', 'queue', 'graph', 'feed']

export const DEFAULT_PREFS: Prefs = { hideEmpty: true, attentionFirst: false, notifyOnAttention: false, collapsed: {}, density: 'compact', view: 'board' }

const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)

/** Reads stored values; anything missing or of the wrong shape falls back to its default. */
export function parsePrefs(stored: Partial<Record<keyof Prefs, unknown>>): Prefs {
  const raw = stored.collapsed
  const collapsed: Record<string, boolean> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, value] of Object.entries(raw)) if (value === true) collapsed[id] = true
  }
  return {
    hideEmpty: bool(stored.hideEmpty, DEFAULT_PREFS.hideEmpty),
    attentionFirst: bool(stored.attentionFirst, DEFAULT_PREFS.attentionFirst),
    notifyOnAttention: bool(stored.notifyOnAttention, DEFAULT_PREFS.notifyOnAttention),
    collapsed,
    density: stored.density === 'comfortable' || stored.density === 'compact' ? stored.density : DEFAULT_PREFS.density,
    view: VIEWS.includes(stored.view as View) ? (stored.view as View) : DEFAULT_PREFS.view
  }
}
