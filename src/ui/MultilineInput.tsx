import { Box, Text, useInput } from 'ink'
import type React from 'react'
import { useEffect, useState } from 'react'
import {
  type BufferState,
  backspace,
  deleteWordBefore,
  fromText,
  insert,
  isOnFirstLine,
  isOnLastLine,
  killToLineEnd,
  killToLineStart,
  moveDown,
  moveLeft,
  moveLineEnd,
  moveLineStart,
  moveRight,
  moveUp,
  rowCol,
} from '../util/textBuffer.js'
import { c } from './theme.js'

export interface MultilineInputProps {
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
  /** Whether this input owns the keyboard (false while a picker/permission is up). */
  focus: boolean
  placeholder?: string
  /** Called on ↑ when the cursor is already on the first line (history recall). */
  onHistoryUp?: () => void
  /** Called on ↓ when the cursor is already on the last line. */
  onHistoryDown?: () => void
}

/**
 * Controlled multiline text input built on the pure `textBuffer` model. Replaces
 * ink-text-input so we can own Enter/newline, multi-row cursor movement, readline
 * edits (Ctrl+W/U/K/A/E), and history-vs-cursor arrow behavior.
 *
 * Newline: Ctrl+J (or Alt/Shift+Enter where the terminal distinguishes it).
 * Enter submits.
 */
export function MultilineInput({
  value,
  onChange,
  onSubmit,
  focus,
  placeholder,
  onHistoryUp,
  onHistoryDown,
}: MultilineInputProps): React.ReactElement {
  const [state, setState] = useState<BufferState>(() => fromText(value))

  // Resync when the parent changes value externally (history recall, clear, etc.).
  useEffect(() => {
    if (value !== state.text) setState(fromText(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const apply = (next: BufferState): void => {
    setState(next)
    if (next.text !== state.text) onChange(next.text)
  }

  useInput(
    (input, key) => {
      // Submit on a bare Enter; newline on Ctrl+J or Alt/Shift+Enter.
      if (key.return && (key.meta || key.shift || key.ctrl)) {
        apply(insert(state, '\n'))
        return
      }
      if (key.return) {
        onSubmit(state.text)
        return
      }
      if (key.ctrl && (input === 'j' || input === '\n')) {
        apply(insert(state, '\n'))
        return
      }
      if (key.leftArrow) return void apply(moveLeft(state))
      if (key.rightArrow) return void apply(moveRight(state))
      if (key.upArrow) {
        if (!isOnFirstLine(state)) apply(moveUp(state))
        else onHistoryUp?.()
        return
      }
      if (key.downArrow) {
        if (!isOnLastLine(state)) apply(moveDown(state))
        else onHistoryDown?.()
        return
      }
      if (key.backspace || key.delete) return void apply(backspace(state))
      if (key.ctrl && input === 'a') return void apply(moveLineStart(state))
      if (key.ctrl && input === 'e') return void apply(moveLineEnd(state))
      if (key.ctrl && input === 'w') return void apply(deleteWordBefore(state))
      if (key.ctrl && input === 'u') return void apply(killToLineStart(state))
      if (key.ctrl && input === 'k') return void apply(killToLineEnd(state))
      // Reserved / handled elsewhere: Esc (interrupt), Tab (completion), Ctrl+V (paste).
      if (key.escape || key.tab) return
      if (key.ctrl || key.meta) return
      if (input) apply(insert(state, input))
    },
    { isActive: focus },
  )

  return <BufferView state={state} focus={focus} placeholder={placeholder} />
}

/** Renders the buffer's lines with a block cursor at the current offset. */
function BufferView({
  state,
  focus,
  placeholder,
}: {
  state: BufferState
  focus: boolean
  placeholder?: string
}): React.ReactElement {
  if (state.text.length === 0) {
    return (
      <Text>
        {focus ? c.inverse(' ') : ''}
        {placeholder ? c.dim(placeholder) : ''}
      </Text>
    )
  }
  const { row, col } = rowCol(state.text, state.cursor)
  const lines = state.text.split('\n')
  return (
    <Box flexDirection="column">
      {lines.map((line, i) => {
        if (!focus || i !== row) {
          // eslint-disable-next-line react/no-array-index-key
          return <Text key={i}>{c.text(line || ' ')}</Text>
        }
        const before = line.slice(0, col)
        const at = line[col] ?? ' '
        const after = line.slice(col + 1)
        return (
          // eslint-disable-next-line react/no-array-index-key
          <Text key={i}>
            {c.text(before)}
            {c.inverse(at)}
            {c.text(after)}
          </Text>
        )
      })}
    </Box>
  )
}
