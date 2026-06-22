/**
 * Reads Claude Code's own session transcripts so ccui can list / resume them.
 * Transcripts live at ~/.claude/projects/<sanitized-cwd>/<session-id>.jsonl.
 *
 * We never hand-resolve a transcript path for resuming (Bun.hash vs Node hash
 * mismatch for long paths) — resume is always done via the CLI's --resume.
 * Listing tolerates the hash mismatch by also scanning + matching on `cwd`.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface SessionMeta {
  sessionId: string
  firstPrompt?: string
  summary?: string
  gitBranch?: string
  cwd?: string
  lastModified: number
}

function projectsDir(): string {
  const base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
  return join(base, 'projects')
}

/** Mirrors the CLI's short-path sanitizer (non-alphanumeric → '-'). */
function sanitize(cwd: string): string {
  return cwd.replace(/[^a-zA-Z0-9]/g, '-')
}

function parseTranscriptHead(path: string): Omit<SessionMeta, 'sessionId' | 'lastModified'> {
  const out: Omit<SessionMeta, 'sessionId' | 'lastModified'> = {}
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return out
  }
  const lines = text.split('\n').slice(0, 200)
  for (const line of lines) {
    if (!line.trim()) continue
    let obj: Record<string, unknown>
    try {
      obj = JSON.parse(line)
    } catch {
      continue
    }
    if (!out.cwd && typeof obj.cwd === 'string') out.cwd = obj.cwd
    if (!out.gitBranch && typeof obj.gitBranch === 'string') out.gitBranch = obj.gitBranch
    if (!out.summary && obj.type === 'summary' && typeof obj.summary === 'string') out.summary = obj.summary
    if (!out.firstPrompt && obj.type === 'user') {
      const msg = obj.message as { content?: unknown } | undefined
      if (typeof msg?.content === 'string') out.firstPrompt = msg.content.slice(0, 120)
    }
    if (out.summary && out.firstPrompt && out.cwd) break
  }
  return out
}

/** Candidate project directories that might hold sessions for `cwd`. */
function candidateDirs(cwd: string): string[] {
  const root = projectsDir()
  if (!existsSync(root)) return []
  const exact = join(root, sanitize(cwd))
  const dirs: string[] = []
  if (existsSync(exact)) dirs.push(exact)
  // Fallback: scan all and match cwd from transcript head.
  try {
    for (const name of readdirSync(root)) {
      const full = join(root, name)
      if (full !== exact && statSync(full).isDirectory()) dirs.push(full)
    }
  } catch {
    /* ignore */
  }
  return dirs
}

export function listSessions(cwd: string, limit = 20): SessionMeta[] {
  const out: SessionMeta[] = []
  const exactDir = join(projectsDir(), sanitize(cwd))
  for (const dir of candidateDirs(cwd)) {
    let files: string[]
    try {
      files = readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
    } catch {
      continue
    }
    for (const f of files) {
      const path = join(dir, f)
      let mtime = 0
      try {
        mtime = statSync(path).mtimeMs
      } catch {
        continue
      }
      const head = parseTranscriptHead(path)
      // When scanning fallback dirs, only include sessions whose cwd matches.
      if (dir !== exactDir && head.cwd !== cwd) continue
      out.push({ sessionId: f.replace(/\.jsonl$/, ''), lastModified: mtime, ...head })
    }
  }
  return out.sort((a, b) => b.lastModified - a.lastModified).slice(0, limit)
}
