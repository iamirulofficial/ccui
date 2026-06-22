import { Box, Text } from 'ink'
import type React from 'react'
import { formatBytes } from '../util/clipboard.js'
import { MultilineInput } from './MultilineInput.js'
import type { AttachmentMeta } from './types.js'
import { COLORS, c, glyphs } from './theme.js'

export interface InputBoxProps {
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
  busy: boolean
  placeholder?: string
  attachments?: AttachmentMeta[]
  /** Terminal width; the box is capped so it doesn't stretch on wide terminals. */
  width?: number
  /** Whether the input owns the keyboard (false while a picker/permission is up). */
  focus?: boolean
  onHistoryUp?: () => void
  onHistoryDown?: () => void
}

/** Readable max for the prompt box — wider than this just adds dead space. */
const MAX_INPUT_WIDTH = 100

/** A keycap hint: the key in accentSoft, its label faint. */
function keyHint(key: string, label: string): string {
  return c.accentSoft(key) + c.faint(` ${label}`)
}
const HINT_SEP = c.faint(`   ${glyphs.mdot}   `)

function idleHint(): string {
  return [
    keyHint('enter', 'send'),
    keyHint('⌃J', 'newline'),
    keyHint('/', 'commands'),
    keyHint('↑', 'history'),
  ].join(HINT_SEP)
}

function busyHint(): string {
  return c.accent(`${glyphs.spark} `) + c.dim('working') + c.faint(`  ${glyphs.ellipsis}  esc to interrupt`)
}

export function InputBox({
  value,
  onChange,
  onSubmit,
  busy,
  placeholder,
  attachments,
  width,
  focus = true,
  onHistoryUp,
  onHistoryDown,
}: InputBoxProps): React.ReactElement {
  const boxWidth = width ? Math.min(width - 1, MAX_INPUT_WIDTH) : undefined
  return (
    <Box flexDirection="column" width={boxWidth}>
      {attachments?.length ? (
        <Box paddingX={1} flexDirection="row" flexWrap="wrap">
          {attachments.map((a, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <Text key={i}>
              {c.tool(`${glyphs.image} ${a.label} `) + c.dim(`(${formatBytes(a.bytes)})  `)}
            </Text>
          ))}
        </Box>
      ) : null}
      <Box borderStyle="round" borderColor={COLORS.accent} paddingX={1}>
        <Text color={COLORS.accent}>{glyphs.chevron} </Text>
        <Box flexGrow={1}>
          <MultilineInput
            value={value}
            onChange={onChange}
            onSubmit={onSubmit}
            focus={focus}
            placeholder={placeholder ?? 'type a task, or /help'}
            onHistoryUp={onHistoryUp}
            onHistoryDown={onHistoryDown}
          />
        </Box>
      </Box>
      <Box paddingX={1}>
        <Text>{busy ? busyHint() : idleHint()}</Text>
      </Box>
    </Box>
  )
}
