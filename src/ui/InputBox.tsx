import { Box, Text } from 'ink'
import TextInput from 'ink-text-input'
import type React from 'react'
import { COLORS, c, glyphs } from './theme.js'

export interface InputBoxProps {
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
  busy: boolean
  placeholder?: string
}

export function InputBox({ value, onChange, onSubmit, busy, placeholder }: InputBoxProps): React.ReactElement {
  return (
    <Box flexDirection="column">
      <Box borderStyle="round" borderColor={COLORS.accent} paddingX={1}>
        <Text color={COLORS.accent}>{glyphs.chevron} </Text>
        <TextInput
          value={value}
          onChange={onChange}
          onSubmit={onSubmit}
          placeholder={placeholder ?? 'type a task, or /help'}
          showCursor={!busy}
        />
      </Box>
      <Box paddingX={1}>
        <Text>
          {busy
            ? c.dim(`${glyphs.dot} working ${glyphs.ellipsis} press esc to interrupt`)
            : c.dim(`enter ${glyphs.arrow} send  ${glyphs.bullet}  / ${glyphs.arrow} commands  ${glyphs.bullet}  ↑ history`)}
        </Text>
      </Box>
    </Box>
  )
}
