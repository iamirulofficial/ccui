/**
 * Normalizes raw stream-json messages into high-level AppEvents the UI renders.
 *
 * Responsibilities:
 *  - dedupe by `uuid` (LRU set)
 *  - accumulate partial `stream_event` text deltas into a live buffer
 *  - flatten assistant content blocks (text / thinking / tool_use)
 *  - pair tool_use ids with their tool_result
 *  - surface control requests (initialize / can_use_tool) for the app to answer
 *
 * Pure-ish: it has no dependency on the child process, so it is fully unit
 * testable by feeding it canned messages (see test/events.test.ts).
 */
import { EventEmitter } from 'node:events'
import {
  type ContentBlock,
  type StreamMessage,
  type TextBlock,
  type ThinkingBlock,
  type ToolUseBlock,
  isAssistant,
  isControlRequest,
  isResult,
  isStreamEvent,
  isSystemInit,
  isUser,
  toolResultText,
} from './protocol.js'

export interface SessionInfoEvent {
  kind: 'session'
  sessionId: string
  model?: string
  cwd?: string
  tools?: string[]
  slashCommands?: string[]
  permissionMode?: string
  version?: string
}
export type AppEvent =
  | SessionInfoEvent
  | { kind: 'delta'; text: string } // live streaming text
  | { kind: 'assistant_text'; text: string } // finalized text block
  | { kind: 'thinking'; text: string }
  | { kind: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { kind: 'tool_result'; toolUseId: string; text: string; isError: boolean }
  | {
      kind: 'result'
      isError: boolean
      costUsd?: number
      durationMs?: number
      numTurns?: number
      usage?: Record<string, unknown>
      text?: string
      subtype: string
    }
  | { kind: 'notice'; level: 'info' | 'warn' | 'error'; text: string }
  | { kind: 'turn_end' } // convenience signal (after result)
  | { kind: 'initialize'; requestId: string }
  | {
      kind: 'permission_request'
      requestId: string
      toolName: string
      toolUseId: string
      input: Record<string, unknown>
    }
  | { kind: 'unparsed'; raw: string }

export class EventNormalizer extends EventEmitter {
  private seen = new Set<string>()
  private seenOrder: string[] = []
  private static readonly MAX_SEEN = 10_000

  on(e: 'event', l: (ev: AppEvent) => void): this {
    return super.on(e, l)
  }
  emit(e: 'event', ev: AppEvent): boolean {
    return super.emit(e, ev)
  }

  private dedupe(uuid: string | undefined): boolean {
    if (!uuid) return false
    if (this.seen.has(uuid)) return true
    this.seen.add(uuid)
    this.seenOrder.push(uuid)
    if (this.seenOrder.length > EventNormalizer.MAX_SEEN) {
      const old = this.seenOrder.shift()
      if (old) this.seen.delete(old)
    }
    return false
  }

  handleUnparsed(raw: string): void {
    this.emit('event', { kind: 'unparsed', raw })
  }

  handle(msg: StreamMessage): void {
    // Stream deltas first (they carry no top-level uuid worth deduping).
    if (isStreamEvent(msg)) {
      const ev = msg.event
      if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
        this.emit('event', { kind: 'delta', text: ev.delta.text })
      }
      return
    }

    if (this.dedupe((msg as { uuid?: string }).uuid)) return

    if (isSystemInit(msg)) {
      this.emit('event', {
        kind: 'session',
        sessionId: msg.session_id,
        model: msg.model,
        cwd: msg.cwd,
        tools: msg.tools,
        slashCommands: msg.slash_commands ?? msg.commands,
        permissionMode: msg.permissionMode,
        version: msg.claude_code_version,
      })
      return
    }

    if (msg.type === 'system') {
      const sub = (msg as { subtype?: string }).subtype
      if (sub === 'compact_boundary') {
        this.emit('event', { kind: 'notice', level: 'info', text: 'context compacted' })
      } else if (sub === 'api_retry') {
        this.emit('event', { kind: 'notice', level: 'warn', text: 'waiting for API response · retrying' })
      }
      return
    }

    if (isAssistant(msg)) {
      const blocks = msg.message?.content ?? []
      for (const block of blocks) this.emitBlock(block)
      return
    }

    if (isUser(msg)) {
      // Synthetic/meta user lines are transcript bookkeeping; skip.
      if (msg.isSynthetic) return
      const content = msg.message?.content
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === 'tool_result') {
            const b = block as Extract<ContentBlock, { type: 'tool_result' }>
            this.emit('event', {
              kind: 'tool_result',
              toolUseId: b.tool_use_id,
              text: toolResultText(b.content),
              isError: Boolean(b.is_error),
            })
          }
        }
      }
      return
    }

    if (isResult(msg)) {
      this.emit('event', {
        kind: 'result',
        isError: Boolean(msg.is_error),
        costUsd: msg.total_cost_usd,
        durationMs: msg.duration_ms,
        numTurns: msg.num_turns,
        usage: msg.usage as Record<string, unknown> | undefined,
        text: msg.result,
        subtype: msg.subtype,
      })
      this.emit('event', { kind: 'turn_end' })
      return
    }

    if (isControlRequest(msg)) {
      const sub = msg.request?.subtype
      if (sub === 'initialize') {
        this.emit('event', { kind: 'initialize', requestId: msg.request_id })
      } else if (sub === 'can_use_tool') {
        const r = msg.request as unknown as {
          tool_name: string
          tool_use_id: string
          input: Record<string, unknown>
        }
        this.emit('event', {
          kind: 'permission_request',
          requestId: msg.request_id,
          toolName: r.tool_name,
          toolUseId: r.tool_use_id,
          input: r.input ?? {},
        })
      }
      // set_model / set_permission_mode / interrupt acks etc. handled elsewhere.
      return
    }
  }

  private emitBlock(block: ContentBlock): void {
    switch (block.type) {
      case 'text': {
        const text = (block as TextBlock).text
        if (text) this.emit('event', { kind: 'assistant_text', text })
        return
      }
      case 'thinking': {
        const text = (block as ThinkingBlock).thinking
        if (text) this.emit('event', { kind: 'thinking', text })
        return
      }
      case 'tool_use': {
        const b = block as ToolUseBlock
        this.emit('event', { kind: 'tool_use', id: b.id, name: b.name, input: b.input ?? {} })
        return
      }
      default:
        return
    }
  }
}
