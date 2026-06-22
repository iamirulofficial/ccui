import { Box, Text } from 'ink'
import type React from 'react'
import { c, glyphs } from './theme.js'

export interface DiffProps {
  /** Raw `git diff` output (unified) or `git diff --stat`. */
  text: string
  stat?: boolean
}

/** Colorize a unified-diff line by its leading marker. */
function colorLine(line: string): string {
  if (line.startsWith('+++') || line.startsWith('---')) return c.dim(line)
  if (line.startsWith('@@')) return c.tool(line)
  if (line.startsWith('diff ') || line.startsWith('index ')) return c.dim(line)
  if (line.startsWith('+')) return c.success(line)
  if (line.startsWith('-')) return c.error(line)
  return c.text(line)
}

/** Colorize a `--stat` line (filename | N ++--). */
function colorStat(line: string): string {
  return line
    .replace(/\+/g, (m) => c.success(m))
    .replace(/-/g, (m) => c.error(m))
}

export function Diff({ text, stat }: DiffProps): React.ReactElement {
  const trimmed = text.trimEnd()
  if (!trimmed) {
    return (
      <Box marginTop={1}>
        <Text>{c.dim(`${glyphs.bar} no changes in working tree`)}</Text>
      </Box>
    )
  }
  const lines = trimmed.split('\n')
  // Cap very large diffs so a huge change doesn't flood the scrollback.
  const MAX = 400
  const shown = lines.slice(0, MAX)
  const overflow = lines.length - shown.length
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>{c.accentBold(`${glyphs.bullet} git diff${stat ? ' --stat' : ''}`)}</Text>
      {shown.map((l, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Text key={i}>{stat ? colorStat(l) : colorLine(l)}</Text>
      ))}
      {overflow > 0 ? <Text>{c.dim(`${glyphs.ellipsis} +${overflow} more lines (run \`git diff\` for full)`)}</Text> : null}
    </Box>
  )
}
