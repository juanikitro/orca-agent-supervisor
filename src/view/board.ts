/** The Board becomes one list per project when its own container is narrow. */
export const BOARD_NARROW_MAX_WIDTH = 640

export function isNarrowBoardWidth(width: number): boolean {
  return width <= BOARD_NARROW_MAX_WIDTH
}
