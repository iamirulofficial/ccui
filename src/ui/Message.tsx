import { Box, Text } from 'ink'
import type React from 'react'
import { renderMarkdown } from '../util/markdown.js'
import { formatBytes } from '../util/clipboard.js'
import type { AttachmentMeta } from './types.js'
import { c, glyphs } from './theme.js'

export function UserMessage({
  text,
  attachments,
}: { text: string; attachments?: AttachmentMeta[] }): React.ReactElement {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Box flexDirection="row">
        <Text>{c.accentBold(`${glyphs.chevron} `)}</Text>
        <Box flexGrow={1}>
          <Text>{c.text(text || c.dim('(image)'))}</Text>
        </Box>
      </Box>
      {attachments?.length ? (
        <Box flexDirection="row" marginLeft={2} flexWrap="wrap">
          {attachments.map((a, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <Text key={i}>{c.tool(`${glyphs.image} ${a.label} `) + c.dim(`(${formatBytes(a.bytes)})  `)}</Text>
          ))}
        </Box>
      ) : null}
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
