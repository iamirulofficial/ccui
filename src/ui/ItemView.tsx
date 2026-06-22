import { Box, Text } from 'ink'
import type React from 'react'
import { Diff } from './Diff.js'
import { AssistantMessage, ThinkingMessage, UserMessage } from './Message.js'
import { Notice, ResultFooter } from './Notice.js'
import { ToolCard } from './ToolCard.js'
import type { Item } from './types.js'
import { c, glyphs } from './theme.js'

export function ItemView({ item, cwd }: { item: Item; cwd?: string }): React.ReactElement | null {
  switch (item.kind) {
    case 'user':
      return <UserMessage text={item.text} attachments={item.attachments} />
    case 'assistant':
      return <AssistantMessage text={item.text} />
    case 'thinking':
      return <ThinkingMessage text={item.text} />
    case 'tool':
      // TodoWrite renders as a live pinned panel (see App), not a scrollback card.
      if (item.name === 'TodoWrite') return null
      return <ToolCard name={item.name} input={item.input} result={item.result} cwd={cwd} />
    case 'notice':
      return <Notice level={item.level} text={item.text} />
    case 'diff':
      return <Diff text={item.text} stat={item.stat} />
    case 'result':
      return (
        <ResultFooter
          isError={item.isError}
          costUsd={item.costUsd}
          durationMs={item.durationMs}
          numTurns={item.numTurns}
          tokens={item.tokens}
          subtype={item.subtype}
        />
      )
    case 'raw':
      return (
        <Box marginTop={1}>
          <Text>{c.dim(`${glyphs.bar} ${item.text}`)}</Text>
        </Box>
      )
    default:
      return null
  }
}
