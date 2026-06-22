/** A lightweight descriptor of an image attached to a user turn (no base64). */
export interface AttachmentMeta {
  label: string
  mediaType: string
  bytes: number
}

/** Renderable conversation items held in App state and printed in scrollback. */
export type Item =
  | { kind: 'user'; id: string; text: string; attachments?: AttachmentMeta[] }
  | { kind: 'assistant'; id: string; text: string }
  | { kind: 'thinking'; id: string; text: string }
  | {
      kind: 'tool'
      id: string
      toolUseId: string
      name: string
      input: Record<string, unknown>
      result?: { text: string; isError: boolean }
    }
  | { kind: 'notice'; id: string; level: 'info' | 'warn' | 'error'; text: string }
  | { kind: 'diff'; id: string; text: string; stat: boolean }
  | {
      kind: 'result'
      id: string
      isError: boolean
      costUsd?: number
      durationMs?: number
      numTurns?: number
      tokens?: number
      subtype: string
    }
  | { kind: 'raw'; id: string; text: string }
