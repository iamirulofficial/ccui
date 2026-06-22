/**
 * Wire-format types + (de)serialization for the `claude -p` stream-json protocol.
 *
 * All knowledge of the CLI's JSON shapes lives here and in process.ts. The rest
 * of the app works against the normalized `AppEvent` (see events.ts), never raw
 * lines — so a CLI format change is contained to these two files.
 *
 * Field names mirror the Claude Code source (coreSchemas.ts / controlSchemas.ts,
 * CLI v2.1.185). Several shapes are marked UNVERIFIED and must be confirmed by
 * scripts/spike.mjs against a real token before they are relied on.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Content blocks (Anthropic messages API shape)
// ─────────────────────────────────────────────────────────────────────────────

export interface TextBlock {
  type: 'text'
  text: string
}
export interface ThinkingBlock {
  type: 'thinking'
  thinking: string
}
export interface ToolUseBlock {
  type: 'tool_use'
  id: string
  name: string
  input: Record<string, unknown>
}
export interface ImageBlock {
  type: 'image'
  source: { type: 'base64'; media_type: string; data: string }
}
export interface ToolResultBlock {
  type: 'tool_result'
  tool_use_id: string
  /** Polymorphic: a string, or an array of content blocks. */
  content: string | ContentBlock[]
  is_error?: boolean
}
export interface UnknownBlock {
  type: string
  [k: string]: unknown
}
export type ContentBlock =
  | TextBlock
  | ThinkingBlock
  | ToolUseBlock
  | ToolResultBlock
  | ImageBlock
  | UnknownBlock

export interface Usage {
  input_tokens?: number
  output_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  [k: string]: unknown
}

// ─────────────────────────────────────────────────────────────────────────────
// Output messages (stdout, NDJSON) — discriminated by `type`
// ─────────────────────────────────────────────────────────────────────────────

export interface SystemInitMessage {
  type: 'system'
  subtype: 'init'
  uuid?: string
  session_id: string
  cwd?: string
  model?: string
  tools?: string[]
  slash_commands?: string[]
  commands?: string[]
  mcp_servers?: Array<{ name: string; status?: string }>
  permissionMode?: string
  apiKeySource?: string
  claude_code_version?: string
  output_style?: string
  [k: string]: unknown
}

export interface SystemOtherMessage {
  type: 'system'
  subtype: string // 'compact_boundary' | 'api_retry' | ...
  uuid?: string
  session_id?: string
  [k: string]: unknown
}

export interface AssistantMessage {
  type: 'assistant'
  uuid?: string
  session_id?: string
  parent_tool_use_id?: string | null
  error?: unknown
  message: {
    role: 'assistant'
    id?: string
    content: ContentBlock[]
    stop_reason?: string | null
    usage?: Usage
  }
}

export interface UserMessage {
  type: 'user'
  uuid?: string
  session_id?: string
  parent_tool_use_id?: string | null
  isSynthetic?: boolean
  tool_use_result?: unknown
  message: {
    role: 'user'
    content: string | ContentBlock[]
  }
}

/** Raw Anthropic SSE event, only present with --include-partial-messages. */
export interface StreamEventMessage {
  type: 'stream_event'
  uuid?: string
  session_id?: string
  event: {
    type: string // 'content_block_delta' | 'message_delta' | ...
    delta?: { type?: string; text?: string; thinking?: string; stop_reason?: string | null }
    index?: number
    [k: string]: unknown
  }
}

export interface ResultMessage {
  type: 'result'
  subtype: string // 'success' | 'error_max_turns' | 'error_during_execution' | ...
  uuid?: string
  session_id: string
  is_error: boolean
  duration_ms?: number
  duration_api_ms?: number
  num_turns?: number
  result?: string
  stop_reason?: string | null
  total_cost_usd?: number
  usage?: Usage
  permission_denials?: unknown[]
  errors?: unknown[]
  [k: string]: unknown
}

export interface ToolProgressMessage {
  type: 'tool_progress'
  tool_use_id: string
  tool_name?: string
  parent_tool_use_id?: string | null
  elapsed_time_seconds?: number
  [k: string]: unknown
}

export interface ToolUseSummaryMessage {
  type: 'tool_use_summary'
  summary?: string
  preceding_tool_use_ids?: string[]
  [k: string]: unknown
}

export interface PromptSuggestionMessage {
  type: 'prompt_suggestion'
  [k: string]: unknown
}

export interface PostTurnSummaryMessage {
  type: 'post_turn_summary'
  [k: string]: unknown
}

// ─────────────────────────────────────────────────────────────────────────────
// Control protocol (bidirectional)
// ─────────────────────────────────────────────────────────────────────────────

export interface ControlRequestMessage {
  type: 'control_request'
  request_id: string
  request: {
    subtype: string // 'initialize' | 'can_use_tool' | 'set_model' | 'interrupt' | ...
    [k: string]: unknown
  }
}

