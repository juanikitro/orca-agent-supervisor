# Vendored libraries

Browser ESM builds copied unmodified (except as noted) so the HTML panel needs no build step and no network.

| Library | Version | License | Source file |
| ------- | ------- | ------- | ----------- |
| preact | 10.29.8 | MIT | `dist/preact.module.js` -> `preact/preact.js` |
| preact/hooks | 10.29.8 | MIT | `hooks/dist/hooks.module.js` -> `preact/hooks.js` (the bare `"preact"` import rewritten to `./preact.js`) |
| htm | 3.1.1 | Apache-2.0 | `dist/htm.module.js` -> `htm/htm.js` |
| d3-force | 3.0.1 | ISC | `dist/d3-force.mjs` -> `d3/d3-force.js` (the bare `d3-quadtree`, `d3-dispatch` and `d3-timer` imports rewritten to `./d3-*.js`) |
| d3-quadtree | 3.0.2 | ISC | `dist/d3-quadtree.mjs` -> `d3/d3-quadtree.js` |
| d3-dispatch | 3.0.2 | ISC | `dist/d3-dispatch.mjs` -> `d3/d3-dispatch.js` |
| d3-timer | 3.0.2 | ISC | `dist/d3-timer.mjs` -> `d3/d3-timer.js` |

The four d3 packages share one ISC `LICENSE` (`d3/LICENSE`; the text is identical in each package). The `sourceMappingURL` comment lines were removed from the preact and htm builds. The `.d.ts` files beside them are hand-written minimal shims.
