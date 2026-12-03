// Small pure decisions the panel makes about its own state and links. No DOM, no host calls.

/** Only web links may leave the panel through Orca's shell. */
export function isWebUrl(url: string): boolean {
  return /^https?:\/\//i.test(url)
}

/** Drops folded-state ids of projects that no longer exist; returns the same object when nothing changes. */
export function pruneCollapsed(collapsed: Record<string, boolean>, projectIds: readonly string[]): Record<string, boolean> {
  const known = new Set(projectIds)
  const ids = Object.keys(collapsed)
  if (ids.every((id) => known.has(id))) return collapsed
  const next: Record<string, boolean> = {}
  for (const id of ids) if (known.has(id)) next[id] = collapsed[id]
  return next
}

/** What the modal state holds when the header's "+" opened it: no project is preferred. */
export const ANY_PROJECT = '__any_project__'

/**
 * The Create worktree modal stays open while the snapshot is ready. Its project is chosen inside
 * the form (and can be added there), so a project that disappears does not close it.
 */
export function shouldKeepModal(creating: string | null, snapshot: { status: string }): boolean {
  return creating !== null && snapshot.status === 'ready'
}

/** A tooltip needs an anchor with a finite position and a real size. */
export function validAnchor(rect: { x: number; y: number; w: number; h: number }): boolean {
  return [rect.x, rect.y, rect.w, rect.h].every(Number.isFinite) && rect.w > 0 && rect.h > 0
}
