/**
 * Pure cursor/edit logic for a multiline text input. No Ink, no React — the
 * gnarly editing math lives here so it can be exhaustively unit-tested, while
 * the component (MultilineInput.tsx) just renders state and forwards keys.
 *
 * Model: a flat `text` string plus a `cursor` char-offset into it (0..len).
 * "Visual" rows are split on '\n' only (soft-wrapping is a render concern).
 */

export interface BufferState {
  text: string
  cursor: number
}

export const emptyBuffer = (): BufferState => ({ text: '', cursor: 0 })

export function fromText(text: string): BufferState {
  return { text, cursor: text.length }
}

const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n))

/** Offsets where each line begins (index 0 = first line). */
export function lineStarts(text: string): number[] {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return starts
}

/** Row/column (0-based) of a cursor offset. */
export function rowCol(text: string, cursor: number): { row: number; col: number } {
  const c = clamp(cursor, 0, text.length)
  const starts = lineStarts(text)
  let row = 0
  for (let i = 0; i < starts.length; i++) {
    const start = starts[i]
    if (start !== undefined && start <= c) row = i
    else break
  }
  return { row, col: c - (starts[row] ?? 0) }
}

export function lineCount(text: string): number {
  return lineStarts(text).length
}

export function isOnFirstLine(s: BufferState): boolean {
  return rowCol(s.text, s.cursor).row === 0
}

export function isOnLastLine(s: BufferState): boolean {
  return rowCol(s.text, s.cursor).row === lineCount(s.text) - 1
}

// ── Edits ────────────────────────────────────────────────────────────────────

export function insert(s: BufferState, str: string): BufferState {
  const c = clamp(s.cursor, 0, s.text.length)
  return { text: s.text.slice(0, c) + str + s.text.slice(c), cursor: c + str.length }
}

export function backspace(s: BufferState): BufferState {
  if (s.cursor <= 0) return s
  return { text: s.text.slice(0, s.cursor - 1) + s.text.slice(s.cursor), cursor: s.cursor - 1 }
}

export function del(s: BufferState): BufferState {
  if (s.cursor >= s.text.length) return s
  return { text: s.text.slice(0, s.cursor) + s.text.slice(s.cursor + 1), cursor: s.cursor }
}

const isSpace = (ch: string | undefined): boolean => ch === ' ' || ch === '\t'

/**
 * Ctrl+W — delete the previous word: skip whitespace adjacent to the cursor,
 * then the run of non-whitespace, leaving any whitespace before the word.
 */
export function deleteWordBefore(s: BufferState): BufferState {
  if (s.cursor <= 0) return s
  let i = s.cursor
  while (i > 0 && isSpace(s.text[i - 1])) i--
  while (i > 0 && !isSpace(s.text[i - 1]) && s.text[i - 1] !== '\n') i--
  return { text: s.text.slice(0, i) + s.text.slice(s.cursor), cursor: i }
}

/** Ctrl+K — delete from cursor to end of the current line. */
export function killToLineEnd(s: BufferState): BufferState {
  const nl = s.text.indexOf('\n', s.cursor)
  const end = nl === -1 ? s.text.length : nl
  return { text: s.text.slice(0, s.cursor) + s.text.slice(end), cursor: s.cursor }
}

/** Ctrl+U — delete from start of the current line to the cursor. */
export function killToLineStart(s: BufferState): BufferState {
  const start = s.text.lastIndexOf('\n', s.cursor - 1) + 1 // 0 if none
  return { text: s.text.slice(0, start) + s.text.slice(s.cursor), cursor: start }
}

// ── Movement ───────────────────────────────────────────────────────────────

export function moveLeft(s: BufferState): BufferState {
  return { ...s, cursor: clamp(s.cursor - 1, 0, s.text.length) }
}

export function moveRight(s: BufferState): BufferState {
  return { ...s, cursor: clamp(s.cursor + 1, 0, s.text.length) }
}

export function moveLineStart(s: BufferState): BufferState {
  const start = s.text.lastIndexOf('\n', s.cursor - 1) + 1
  return { ...s, cursor: start }
}

export function moveLineEnd(s: BufferState): BufferState {
  const nl = s.text.indexOf('\n', s.cursor)
  return { ...s, cursor: nl === -1 ? s.text.length : nl }
}

export function moveBufferStart(s: BufferState): BufferState {
  return { ...s, cursor: 0 }
}

export function moveBufferEnd(s: BufferState): BufferState {
  return { ...s, cursor: s.text.length }
}

/** Move the cursor to the same column on an adjacent line (row + delta). */
function moveRow(s: BufferState, delta: number): BufferState {
  const starts = lineStarts(s.text)
  const { row, col } = rowCol(s.text, s.cursor)
  const target = row + delta
  if (target < 0 || target >= starts.length) return s
  const lineStart = starts[target] ?? 0
  const nextStart = starts[target + 1]
  const lineEnd = nextStart !== undefined ? nextStart - 1 : s.text.length
  const lineLen = lineEnd - lineStart
  return { ...s, cursor: lineStart + Math.min(col, lineLen) }
}

export function moveUp(s: BufferState): BufferState {
  return moveRow(s, -1)
}

export function moveDown(s: BufferState): BufferState {
  return moveRow(s, 1)
}
