/**
 * Drives the OUTGOING side of the control protocol: requests we send to the
 * CLI (set_model, set_permission_mode, interrupt) and correlation of their
 * responses by request_id (which lives at the doubly-nested
 * response.response.request_id).
 *
 * Every control feature degrades gracefully — callers should treat a rejected
 * / timed-out promise as "CLI doesn't support this in -p" and fall back (e.g.
 * respawn with --model + --resume). See the plan's Risks section.
 */
import { randomUUID } from 'node:crypto'
import type { ClaudeProcess } from './process.js'
import {
  type ControlResponseMessage,
  buildControlRequest,
} from './protocol.js'

interface Pending {
  resolve: (response: Record<string, unknown>) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

export class ControlChannel {
  private pending = new Map<string, Pending>()

  constructor(
    private readonly proc: ClaudeProcess,
    private readonly timeoutMs = 8000,
  ) {}

  /** Route an incoming control_response here from the message loop. */
  handleResponse(msg: ControlResponseMessage): void {
    const id = msg.response?.request_id
    if (!id) return
    const p = this.pending.get(id)
    if (!p) return
    this.pending.delete(id)
    clearTimeout(p.timer)
    if (msg.response.subtype === 'error') {
      p.reject(new Error(msg.response.error ?? 'control_request failed'))
    } else {
      p.resolve(msg.response.response ?? {})
    }
  }

  private send(subtype: string, extra: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`control_request '${subtype}' timed out`))
      }, this.timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.proc.writeRaw(buildControlRequest(id, subtype, extra))
    })
  }

  setModel(model: string): Promise<Record<string, unknown>> {
    return this.send('set_model', { model })
  }

  setPermissionMode(mode: string): Promise<Record<string, unknown>> {
    return this.send('set_permission_mode', { mode })
  }

  interrupt(): Promise<Record<string, unknown>> {
    return this.send('interrupt')
  }

  /** Reject everything still in flight (e.g. on process exit). */
  dispose(): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(new Error('control channel closed'))
    }
    this.pending.clear()
  }
}
