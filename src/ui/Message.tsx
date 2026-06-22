import { Box, Text } from 'ink'
import type React from 'react'
import { renderMarkdown } from '../util/markdown.js'
import { c, glyphs } from './theme.js'

export function UserMessage({ text }: { text: string }): React.ReactElement {
  return (
    <Box flexDirection="row" marginTop={1}>
      <Text>{c.accentBold(`${glyphs.chevron} `)}</Text>
      <Box flexGrow={1}>
        <Text>{c.text(text)}</Text>
      </Box>
    </Box>
  )
}

export function AssistantMessage({ text }: { text: string }): React.ReactElement {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>{renderMarkdown(text)}</Text>
    </Box>
  )
}

export function ThinkingMessage({ text }: { text: string }): React.ReactElement {
  // Visible reasoning summary only — dimmed + bar gutter.
  const lines = text.trim().split('\n')
  return (
    <Box flexDirection="column" marginTop={1}>
      {lines.map((l, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Text key={i}>{c.thinking(`${glyphs.bar} `) + c.dim(l)}</Text>
      ))}
    </Box>
  )
}

/** Live streaming text shown before the assistant block is finalized. */
export function StreamingMessage({ text }: { text: string }): React.ReactElement {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>{c.text(text)}</Text>
    </Box>
  )
}
