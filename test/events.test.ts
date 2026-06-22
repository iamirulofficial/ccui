import { describe, expect, it } from 'vitest'
import { type AppEvent, EventNormalizer } from '../src/claude/events.js'
import type { StreamMessage } from '../src/claude/protocol.js'

/** Collect every AppEvent a normalizer emits for a canned sequence of messages. */
function run(messages: StreamMessage[]): AppEvent[] {
  const norm = new EventNormalizer()
  const out: AppEvent[] = []
  norm.on('event', (ev) => out.push(ev))
  for (const m of messages) norm.handle(m)
  return out
}

describe('EventNormalizer', () => {
  it('maps system:init to a session event with normalized fields', () => {
    const out = run([
      {
        type: 'system',
        subtype: 'init',
        uuid: 'u1',
        session_id: 'sess-123',
        model: 'claude-sonnet-4-6',
        cwd: '/repo',
        tools: ['Read', 'Bash'],
        slash_commands: ['/help'],
        permissionMode: 'bypassPermissions',
        claude_code_version: '2.1.185',
      } as StreamMessage,
    ])
    expect(out).toEqual([
      {
        kind: 'session',
        sessionId: 'sess-123',
        model: 'claude-sonnet-4-6',
        cwd: '/repo',
        tools: ['Read', 'Bash'],
        slashCommands: ['/help'],
        permissionMode: 'bypassPermissions',
        version: '2.1.185',
      },
    ])
  })

  it('accumulates content_block_delta text into delta events', () => {
    const out = run([
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } } } as StreamMessage,
      { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } } } as StreamMessage,
    ])
    expect(out).toEqual([
      { kind: 'delta', text: 'Hel' },
      { kind: 'delta', text: 'lo' },
    ])
  })

  it('flattens assistant blocks (thinking, text, tool_use) in order', () => {
    const out = run([
      {
        type: 'assistant',
        uuid: 'a1',
        message: {
          role: 'assistant',
          content: [
            { type: 'thinking', thinking: 'pondering' },
            { type: 'text', text: 'here is the plan' },
            { type: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: '/x.ts' } },
          ],
        },
      } as StreamMessage,
    ])
    expect(out).toEqual([
      { kind: 'thinking', text: 'pondering' },
      { kind: 'assistant_text', text: 'here is the plan' },
      { kind: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: '/x.ts' } },
    ])
  })

  it('emits tool_result from user messages (string content)', () => {
    const out = run([
      {
        type: 'user',
        uuid: 'r1',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'file body', is_error: false }] },
      } as StreamMessage,
    ])
    expect(out).toEqual([{ kind: 'tool_result', toolUseId: 'tool-1', text: 'file body', isError: false }])
  })

  it('handles tool_result content as a block array and error flag', () => {
    const out = run([
      {
        type: 'user',
        uuid: 'r2',
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'tool-2', content: [{ type: 'text', text: 'boom' }], is_error: true },
          ],
        },
      } as StreamMessage,
    ])
    expect(out).toEqual([{ kind: 'tool_result', toolUseId: 'tool-2', text: 'boom', isError: true }])
  })

  it('skips synthetic user messages (transcript meta)', () => {
    const out = run([
      { type: 'user', uuid: 's1', isSynthetic: true, message: { role: 'user', content: 'meta' } } as StreamMessage,
    ])
    expect(out).toEqual([])
  })

  it('emits result then turn_end with usage normalized', () => {
    const out = run([
      {
        type: 'result',
        subtype: 'success',
        uuid: 'res1',
        session_id: 'sess-123',
        is_error: false,
        duration_ms: 4200,
        num_turns: 2,
        total_cost_usd: 0.0123,
        usage: { input_tokens: 1000, output_tokens: 50 },
        result: 'done',
      } as StreamMessage,
    ])
    expect(out[0]).toMatchObject({
      kind: 'result',
      isError: false,
      costUsd: 0.0123,
      durationMs: 4200,
      numTurns: 2,
      subtype: 'success',
      text: 'done',
    })
    expect(out[1]).toEqual({ kind: 'turn_end' })
  })

  it('dedupes messages by uuid', () => {
    const dup: StreamMessage = {
      type: 'assistant',
      uuid: 'same',
      message: { role: 'assistant', content: [{ type: 'text', text: 'once' }] },
    } as StreamMessage
    const out = run([dup, dup])
    expect(out).toEqual([{ kind: 'assistant_text', text: 'once' }])
  })

  it('surfaces control requests: initialize and can_use_tool', () => {
    const out = run([
      { type: 'control_request', request_id: 'c1', request: { subtype: 'initialize' } } as StreamMessage,
      {
        type: 'control_request',
        request_id: 'c2',
        request: { subtype: 'can_use_tool', tool_name: 'Bash', tool_use_id: 't9', input: { command: 'ls' } },
      } as StreamMessage,
    ])
    expect(out).toEqual([
      { kind: 'initialize', requestId: 'c1' },
      { kind: 'permission_request', requestId: 'c2', toolName: 'Bash', toolUseId: 't9', input: { command: 'ls' } },
    ])
  })

  it('maps compact_boundary system events to an info notice', () => {
    const out = run([{ type: 'system', subtype: 'compact_boundary', uuid: 'cb1' } as StreamMessage])
    expect(out).toEqual([{ kind: 'notice', level: 'info', text: 'context compacted' }])
  })

  it('forwards unparsed raw lines', () => {
    const norm = new EventNormalizer()
    const out: AppEvent[] = []
    norm.on('event', (ev) => out.push(ev))
    norm.handleUnparsed('garbled output')
    expect(out).toEqual([{ kind: 'unparsed', raw: 'garbled output' }])
  })
})
