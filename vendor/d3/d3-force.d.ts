// Minimal shim for the vendored d3-force build: only what the graph view uses.
export interface SimulationNodeDatum {
  index?: number
  x?: number
  y?: number
  vx?: number
  vy?: number
  fx?: number | null
  fy?: number | null
}

export interface SimulationLinkDatum<N extends SimulationNodeDatum> {
  source: N | string | number
  target: N | string | number
  index?: number
}

export interface Force<N extends SimulationNodeDatum> {
  (alpha: number): void
  initialize?(nodes: N[], random: () => number): void
}

export interface Simulation<N extends SimulationNodeDatum> {
  restart(): this
  stop(): this
  tick(iterations?: number): this
  nodes(): N[]
  nodes(nodes: N[]): this
  alpha(): number
  alpha(alpha: number): this
  alphaMin(alphaMin: number): this
  alphaDecay(decay: number): this
  alphaTarget(target: number): this
  velocityDecay(decay: number): this
  force(name: string): Force<N> | undefined
  force(name: string, force: Force<N> | null): this
  on(typenames: string, listener: ((this: Simulation<N>) => void) | null): this
}

export interface ForceLink<N extends SimulationNodeDatum, L extends SimulationLinkDatum<N>> extends Force<N> {
  links(): L[]
  links(links: L[]): this
  id(id: (node: N, index: number, nodes: N[]) => string | number): this
  distance(distance: number | ((link: L, index: number, links: L[]) => number)): this
  strength(strength: number | ((link: L, index: number, links: L[]) => number)): this
}

export interface ForceManyBody<N extends SimulationNodeDatum> extends Force<N> {
  strength(strength: number | ((node: N, index: number, nodes: N[]) => number)): this
  distanceMax(distance: number): this
}

export interface ForceCollide<N extends SimulationNodeDatum> extends Force<N> {
  radius(radius: number | ((node: N, index: number, nodes: N[]) => number)): this
  strength(strength: number): this
  iterations(iterations: number): this
}

export interface ForceAxis<N extends SimulationNodeDatum> extends Force<N> {
  strength(strength: number | ((node: N, index: number, nodes: N[]) => number)): this
}

export function forceSimulation<N extends SimulationNodeDatum>(nodes?: N[]): Simulation<N>
export function forceLink<N extends SimulationNodeDatum, L extends SimulationLinkDatum<N>>(links?: L[]): ForceLink<N, L>
export function forceManyBody<N extends SimulationNodeDatum>(): ForceManyBody<N>
export function forceCollide<N extends SimulationNodeDatum>(radius?: number | ((node: N, index: number, nodes: N[]) => number)): ForceCollide<N>
export function forceX<N extends SimulationNodeDatum>(x?: number): ForceAxis<N>
export function forceY<N extends SimulationNodeDatum>(y?: number): ForceAxis<N>
