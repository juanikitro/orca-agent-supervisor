// Preact + htm, vendored under /vendor (no build step, no network). `html` is the template tag.
import { h } from '../../vendor/preact/preact.js'
import htm from '../../vendor/htm/htm.js'

export { Fragment, render } from '../../vendor/preact/preact.js'
export { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from '../../vendor/preact/hooks.js'

/** Whatever a template renders; components are plain functions returning it. */
export type Out = unknown

export const html = htm.bind(h)
