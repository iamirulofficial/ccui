import { Box, Text } from 'ink'
import type React from 'react'
import { c, glyphs } from './theme.js'

export interface StatusBarProps {
  mode: 'auto' | 'safe' | 'plan' | 'edits'
  model: string
  branch?: string
  lastCostUsd?: number
  connected: boolean
}

const MODE_LABEL: Record<StatusBarProps['mode'], string> = {
  auto: 'auto',
  safe: 'safe',
  plan: 'plan',
  edits: 'accept-edits',
}

export function StatusBar({ mode, model, branch, lastCostUsd, connected }: StatusBarProps): React.ReactElement {
  const dot = connected ? c.success(glyphs.dot) : c.error(glyphs.dot)
  const left = [
    c.accentBold(`${glyphs.chevron}${glyphs.chevron}`),
    c.accent(`${MODE_LABEL[mode]} mode`),
    c.dim(glyphs.bullet),
    c.text(model),
    branch ? c.dim(`${glyphs.bullet} ${branch}`) : '',
    typeof lastCostUsd === 'number' ? c.dim(`${glyphs.bullet} $${lastCostUsd.toFixed(4)}`) : '',
  ]
    .filter(Boolean)
    .join(' ')
  const right = c.dim(`${dot} ${connected ? 'live' : 'offline'} ${glyphs.bullet} /help ${glyphs.bullet} ctrl+c exit`)
  return (
    <Box justifyContent="space-between">
      <Text>{left}</Text>
      <Text>{right}</Text>
    </Box>
  )
}
