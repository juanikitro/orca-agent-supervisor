// Small helpers shared by the worker modules.
type HostError = Error & { code?: string }

/** One line for a host or CLI error: its code first when it has one. */
export function describe(error: unknown): string {
  const e = error as HostError
  return e?.code ? `${e.code}${e.message ? `: ${e.message}` : ''}` : String(e?.message ?? error)
}

/** Runs `fn` over `items`, at most `limit` at a time. */
export async function mapLimit<T>(items: readonly T[], limit: number, fn: (item: T) => Promise<unknown>) {
  let next = 0
  const run = async () => {
    while (next < items.length) await fn(items[next++])
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
}
