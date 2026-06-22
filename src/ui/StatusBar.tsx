import { Box, Text } from 'ink'
import type React from 'react'
import { c, glyphs } from './theme.js'

export interface StatusBarProps {
  mode: 'auto' | 'safe' | 'plan' | 'edits'
  model: string
  branch?: string
  lastCostUsd?: number
  connected: boolean
  /** Context-window meter, e.g. "42.3k/200k 21%" (omitted until first turn). */
  contextMeter?: string
}

const MODE_LABEL: Record<StatusBarProps['mode'], string> = {
  auto: 'auto',
  safe: 'safe',
  plan: 'plan',
  edits: 'accept-edits',
}

export function StatusBar({ mode, model, branch, lastCostUsd, connected, contextMeter }: StatusBarProps): React.ReactElement {
  const sep = c.faint(`  ${glyphs.mdot}  `)
  const dot = connected ? c.success(glyphs.dot) : c.warn(glyphs.ring)
  const left =
    c.pill(` ${MODE_LABEL[mode]} `) +
    '  ' +
    c.text(model) +
    (branch ? sep + c.dim(branch) : '') +
    (contextMeter ? sep + c.accentSoft(contextMeter) : '') +
    (typeof lastCostUsd === 'number' ? sep + c.dim(`$${lastCostUsd.toFixed(4)}`) : '')
  const right =
    `${dot} ` +
    c.dim(connected ? 'live' : 'offline') +
    sep +
    c.dim('/help') +
    sep +
    c.dim('ctrl+c exit')
  return (
    <Box justifyContent="space-between">
      <Text>{left}</Text>
      <Text>{right}</Text>
    </Box>
  )
}
