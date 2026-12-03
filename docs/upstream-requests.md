# Upstream requests for Orca (drafts, not filed)

Agent Supervisor works around four gaps in Orca's plugin API (host API 1.10, Orca 1.4.287).
Each draft below is ready to file at github.com/stablyai/orca once the maintainer decides to.
Each was verified against the installed Orca.

## 1. Focus a chat agent by its session

**Problem.** A plugin can focus an agent that runs in a terminal (`terminal.focus`), but not an
agent chat. Chat agents report `terminalId: null` in `agents.list`, so the only option is
`workspace.open`, which shows whichever tab was last active. With two chats in one worktree, the
plugin opens the wrong one.

**Evidence.** `orca terminal switch --terminal <chat paneKey>` answers `terminal_handle_stale`.
The only CLI that opens a chat is `orca bot chats open`, for bots. `agent.resume` would start a
second copy of the conversation.

**Ask.** A worker method such as `agent.focus({ sessionId })` or `chat.focus({ paneKey })`
(capability `workspace:write`, desktop only), behaving like clicking the chat's tab.

## 2. Orchestration, last reply and linked items in the plugin API

**Problem.** Several useful facts exist only in the CLI's JSON, which a plugin must parse without
a versioned contract:

- orchestration workers and mailbox (`orca orchestration worker-list`, `inbox`),
- each agent's last assistant message (`orca agent list`, `lastAssistantMessage`),
- PRs and issues linked to a worktree (`orca worktree list`, `linkedItems`),
- installed agent CLIs (`orca agent installed`).

**Ask.** Read-only host methods for these (for example `orchestration.listWorkers`,
`orchestration.listMessages`, a `lastMessage` field on `agents.list`, `linkedItems` on
`workspace.list`, `agent.listInstalled`), with an event when mail arrives. Also: the Run's
coordinator session (`coordinator_handle` is null today, so plugins must infer it), and the
provider session id next to `orcaSessionId` in `agent list` (today plugins can only join the two
through `paneKey` from `agent.status.changed`).

## 3. Tool hooks for agent chats

**Problem.** `agent.tool.before` / `agent.tool.after` fire for Claude in Orca terminals, not for
Orca's agent chats, so a plugin cannot see subagents (Agent/Task calls) of chat sessions.

**Ask.** Fire the observe-only `agent.tool.after` (and ideally `agent.tool.before`) for chat
sessions too, with the session id in the payload.

## 4. Open a plugin's panel from a command

**Problem.** A keybinding or status bar item can only run built-in actions such as
`sidebar.right.toggle`; it cannot show a specific plugin panel.

**Ask.** A built-in action or host method `panels.reveal({ id })` for the plugin's own panels.
