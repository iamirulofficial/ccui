/**
 * Turns an Edit/Write/MultiEdit/NotebookEdit tool *input* into a structured
 * line diff we can render with color — instead of the one-line summary. The
 * `claude` binary already sends old_string/new_string (Edit), content (Write),
 * or an edits[] array (MultiEdit) in the tool_use payload, so this is a pure
 * render-time transform with no process/protocol dependency (fully unit-testable).
 */
import { diffLines } from 'diff'
import { isAbsolute, relative } from 'node:path'

export type DiffLineType = 'add' | 'del' | 'ctx'
export interface DiffLine {
  type: DiffLineType
  text: string
}
export interface EditDiff {
  filePath?: string
  lines: DiffLine[]
  added: number
  removed: number
  /** how many lines were dropped by the cap (0 if none) */
  truncated: number
}

/** Tools whose input we can render as a +/- diff. */
export function isEditTool(name: string): boolean {
  return name === 'Edit' || name === 'MultiEdit' || name === 'Write' || name === 'NotebookEdit'
}

/** Cap so a giant edit can't flood the scrollback / push prompt keys off screen. */
export const MAX_DIFF_LINES = 200

/** Split a diff chunk's value into lines, dropping the trailing empty from a final \n. */
function splitLines(value: string): string[] {
  const parts = value.split('\n')
  if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()
  return parts
}

/** Line-level diff of two strings → tagged lines. */
export function buildDiffLines(oldStr: string, newStr: string): DiffLine[] {
  const out: DiffLine[] = []
  for (const change of diffLines(oldStr ?? '', newStr ?? '')) {
    const type: DiffLineType = change.added ? 'add' : change.removed ? 'del' : 'ctx'
    for (const text of splitLines(change.value)) out.push({ type, text })
  }
  return out
}

const asString = (input: Record<string, unknown>, key: string): string | undefined =>
  typeof input[key] === 'string' ? (input[key] as string) : undefined

/**
 * Build a structured diff from a tool-use input, or null if the tool isn't an
 * edit tool or the payload is missing the fields we need.
 */
export function buildEditDiff(name: string, input: Record<string, unknown>): EditDiff | null {
  const filePath = asString(input, 'file_path') ?? asString(input, 'path')
  let lines: DiffLine[] = []

  switch (name) {
    case 'Edit': {
      const o = asString(input, 'old_string')
      const n = asString(input, 'new_string')
      if (o === undefined && n === undefined) return null
      lines = buildDiffLines(o ?? '', n ?? '')
      break
    }
    case 'NotebookEdit': {
      const o = asString(input, 'old_source')
      const n = asString(input, 'new_source')
      if (o === undefined && n === undefined) return null
      lines = buildDiffLines(o ?? '', n ?? '')
      break
    }
    case 'MultiEdit': {
      const edits = Array.isArray(input.edits) ? (input.edits as Array<Record<string, unknown>>) : []
      if (edits.length === 0) return null
      for (const e of edits) {
        const o = typeof e.old_string === 'string' ? e.old_string : ''
        const n = typeof e.new_string === 'string' ? e.new_string : ''
        lines.push(...buildDiffLines(o, n))
      }
      break
    }
    case 'Write': {
      const content = asString(input, 'content')
      if (content === undefined) return null
      lines = splitLines(content).map((text) => ({ type: 'add' as const, text }))
      break
    }
    default:
      return null
  }

  const added = lines.reduce((n, l) => n + (l.type === 'add' ? 1 : 0), 0)
  const removed = lines.reduce((n, l) => n + (l.type === 'del' ? 1 : 0), 0)
  let truncated = 0
  if (lines.length > MAX_DIFF_LINES) {
    truncated = lines.length - MAX_DIFF_LINES
    lines = lines.slice(0, MAX_DIFF_LINES)
  }
  return { filePath, lines, added, removed, truncated }
}

/** Display a path relative to cwd when it lives under it; otherwise unchanged. */
export function relativePath(filePath: string | undefined, cwd?: string): string | undefined {
  if (!filePath) return filePath
  if (!cwd || !isAbsolute(filePath)) return filePath
  const rel = relative(cwd, filePath)
  // Don't show ../../ escapes — those read worse than the absolute path.
  return rel && !rel.startsWith('..') ? rel : filePath
}
