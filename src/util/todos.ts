/**
 * Normalizes the `TodoWrite` tool input into a clean todo list the UI pins as a
 * live checklist. The CLI emits TodoWrite tool_use payloads as { todos: [...] }
 * with varying field names across versions; this tolerates the common shapes.
 */
export type TodoStatus = 'pending' | 'in_progress' | 'completed'

export interface Todo {
  content: string
  status: TodoStatus
}

function normStatus(v: unknown): TodoStatus {
  const s = String(v ?? '').toLowerCase()
  if (s === 'in_progress' || s === 'in-progress' || s === 'active') return 'in_progress'
  if (s === 'completed' || s === 'done' || s === 'complete') return 'completed'
  return 'pending'
}

/** Pull a clean Todo[] out of a TodoWrite tool input (empty array if none). */
export function parseTodos(input: Record<string, unknown>): Todo[] {
  const raw = Array.isArray(input.todos) ? (input.todos as unknown[]) : []
  const out: Todo[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const content =
      (typeof o.content === 'string' && o.content) ||
      (typeof o.activeForm === 'string' && o.activeForm) ||
      (typeof o.task === 'string' && o.task) ||
      ''
    if (!content) continue
    out.push({ content: String(content), status: normStatus(o.status) })
  }
  return out
}

/** {done, total} counts for a header like "2/5 done". */
export function todoProgress(todos: Todo[]): { done: number; total: number } {
  return { done: todos.filter((t) => t.status === 'completed').length, total: todos.length }
}
