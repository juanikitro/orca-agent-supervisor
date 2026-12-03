// Minimal shim for the vendored preact build: only what the panel uses.
export interface VNode {
  readonly type: unknown
  readonly props: Record<string, unknown>
}
export function h(type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): VNode
export function render(vnode: unknown, parent: Element | Document | DocumentFragment): void
export const Fragment: unknown
