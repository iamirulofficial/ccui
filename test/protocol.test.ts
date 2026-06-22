import { describe, expect, it } from 'vitest'
import {
  buildAllowResponse,
  buildControlRequest,
  buildControlSuccess,
  buildDenyResponse,
  buildImageBlock,
  buildUserTurn,
  isAssistant,
  isControlRequest,
  isControlResponse,
  isResult,
  isStreamEvent,
  isSystemInit,
  isUser,
  ndjsonSafeStringify,
  parseLine,
  toolResultText,
} from '../src/claude/protocol.js'

describe('parseLine', () => {
  it('parses a valid JSON line', () => {
    const msg = parseLine('{"type":"system","subtype":"init","session_id":"abc"}')
    expect(msg).toMatchObject({ type: 'system', subtype: 'init', session_id: 'abc' })
  })
  it('returns null for blank lines', () => {
    expect(parseLine('')).toBeNull()
    expect(parseLine('   ')).toBeNull()
  })
  it('returns null for non-JSON (raw-text fallback)', () => {
    expect(parseLine('not json at all')).toBeNull()
    expect(parseLine('Error: something exploded')).toBeNull()
  })
})

describe('ndjsonSafeStringify', () => {
  it('emits exactly one line terminated by newline', () => {
    const out = ndjsonSafeStringify({ a: 1, b: 'x' })
    expect(out.endsWith('\n')).toBe(true)
    expect(out.trimEnd().includes('\n')).toBe(false)
  })
  it('escapes U+2028 / U+2029 which break line readers', () => {
    // Build the separators programmatically so no literal chars live in source.
    const tricky = `a${String.fromCharCode(0x2028)}b${String.fromCharCode(0x2029)}c`
    const out = ndjsonSafeStringify({ s: tricky })
    expect(out).toContain('\\u2028')
    expect(out).toContain('\\u2029')
    expect(out).not.toContain(String.fromCharCode(0x2028))
    expect(out).not.toContain(String.fromCharCode(0x2029))
  })
  it('round-trips through parseLine', () => {
    const value = { type: 'user', message: { role: 'user', content: 'hi' } }
    const parsed = parseLine(ndjsonSafeStringify(value).trimEnd())
    expect(parsed).toMatchObject(value)
  })
})

describe('buildUserTurn', () => {
  it('frames a string turn per structuredIO shape', () => {
    expect(buildUserTurn('hello')).toEqual({
      type: 'user',
      session_id: '',
      message: { role: 'user', content: 'hello' },
      parent_tool_use_id: null,
    })
  })
  it('accepts content-block arrays', () => {
    const blocks = [{ type: 'text', text: 'hi' }]
    expect(buildUserTurn(blocks).message.content).toBe(blocks)
  })
})

describe('buildImageBlock', () => {
  it('frames a base64 image as an Anthropic image content block', () => {
    expect(buildImageBlock('image/png', 'AAAA')).toEqual({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'AAAA' },
    })
  })
  it('composes into a multimodal user turn (images then text)', () => {
    const turn = buildUserTurn([buildImageBlock('image/jpeg', 'ZZ'), { type: 'text', text: 'what is this?' }])
    const content = turn.message.content as Array<{ type: string }>
    expect(content[0]?.type).toBe('image')
    expect(content[1]?.type).toBe('text')
  })
})

describe('control response builders', () => {
  it('allow echoes the original input (required) and a temporary classification', () => {
    const r = buildAllowResponse('req-1', { file_path: '/x' })
    expect(r.response.subtype).toBe('success')
    expect(r.response.request_id).toBe('req-1')
    expect(r.response.response).toMatchObject({
      behavior: 'allow',
      updatedInput: { file_path: '/x' },
      decisionClassification: 'user_temporary',
    })
  })
  it('allow with permanent flips the classification', () => {
    const r = buildAllowResponse('req-2', {}, { permanent: true })
    expect(r.response.response?.decisionClassification).toBe('user_permanent')
  })
  it('deny is still wrapped in subtype:success and carries a message', () => {
    const r = buildDenyResponse('req-3', 'nope', true)
    expect(r.response.subtype).toBe('success')
    expect(r.response.response).toMatchObject({ behavior: 'deny', message: 'nope', interrupt: true })
  })
  it('generic success has an (optionally empty) response body', () => {
    expect(buildControlSuccess('req-4').response).toMatchObject({ subtype: 'success', request_id: 'req-4' })
  })
  it('builds an outgoing control_request with the subtype merged in', () => {
    const r = buildControlRequest('req-5', 'set_model', { model: 'opus' })
    expect(r).toMatchObject({
      type: 'control_request',
      request_id: 'req-5',
      request: { subtype: 'set_model', model: 'opus' },
    })
  })
})

describe('toolResultText', () => {
  it('passes strings through unchanged', () => {
    expect(toolResultText('plain output')).toBe('plain output')
  })
  it('flattens content-block arrays to text', () => {
    const blocks = [
      { type: 'text', text: 'line 1' },
      { type: 'image', source: {} },
      { type: 'text', text: 'line 2' },
    ]
    expect(toolResultText(blocks as never)).toBe('line 1\n[image]\nline 2')
  })
})

describe('type narrowing helpers', () => {
  it('discriminates each message type', () => {
    expect(isSystemInit({ type: 'system', subtype: 'init', session_id: '' } as never)).toBe(true)
    expect(isSystemInit({ type: 'system', subtype: 'compact_boundary' } as never)).toBe(false)
    expect(isAssistant({ type: 'assistant', message: { role: 'assistant', content: [] } } as never)).toBe(true)
    expect(isUser({ type: 'user', message: { role: 'user', content: '' } } as never)).toBe(true)
    expect(isStreamEvent({ type: 'stream_event', event: { type: 'x' } } as never)).toBe(true)
    expect(isResult({ type: 'result', subtype: 'success', session_id: '', is_error: false } as never)).toBe(true)
    expect(isControlRequest({ type: 'control_request', request_id: '1', request: { subtype: 'x' } } as never)).toBe(true)
    expect(
      isControlResponse({ type: 'control_response', response: { subtype: 'success', request_id: '1' } } as never),
    ).toBe(true)
  })
})
