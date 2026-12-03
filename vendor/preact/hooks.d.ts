// Minimal shim for the vendored preact/hooks build: only what the panel uses.
export function useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void]
export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void
export function useLayoutEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void
export function useRef<T>(initial: T): { current: T }
export function useRef<T>(initial: T | null): { current: T | null }
export function useCallback<T extends (...args: never[]) => unknown>(fn: T, deps: readonly unknown[]): T
export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T
