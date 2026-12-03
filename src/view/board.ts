/** The Board becomes one list per project when its own container is narrow. */
export const BOARD_NARROW_MAX_WIDTH = 640

export function isNarrowBoardWidth(width: number): boolean {
  return width <= BOARD_NARROW_MAX_WIDTH
}

type BoardResizeObserver = Pick<ResizeObserver, 'observe' | 'disconnect'>
type BoardResizeObserverFactory = (callback: ResizeObserverCallback) => BoardResizeObserver

/** Measures the mounted Board immediately, then reports container resizes until disposed. */
export function observeBoardWidth(
  element: HTMLElement,
  onWidth: (width: number) => void,
  createObserver: BoardResizeObserverFactory = (callback) => new ResizeObserver(callback)
): () => void {
  let active = true
  const observer = createObserver((entries) => {
    if (!active) return
    const entry = entries[0]
    if (entry) onWidth(entry.contentRect.width)
  })

  onWidth(element.getBoundingClientRect().width)
  observer.observe(element)

  return () => {
    active = false
    observer.disconnect()
  }
}
