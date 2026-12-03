// Pan and zoom math of the graph view. No DOM.

export interface Transform {
  /** Where the world origin lands in the viewport (px). */
  x: number
  y: number
  /** Zoom factor. */
  k: number
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function toWorld(t: Transform, point: { x: number; y: number }): { x: number; y: number } {
  return { x: (point.x - t.x) / t.k, y: (point.y - t.y) / t.k }
}

/** The transform that shows `bounds` entirely, centered, zoomed in at most to `maxScale`. */
export function fitTransform(
  bounds: Bounds | null,
  viewport: { w: number; h: number },
  opts: { pad?: number; maxScale?: number } = {}
): Transform {
  if (viewport.w <= 0 || viewport.h <= 0) return { x: 0, y: 0, k: 1 }
  if (!bounds) return { x: viewport.w / 2, y: viewport.h / 2, k: 1 }
  const pad = opts.pad ?? 40
  const width = Math.max(bounds.maxX - bounds.minX, 1)
  const height = Math.max(bounds.maxY - bounds.minY, 1)
  const k = Math.min((viewport.w - 2 * pad) / width, (viewport.h - 2 * pad) / height, opts.maxScale ?? 1.5)
  const scale = Math.max(k, 0.05)
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  return { x: viewport.w / 2 - cx * scale, y: viewport.h / 2 - cy * scale, k: scale }
}

/** Zooms by `factor` around a viewport point, which stays over the same world point. */
export function zoomAround(t: Transform, at: { x: number; y: number }, factor: number, limits: { min: number; max: number }): Transform {
  const k = Math.min(limits.max, Math.max(limits.min, t.k * factor))
  const world = toWorld(t, at)
  return { x: at.x - world.x * k, y: at.y - world.y * k, k }
}
