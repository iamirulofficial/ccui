import { Box, Text, useInput } from 'ink'
import type React from 'react'
import { useState } from 'react'
import { c, glyphs } from './theme.js'

export interface SelectItem<T> {
  value: T
  label: string
  hint?: string
}

export interface SelectProps<T> {
  title: string
  items: SelectItem<T>[]
  onSelect: (value: T) => void
  onCancel: () => void
  /** Max rows to show before scrolling the window. */
  height?: number
}

/**
 * A compact, keyboard-driven list picker (↑/↓ or j/k, enter to choose, esc to
 * cancel). Used by /model and /resume. Windows long lists so it never blows up
 * the terminal. No external deps — just ink + useInput.
 */
export function Select<T>({ title, items, onSelect, onCancel, height = 8 }: SelectProps<T>): React.ReactElement {
  const [index, setIndex] = useState(0)

  useInput((input, key) => {
    if (key.escape || (key.ctrl && input === 'c')) {
      onCancel()
      return
    }
    if (key.upArrow || input === 'k') {
      setIndex((i) => (i - 1 + items.length) % items.length)
      return
    }
    if (key.downArrow || input === 'j') {
      setIndex((i) => (i + 1) % items.length)
      return
    }
    if (key.return) {
      const item = items[index]
      if (item) onSelect(item.value)
      return
    }
  })

  if (items.length === 0) {
    return (
      <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1} marginTop={1}>
        <Text>{c.accentBold(title)}</Text>
        <Text>{c.dim('  (nothing to show)')}</Text>
        <Text>{c.dim(`  esc ${glyphs.arrow} cancel`)}</Text>
      </Box>
    )
  }

  // Window the visible slice around the cursor.
  const half = Math.floor(height / 2)
  let start = Math.max(0, index - half)
  const end = Math.min(items.length, start + height)
  start = Math.max(0, end - height)
  const slice = items.slice(start, end)

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="gray" paddingX={1} marginTop={1}>
      <Text>{c.accentBold(title)}</Text>
      {start > 0 ? <Text>{c.dim(`  ${glyphs.ellipsis} ${start} more above`)}</Text> : null}
      {slice.map((item, i) => {
        const realIndex = start + i
        const active = realIndex === index
        const pointer = active ? c.accent(glyphs.chevron) : ' '
        const label = active ? c.accentBold(item.label) : c.text(item.label)
        const hint = item.hint ? c.dim(`  ${item.hint}`) : ''
        return (
          <Text key={item.label + realIndex}>
            {pointer} {label}
            {hint}
          </Text>
        )
      })}
      {end < items.length ? <Text>{c.dim(`  ${glyphs.ellipsis} ${items.length - end} more below`)}</Text> : null}
      <Text>{c.dim(`  ${glyphs.arrow} ↑↓ move ${glyphs.bullet} enter select ${glyphs.bullet} esc cancel`)}</Text>
    </Box>
  )
}
