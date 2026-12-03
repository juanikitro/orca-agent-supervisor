// Runs Orca's own CLI for what the host API does not expose: the read-only commands below and
// `repo add` (Add project). Always with a timeout and no shell.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'

const TIMEOUT_MS = 15_000
const MAX_BUFFER = 8 * 1024 * 1024

/**
 * The worker runs inside Orca's own executable (`process.execPath`); the CLI ships beside it:
 * `<install>/resources/bin/orca(.exe)` on Windows and Linux, `Orca.app/Contents/Resources/bin/orca`
 * on macOS. Returns null when none exists.
 */
export function findOrcaCli(execPath = process.execPath, platform = process.platform): string | null {
  const exe = platform === 'win32' ? 'orca.exe' : 'orca'
  const dir = dirname(execPath)
  const candidates = [join(dir, 'resources', 'bin', exe), join(dir, '..', 'Resources', 'bin', exe)]
  return candidates.find((p) => existsSync(p)) ?? null
}

export type ReadOnlyCommand = 'inbox' | 'worker-list' | 'agent-list' | 'worktree-list' | 'agent-installed'

const ARGS: Record<ReadOnlyCommand, string[]> = {
  inbox: ['orchestration', 'inbox', '--json', '--full', '--limit', '200'],
  'worker-list': ['orchestration', 'worker-list', '--json', '--full', '--limit', '100'],
  'agent-list': ['agent', 'list', '--json'],
  'worktree-list': ['worktree', 'list', '--json'],
  'agent-installed': ['agent', 'installed', '--json']
}

export function runOrcaCli(cli: string, command: ReadOnlyCommand): Promise<unknown> {
  return execJson(cli, ARGS[command])
}

/**
 * The one command that changes Orca: `orca repo add`, registering a Git repository as a project.
 * The path goes as its own argument (no shell); callers validate it first.
 */
export function addRepoWithCli(cli: string, path: string): Promise<unknown> {
  // Its refusals carry a generic code (`runtime_error`) and a useful message, so the message wins.
  return execJson(cli, ['repo', 'add', '--path', path, '--kind', 'git', '--json'], true)
}

function execJson(cli: string, args: string[], messageFirst = false): Promise<unknown> {
  return new Promise((resolve, reject) => {
    execFile(
      cli,
      args,
      { timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, windowsHide: true },
      (error, stdout) => {
        if (error && !stdout) return reject(error)
        try {
          const parsed = JSON.parse(stdout) as { ok?: boolean; error?: { code?: string; message?: string } }
          if (parsed.ok === false) {
            const { code, message } = parsed.error ?? {}
            return reject(new Error((messageFirst ? message ?? code : code ?? message) ?? 'cli_error'))
          }
          resolve(parsed)
        } catch {
          reject(error ?? new Error('The Orca CLI did not answer with JSON.'))
        }
      }
    )
  })
}
