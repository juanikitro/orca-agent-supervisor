// Manifest entry of the panel (`"ui": "html"`): Orca transpiles this module and generates the page
// around it. Presentation only: it renders the worker's snapshot and forwards the person's actions
// to it; the worker owns every read and every action. Pure rules live in ../view, drawing in ./*.
import { App } from './app'
import { html, render } from './h'
import { FEED_CSS } from './feed'
import { QUEUE_CSS } from './queue'
import { HEADER_CSS } from './header'
import { CSS } from './styles'

const style = document.createElement('style')
style.textContent = CSS + HEADER_CSS + QUEUE_CSS + FEED_CSS
document.head.append(style)

const root = document.createElement('div')
document.body.append(root)
render(html`<${App} />`, root)
