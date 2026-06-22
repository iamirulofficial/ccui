import { describe, expect, it } from 'vitest'
import {
  backspace,
  del,
  deleteWordBefore,
  emptyBuffer,
  fromText,
  insert,
  isOnFirstLine,
  isOnLastLine,
  killToLineEnd,
  killToLineStart,
  lineCount,
  moveDown,
  moveLeft,
  moveLineEnd,
  moveLineStart,
  moveRight,
  moveUp,
  rowCol,
} from '../src/util/textBuffer.js'

describe('insert / backspace / del', () => {
  it('inserts at the cursor and advances it', () => {
    const s = insert(emptyBuffer(), 'hello')
    expect(s).toEqual({ text: 'hello', cursor: 5 })
    const s2 = insert({ text: 'heo', cursor: 2 }, 'll')
    expect(s2).toEqual({ text: 'hello', cursor: 4 })
  })
  it('backspace removes the char before the cursor', () => {
    expect(backspace({ text: 'hello', cursor: 5 })).toEqual({ text: 'hell', cursor: 4 })
    expect(backspace({ text: 'hello', cursor: 0 })).toEqual({ text: 'hello', cursor: 0 })
  })
  it('del removes the char at the cursor', () => {
    expect(del({ text: 'hello', cursor: 0 })).toEqual({ text: 'ello', cursor: 0 })
    expect(del({ text: 'hello', cursor: 5 })).toEqual({ text: 'hello', cursor: 5 })
  })
})

describe('word + line kills', () => {
  it('deleteWordBefore removes the previous word and trailing spaces', () => {
    expect(deleteWordBefore({ text: 'foo bar', cursor: 7 })).toEqual({ text: 'foo ', cursor: 4 })
    expect(deleteWordBefore({ text: 'foo bar ', cursor: 8 })).toEqual({ text: 'foo ', cursor: 4 })
  })
  it('killToLineEnd / killToLineStart operate within the current line', () => {
    expect(killToLineEnd({ text: 'ab\ncd', cursor: 1 })).toEqual({ text: 'a\ncd', cursor: 1 })
    expect(killToLineStart({ text: 'ab\ncd', cursor: 5 })).toEqual({ text: 'ab\n', cursor: 3 })
  })
})

describe('rowCol / lineCount', () => {
  it('computes row and column', () => {
    expect(rowCol('ab\ncd', 0)).toEqual({ row: 0, col: 0 })
    expect(rowCol('ab\ncd', 2)).toEqual({ row: 0, col: 2 })
    expect(rowCol('ab\ncd', 3)).toEqual({ row: 1, col: 0 })
    expect(rowCol('ab\ncd', 5)).toEqual({ row: 1, col: 2 })
  })
  it('counts lines', () => {
    expect(lineCount('a')).toBe(1)
    expect(lineCount('a\nb\nc')).toBe(3)
  })
})

describe('horizontal movement', () => {
  it('clamps left/right at the ends', () => {
    expect(moveLeft({ text: 'ab', cursor: 0 }).cursor).toBe(0)
    expect(moveRight({ text: 'ab', cursor: 2 }).cursor).toBe(2)
  })
  it('line start/end stay within the line', () => {
    expect(moveLineStart({ text: 'ab\ncd', cursor: 5 }).cursor).toBe(3)
    expect(moveLineEnd({ text: 'ab\ncd', cursor: 0 }).cursor).toBe(2)
  })
})

describe('vertical movement', () => {
  it('keeps the column when moving up/down', () => {
    // cursor at row1 col1 ("d") → up → row0 col1 ("b")
    expect(moveUp({ text: 'abc\ndef', cursor: 5 }).cursor).toBe(1)
    expect(moveDown({ text: 'abc\ndef', cursor: 1 }).cursor).toBe(5)
  })
  it('clamps the column to a shorter target line', () => {
    // row0 col4 (end of "abcd"), down to "ef" (len 2) → col 2
    expect(moveDown({ text: 'abcd\nef', cursor: 4 }).cursor).toBe(7)
  })
  it('is a no-op past the first/last line', () => {
    expect(moveUp({ text: 'ab', cursor: 1 }).cursor).toBe(1)
    expect(moveDown({ text: 'ab', cursor: 1 }).cursor).toBe(1)
  })
})

describe('first/last line detection (history-vs-cursor arrow rule)', () => {
  it('detects edges', () => {
    expect(isOnFirstLine(fromText('one\ntwo'))).toBe(false) // cursor at end (row1)
    expect(isOnFirstLine({ text: 'one\ntwo', cursor: 1 })).toBe(true)
    expect(isOnLastLine(fromText('one\ntwo'))).toBe(true)
    expect(isOnLastLine({ text: 'one\ntwo', cursor: 1 })).toBe(false)
  })
})
