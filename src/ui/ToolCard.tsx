import { Box, Text } from 'ink'
import type React from 'react'
import { c, glyphs } from './theme.js'

/** One-line, human summary of a tool call's most salient argument. */
export function summarizeToolInput(name: string, input: Record<string, unknown>): string {
  const s = (k: string): string | undefined => (typeof input[k] === 'string' ? (input[k] as string) : undefined)
  switch (name) {
    case 'Bash':
      return s('command') ?? ''
    case 'Read':
    case 'Edit':
    case 'Write':
    case 'NotebookEdit':
      return s('file_path') ?? s('path') ?? ''
    case 'Grep':
      return s('pattern') ?? s('query') ?? ''
    case 'Glob':
      return s('pattern') ?? ''
    case 'WebFetch':
      return s('url') ?? ''
    case 'WebSearch':
      return s('query') ?? ''
    case 'Task':
      return s('description') ?? s('prompt') ?? ''
    default: {
      const first = Object.values(input).find((v) => typeof v === 'string') as string | undefined
      return first ?? (Object.keys(input).length ? JSON.stringify(input).slice(0, 80) : '')
    }
  }
}

function clampPreview(text: string, maxLines = 6, maxCols = 200): string {
  const lines = text.split('\n')
  const shown = lines.slice(0, maxLines).map((l) => (l.length > maxCols ? l.slice(0, maxCols) + glyphs.ellipsis : l))
  if (lines.length > maxLines) shown.push(c.dim(`${glyphs.ellipsis} +${lines.length - maxLines} more lines`))
  return shown.join('\n')
}

export interface ToolCardProps {
  name: string
  input: Record<string, unknown>
  result?: { text: string; isError: boolean }
}

export function ToolCard({ name, input, result }: ToolCardProps): React.ReactElement {
  const summary = summarizeToolInput(name, input)
  const pending = !result
  const icon = pending ? c.warn(glyphs.ring) : result.isError ? c.error(glyphs.cross) : c.success(glyphs.check)
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        {icon} {c.tool(glyphs.tool + ' ' + name)} {summary ? c.dim(summary) : ''}
      </Text>
      {result && result.text.trim() ? (
        <Box flexDirection="column" paddingLeft={2}>
          <Text>{c.dim(clampPreview(result.text.trim()))}</Text>
        </Box>
      ) : null}
    </Box>
  )
}
