import { describe, expect, it } from 'vitest'
import {
  buildDiffLines,
  buildEditDiff,
  isEditTool,
  relativePath,
} from '../src/util/diffBlocks.js'

describe('isEditTool', () => {
  it('recognizes edit-family tools', () => {
    for (const n of ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']) expect(isEditTool(n)).toBe(true)
    for (const n of ['Bash', 'Read', 'Grep']) expect(isEditTool(n)).toBe(false)
  })
})

describe('buildDiffLines', () => {
  it('tags added/removed/context lines', () => {
    const lines = buildDiffLines('a\nb\nc\n', 'a\nB\nc\n')
    const adds = lines.filter((l) => l.type === 'add').map((l) => l.text)
    const dels = lines.filter((l) => l.type === 'del').map((l) => l.text)
    expect(adds).toContain('B')
    expect(dels).toContain('b')
    expect(lines.some((l) => l.type === 'ctx' && l.text === 'a')).toBe(true)
  })
})

describe('buildEditDiff', () => {
  it('builds an Edit diff from old/new strings', () => {
    const d = buildEditDiff('Edit', { file_path: '/x.ts', old_string: 'foo', new_string: 'bar' })
    expect(d).not.toBeNull()
    expect(d?.added).toBe(1)
    expect(d?.removed).toBe(1)
    expect(d?.filePath).toBe('/x.ts')
  })
  it('treats Write as all additions', () => {
    const d = buildEditDiff('Write', { file_path: '/x.ts', content: 'one\ntwo\n' })
    expect(d?.removed).toBe(0)
    expect(d?.added).toBe(2)
    expect(d?.lines.every((l) => l.type === 'add')).toBe(true)
  })
  it('concatenates MultiEdit edits', () => {
    const d = buildEditDiff('MultiEdit', {
      file_path: '/x.ts',
      edits: [
        { old_string: 'a', new_string: 'A' },
        { old_string: 'b', new_string: 'B' },
      ],
    })
    expect(d?.added).toBe(2)
    expect(d?.removed).toBe(2)
  })
  it('returns null for non-edit tools or missing payload', () => {
    expect(buildEditDiff('Bash', { command: 'ls' })).toBeNull()
    expect(buildEditDiff('Edit', {})).toBeNull()
    expect(buildEditDiff('MultiEdit', { edits: [] })).toBeNull()
  })
  it('caps very large diffs and reports the overflow', () => {
    const content = Array.from({ length: 500 }, (_, i) => `line ${i}`).join('\n')
    const d = buildEditDiff('Write', { content })
    expect(d?.lines.length).toBe(200)
    expect(d?.truncated).toBe(300)
  })
})

describe('relativePath', () => {
  it('relativizes paths under cwd', () => {
    expect(relativePath('/home/u/proj/src/a.ts', '/home/u/proj')).toBe('src/a.ts')
  })
  it('leaves outside / relative / undefined paths alone', () => {
    expect(relativePath('/etc/hosts', '/home/u/proj')).toBe('/etc/hosts')
    expect(relativePath('src/a.ts', '/home/u/proj')).toBe('src/a.ts')
    expect(relativePath(undefined, '/x')).toBeUndefined()
  })
})
