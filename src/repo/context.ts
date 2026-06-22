/** Lightweight, lazy repo awareness for the status bar. Never dumped into prompts. */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

export interface RepoContext {
  branch?: string
  dirty: boolean
  packageManager?: string
}

function git(cwd: string, args: string[]): string | undefined {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return undefined
  }
}

function detectPackageManager(cwd: string): string | undefined {
  if (existsSync(join(cwd, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(join(cwd, 'yarn.lock'))) return 'yarn'
  if (existsSync(join(cwd, 'bun.lockb'))) return 'bun'
  if (existsSync(join(cwd, 'package-lock.json'))) return 'npm'
  if (existsSync(join(cwd, 'requirements.txt')) || existsSync(join(cwd, 'pyproject.toml'))) return 'pip'
  if (existsSync(join(cwd, 'Cargo.toml'))) return 'cargo'
  if (existsSync(join(cwd, 'go.mod'))) return 'go'
  return undefined
}

export function getRepoContext(cwd: string): RepoContext {
  const branch = git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])
  const status = git(cwd, ['status', '--porcelain'])
  return {
    branch: branch && branch !== 'HEAD' ? branch : undefined,
    dirty: Boolean(status && status.length > 0),
    packageManager: detectPackageManager(cwd),
  }
}

/** `git diff --stat` (or full diff) for the /diff command. */
export function gitDiff(cwd: string, stat = true): string {
  return git(cwd, stat ? ['diff', '--stat'] : ['diff']) ?? ''
}