export interface CanUseToolRequest {
  subtype: 'can_use_tool'
  tool_name: string
  input: Record<string, unknown>
  tool_use_id: string
  permission_suggestions?: unknown[]
  blocked_path?: string
  decision_reason?: string
}

export interface ControlResponseMessage {
  type: 'control_response'
  response: {
    subtype: 'success' | 'error'
    request_id: string
    response?: Record<string, unknown>
    error?: string
  }
}

export interface ControlCancelRequestMessage {
  type: 'control_cancel_request'
  request_id: string
}

/** Any line the CLI may emit on stdout. */
export type StreamMessage =
  | SystemInitMessage
  | SystemOtherMessage
  | AssistantMessage
  | UserMessage
  | StreamEventMessage
  | ResultMessage
  | ToolProgressMessage
  | ToolUseSummaryMessage
  | PromptSuggestionMessage
  | PostTurnSummaryMessage
  | ControlRequestMessage
  | ControlResponseMessage
  | ControlCancelRequestMessage
  | { type: string; [k: string]: unknown }

// ─────────────────────────────────────────────────────────────────────────────
// Input framing (stdin, NDJSON)
// ─────────────────────────────────────────────────────────────────────────────

export interface UserTurnInput {
  type: 'user'
  session_id: string
  message: { role: 'user'; content: string | ContentBlock[] }
  parent_tool_use_id: null
}

export function buildUserTurn(content: string | ContentBlock[]): UserTurnInput {
  return {
    type: 'user',
    session_id: '',
    message: { role: 'user', content },
    parent_tool_use_id: null,
  }
}

/** Build an image content block (base64) for a user turn. */
export function buildImageBlock(mediaType: string, base64: string): ImageBlock {
  return { type: 'image', source: { type: 'base64', media_type: mediaType, data: base64 } }
}

/** Allow-decision response to a `can_use_tool` control request. */
export function buildAllowResponse(
  requestId: string,
  originalInput: Record<string, unknown>,
  opts: { permanent?: boolean; updatedInput?: Record<string, unknown> } = {},
): ControlResponseMessage {
  return {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: requestId,
      response: {
        behavior: 'allow',
        updatedInput: opts.updatedInput ?? originalInput,
        decisionClassification: opts.permanent ? 'user_permanent' : 'user_temporary',
      },
    },
  }
}

/** Deny-decision response to a `can_use_tool` control request. */
export function buildDenyResponse(
  requestId: string,
  message: string,
  interrupt = false,
): ControlResponseMessage {
  return {
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: requestId,
      response: { behavior: 'deny', message, interrupt, decisionClassification: 'user_reject' },
    },
  }
}

/** Generic success response (initialize, set_model, set_permission_mode, interrupt...). */
export function buildControlSuccess(
  requestId: string,
  response: Record<string, unknown> = {},
): ControlResponseMessage {
  return { type: 'control_response', response: { subtype: 'success', request_id: requestId, response } }
}

/** A control request originated by us (e.g. interrupt, set_model). */
export function buildControlRequest(
  requestId: string,
  subtype: string,
  extra: Record<string, unknown> = {},
): ControlRequestMessage {
  return { type: 'control_request', request_id: requestId, request: { subtype, ...extra } }
}

/**
 * Serialize one NDJSON line. JSON.stringify already escapes control chars, but
 * U+2028 / U+2029 are valid in JSON yet break some line-delimited readers — so
 * we escape them explicitly. Always exactly one line + trailing newline.
 */
export function ndjsonSafeStringify(value: unknown): string {
  return (
    JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029') + '\n'
  )
}

/** Parse a single stdout line. Returns null for blank lines or non-JSON. */
export function parseLine(line: string): StreamMessage | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  try {
    return JSON.parse(trimmed) as StreamMessage
  } catch {
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Narrowing helpers
// ─────────────────────────────────────────────────────────────────────────────

export const isSystemInit = (m: StreamMessage): m is SystemInitMessage =>
  m.type === 'system' && (m as SystemOtherMessage).subtype === 'init'
export const isAssistant = (m: StreamMessage): m is AssistantMessage => m.type === 'assistant'
export const isUser = (m: StreamMessage): m is UserMessage => m.type === 'user'
export const isStreamEvent = (m: StreamMessage): m is StreamEventMessage => m.type === 'stream_event'
export const isResult = (m: StreamMessage): m is ResultMessage => m.type === 'result'
export const isControlRequest = (m: StreamMessage): m is ControlRequestMessage =>
  m.type === 'control_request'
export const isControlResponse = (m: StreamMessage): m is ControlResponseMessage =>
  m.type === 'control_response'
export const isControlCancel = (m: StreamMessage): m is ControlCancelRequestMessage =>
  m.type === 'control_cancel_request'

/** Coerce a (possibly block-array) tool_result content to display text. */
export function toolResultText(content: string | ContentBlock[]): string {
  if (typeof content === 'string') return content
  return content
    .map((b) => {
      if (b.type === 'text') return (b as TextBlock).text
      return `[${b.type}]`
    })
    .join('\n')
}
