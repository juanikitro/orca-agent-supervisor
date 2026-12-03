// Which bundled icon shows for an agent kind. No DOM.

/** Agent kinds with a bundled icon; Codex has a light and a dark variant. */
const AGENT_ICONS: Record<string, string> = {
  claude: 'assets/agents/claude.png',
  gemini: 'assets/agents/gemini.png',
  cursor: 'assets/agents/cursor.png',
  copilot: 'assets/agents/copilot.png',
  opencode: 'assets/agents/opencode.png',
  amp: 'assets/agents/amp.png',
  droid: 'assets/agents/droid.png'
}

/** The icon path (relative to the plugin root), or null when none ships for the agent. */
export function agentIconSrc(agent: string | null, scheme: 'light' | 'dark'): string | null {
  const kind = agent?.toLowerCase() ?? ''
  if (kind === 'codex') return `assets/agents/codex-${scheme}.png`
  return AGENT_ICONS[kind] ?? null
}
