// Focus trap arithmetic for the modal. No DOM.

/** Index to focus after Tab (or Shift+Tab) among `count` focusable elements; -1 when none. */
export function nextFocusIndex(count: number, current: number, backwards: boolean): number {
  if (count === 0) return -1
  if (current < 0) return backwards ? count - 1 : 0
  return backwards ? (current - 1 + count) % count : (current + 1) % count
}
