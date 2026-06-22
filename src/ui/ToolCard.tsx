import { Box, Text } from 'ink'
import type React from 'react'
import { buildEditDiff, isEditTool, relativePath } from '../util/diffBlocks.js'
import { EditDiff } from './EditDiff.js'
import { c, glyphs } from './theme.js'

/** One-line, human summary of a tool call's most salient argument. */
export function summarizeToolInput(name: string, input: Record<string, unknown>, cwd?: string): string {
  const s = (k: string): string | undefined => (typeof input[k] === 'string' ? (input[k] as string) : undefined)
  const n = (k: string): number | undefined => (typeof input[k] === 'number' ? (input[k] as number) : undefined)
  const path = () => relativePath(s('file_path') ?? s('path'), cwd) ?? ''
  switch (name) {
    case 'Bash':
      return s('command') ?? ''
    case 'Read': {
      const p = path()
      const off = n('offset')
      const lim = n('limit')
      return off || lim ? `${p}:${off ?? 1}${lim ? `+${lim}` : ''}` : p
    }
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return path()
    case 'Grep': {
      const pat = s('pattern') ?? s('query') ?? ''
      const where = relativePath(s('path'), cwd) ?? s('glob')
      return where ? `${pat}  in ${where}` : pat
    }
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
  cwd?: string
}

export function ToolCard({ name, input, result, cwd }: ToolCardProps): React.ReactElement {
  const summary = summarizeToolInput(name, input, cwd)
  const pending = !result
  const icon = pending ? c.warn(glyphs.ring) : result.isError ? c.error(glyphs.cross) : c.success(glyphs.check)
  // Edit/Write tools render a structured diff from their input instead of the
  // verbose "file has been updated" result text.
  const editDiff = isEditTool(name) ? buildEditDiff(name, input) : null
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        {icon} {c.tool(glyphs.tool + ' ' + name)} {summary ? c.dim(summary) : ''}
      </Text>
      {editDiff ? <EditDiff diff={editDiff} /> : null}
      {result && result.isError && result.text.trim() ? (
        <Box flexDirection="column" paddingLeft={2}>
          <Text>{c.error(clampPreview(result.text.trim()))}</Text>
        </Box>
      ) : !editDiff && result && result.text.trim() ? (
        <Box flexDirection="column" paddingLeft={2}>
          <Text>{c.dim(clampPreview(result.text.trim()))}</Text>
        </Box>
      ) : null}
    </Box>
  )
}
