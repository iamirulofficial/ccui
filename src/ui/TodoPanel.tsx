import { Box, Text } from 'ink'
import type React from 'react'
import type { Todo } from '../util/todos.js'
import { todoProgress } from '../util/todos.js'
import { c, glyphs } from './theme.js'

/** Icon + text styling for a todo row by status. */
function row(todo: Todo): string {
  switch (todo.status) {
    case 'completed':
      return `${c.success(glyphs.check)} ${c.dim(todo.content)}`
    case 'in_progress':
      return `${c.accent(glyphs.dot)} ${c.text(todo.content)}`
    default:
      return `${c.dim(glyphs.ring)} ${c.dim(todo.content)}`
  }
}

export interface TodoPanelProps {
  todos: Todo[]
}

/**
 * Live task checklist pinned in the dynamic region (NOT in <Static> scrollback,
 * because it updates in place as the agent marks items done).
 */
export function TodoPanel({ todos }: TodoPanelProps): React.ReactElement | null {
  if (!todos.length) return null
  const { done, total } = todoProgress(todos)
  return (
    <Box flexDirection="column" marginTop={1} paddingX={1}>
      <Text>{c.accentBold(`${glyphs.bullet} tasks `) + c.dim(`${done}/${total}`)}</Text>
      {todos.map((t, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <Text key={i}>{row(t)}</Text>
      ))}
    </Box>
  )
}
