import { Box, Text } from 'ink'
import type React from 'react'
import { c, glyphs } from './theme.js'

export function Notice({ level, text }: { level: 'info' | 'warn' | 'error'; text: string }): React.ReactElement {
  const color = level === 'error' ? c.error : level === 'warn' ? c.warn : c.faint
  const icon = level === 'error' ? glyphs.cross : level === 'warn' ? glyphs.warnSign : glyphs.info
  const body = level === 'info' ? c.dim(text) : color(text)
  return (
    <Box marginTop={1}>
      <Text>
        {color(`${icon} `)}
        {body}
      </Text>
    </Box>
  )
}

export interface ResultFooterProps {
  isError: boolean
  costUsd?: number
  durationMs?: number
  numTurns?: number
  tokens?: number
  subtype: string
}

/** Turn footer: cost / duration / tokens, like the reference's stat line. */
export function ResultFooter({ isError, costUsd, durationMs, numTurns, tokens, subtype }: ResultFooterProps): React.ReactElement {
  const bits: string[] = []
  if (typeof durationMs === 'number') bits.push(`${(durationMs / 1000).toFixed(1)}s`)
  if (typeof numTurns === 'number') bits.push(`${numTurns} turns`)
  if (typeof tokens === 'number' && tokens > 0) bits.push(`${tokens} tok`)
  if (typeof costUsd === 'number') bits.push(`$${costUsd.toFixed(4)}`)
  const label = isError ? c.error(`${glyphs.cross} ${subtype}`) : c.success(`${glyphs.check} done`)
  return (
    <Box marginTop={1}>
      <Text>
        {c.dim(glyphs.bar + ' ')}
        {label}
        {bits.length ? c.dim(`  ${glyphs.bullet} ${bits.join(`  ${glyphs.bullet} `)}`) : ''}
      </Text>
    </Box>
  )
}
