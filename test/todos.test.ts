import { describe, expect, it } from 'vitest'
import { parseTodos, todoProgress } from '../src/util/todos.js'

describe('parseTodos', () => {
  it('parses a standard TodoWrite payload', () => {
    const todos = parseTodos({
      todos: [
        { content: 'a', status: 'completed' },
        { content: 'b', status: 'in_progress' },
        { content: 'c', status: 'pending' },
      ],
    })
    expect(todos).toEqual([
      { content: 'a', status: 'completed' },
      { content: 'b', status: 'in_progress' },
      { content: 'c', status: 'pending' },
    ])
  })
  it('normalizes status aliases and falls back to pending', () => {
    const todos = parseTodos({
      todos: [
        { content: 'x', status: 'done' },
        { content: 'y', status: 'active' },
        { content: 'z', status: 'whatever' },
      ],
    })
    expect(todos.map((t) => t.status)).toEqual(['completed', 'in_progress', 'pending'])
  })
  it('uses activeForm/task when content is absent and drops empties', () => {
    const todos = parseTodos({
      todos: [{ activeForm: 'Doing thing' }, { task: 'Other' }, { status: 'pending' }, 'junk'],
    })
    expect(todos.map((t) => t.content)).toEqual(['Doing thing', 'Other'])
  })
  it('returns [] for missing todos', () => {
    expect(parseTodos({})).toEqual([])
  })
})

describe('todoProgress', () => {
  it('counts completed vs total', () => {
    expect(
      todoProgress([
        { content: 'a', status: 'completed' },
        { content: 'b', status: 'pending' },
      ]),
    ).toEqual({ done: 1, total: 2 })
  })
})
