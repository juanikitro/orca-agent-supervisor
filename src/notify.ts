// Pure rule for "an agent started needing you": compares the Needs attention rows of the
// previous snapshot with the new ones. No host calls, no timers.

export interface AttentionRow {
  key: string
  /** When this wait started (ms since epoch): the same key with the same `since` is the same wait. */
  since: number
}

/** Remembered waits are capped so a long-running worker cannot grow without bound. */
const MAX_REMEMBERED = 1000

export interface NotifyStep<T extends AttentionRow> {
  /** What to remember for the next call. */
  next: Map<string, number>
  /** Waits that were not known before: notify these. */
  fresh: T[]
}

/**
 * `previous` is null for the first snapshot after activation: it only becomes the baseline, so
 * agents already waiting at startup never notify. Afterwards a row notifies once per (key, since);
 * a wait that disappears and comes back unchanged stays quiet, and one that stays in the queue
 * while its `since` moves (blocked to waiting) is the same wait.
 */
export function detectNewWaits<T extends AttentionRow>(
  previous: ReadonlyMap<string, number> | null,
  rows: readonly T[],
  /**
   * Keys that were in the queue in the previous snapshot. A key still there with a new `since`
   * is the same wait changing kind (blocked to waiting), not a new one.
   */
  waitingBefore: ReadonlySet<string> = new Set()
): NotifyStep<T> {
  const next = new Map(previous ?? [])
  const fresh: T[] = []
  for (const row of rows) {
    if (previous !== null && previous.get(row.key) !== row.since && !waitingBefore.has(row.key)) fresh.push(row)
    next.delete(row.key)
    next.set(row.key, row.since)
  }
  while (next.size > MAX_REMEMBERED) next.delete(next.keys().next().value as string)
  return { next, fresh: previous === null ? [] : fresh }
}
