// Copies the Orca typings `orca plugin types` writes to .orca/types (git-ignored) into
// typings/orca, which is committed so CI can type-check without an Orca install.
// Run after updating Orca: `npm run typings:sync`.
import { cpSync, existsSync, rmSync } from 'node:fs'

if (!existsSync('.orca/types/tsconfig.json')) {
  console.error('Missing .orca/types: run `orca plugin types .` first.')
  process.exit(1)
}
rmSync('typings/orca', { recursive: true, force: true })
cpSync('.orca/types', 'typings/orca', { recursive: true })
console.log('typings/orca updated from .orca/types')
