import { Box, Text } from 'ink'
import type React from 'react'
import type { EditDiff as EditDiffData, DiffLine } from '../util/diffBlocks.js'
import { c, glyphs } from './theme.js'

/** Color one structured diff line by its kind. */
function renderLine(line: DiffLine): string {
  switch (line.type) {
    case 'add':
      return c.success(`+ ${line.text}`)
    case 'del':
      return c.error(`- ${line.text}`)
    default:
      return c.dim(`  ${line.text}`)
  }
}

export interface EditDiffProps {
  diff: EditDiffData
}

/** Renders a structured +/- diff for an edit tool, with an added/removed tally. */
export function EditDiff({ diff }: EditDiffProps): React.ReactElement {
  const tally = [
    diff.added > 0 ? c.success(`+${diff.added}`) : '',
    diff.removed > 0 ? c.error(`-${diff.removed}`) : '',
  ]
    .filter(Boolean)
    .join(' ')
  return (
    <Box flexDirection="column" paddingLeft={2}>
      {diff.lines.map((l, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Text key={i}>{renderLine(l)}</Text>
      ))}
      {diff.truncated > 0 ? (
        <Text>{c.dim(`${glyphs.ellipsis} +${diff.truncated} more diff lines`)}</Text>
      ) : null}
      {tally ? <Text>{tally}</Text> : null}
    </Box>
  )
}
