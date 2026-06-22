import { Box, Text, useInput } from 'ink'
import type React from 'react'
import { summarizeToolInput } from './ToolCard.js'
import { COLORS, c, glyphs } from './theme.js'

export type PermissionDecision = 'allow' | 'always' | 'deny'

export interface PermissionPromptProps {
  toolName: string
  input: Record<string, unknown>
  onDecision: (d: PermissionDecision) => void
}

/** Interactive approval shown only in /safe mode. Owns the keyboard while up. */
export function PermissionPrompt({ toolName, input, onDecision }: PermissionPromptProps): React.ReactElement {
  useInput((inputChar, key) => {
    if (inputChar === 'y' || key.return) onDecision('allow')
    else if (inputChar === 'a') onDecision('always')
    else if (inputChar === 'd' || key.escape) onDecision('deny')
  })
  const summary = summarizeToolInput(toolName, input)
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={COLORS.warn} paddingX={1} marginTop={1}>
      <Text>
        {c.warn(`${glyphs.ring} approve `)}
        {c.tool(toolName)} {summary ? c.dim(summary) : ''}
      </Text>
      <Text>
        {c.success('[y]')} {c.dim('allow once')}   {c.accent('[a]')} {c.dim('always allow')}   {c.error('[d]')}{' '}
        {c.dim('deny')}
      </Text>
    </Box>
  )
}
