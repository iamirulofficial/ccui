/**
 * Owns the persistent `claude -p` child process and the NDJSON streams.
 *
 * One ClaudeProcess === one Claude Code conversation. We spawn ONCE with
 * --input-format stream-json --output-format stream-json, write user turns to
 * stdin, and read events from stdout line-by-line. The process stays alive for
 * the whole interactive session; closing stdin (EOF) ends it gracefully.
 */
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import {
  type ContentBlock,
  type ControlRequestMessage,
  type ControlResponseMessage,
  type StreamMessage,
  type UserTurnInput,
  buildUserTurn,
  ndjsonSafeStringify,
  parseLine,
} from './protocol.js'

export interface ClaudeProcessOptions {
  /** Path/name of the claude binary. Default: 'claude' (resolved via PATH). */
  bin?: string
  cwd: string
  model?: string
  permissionMode?: 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions' | 'dontAsk' | 'auto'
  /** Resume an existing session by id. */
  resumeSessionId?: string
  /** Continue the most recent session in cwd. */
  continueSession?: boolean
  /** Visible-planning preamble appended to the system prompt. */
  appendSystemPrompt?: string
  /** Escape hatch for extra CLI flags. */
  extraArgs?: string[]
}

export interface ClaudeProcessEvents {
  message: (msg: StreamMessage, raw: string) => void
  /** A line that failed JSON.parse — surfaced so the UI can show it raw. */
  unparsed: (raw: string) => void
  stderr: (chunk: string) => void
  exit: (code: number | null, signal: NodeJS.Signals | null) => void
  error: (err: Error) => void
}

export class ClaudeProcess extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | null = null
  private stdoutBuf = ''
  private stderrBuf = ''
  private closed = false
  readonly opts: ClaudeProcessOptions

  constructor(opts: ClaudeProcessOptions) {
    super()
    this.opts = opts
  }

  // Typed event helpers ------------------------------------------------------
  override on<K extends keyof ClaudeProcessEvents>(e: K, l: ClaudeProcessEvents[K]): this {
    return super.on(e, l as (...args: unknown[]) => void)
  }
  override emit<K extends keyof ClaudeProcessEvents>(
    e: K,
    ...args: Parameters<ClaudeProcessEvents[K]>
  ): boolean {
    return super.emit(e, ...args)
  }

  buildArgs(): string[] {
    const o = this.opts
    const args = [
      '-p',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
      '--verbose',
    ]
    if (o.permissionMode) args.push('--permission-mode', o.permissionMode)
    if (o.model) args.push('--model', o.model)
    if (o.resumeSessionId) args.push('--resume', o.resumeSessionId)
    else if (o.continueSession) args.push('--continue')
    if (o.appendSystemPrompt) args.push('--append-system-prompt', o.appendSystemPrompt)
    if (o.extraArgs?.length) args.push(...o.extraArgs)
    return args
  }

  start(): void {
    if (this.child) throw new Error('ClaudeProcess already started')
    const bin = this.opts.bin ?? 'claude'
    const child = spawn(bin, this.buildArgs(), {
      cwd: this.opts.cwd,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams
    this.child = child

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => this.onStdout(chunk))
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      this.stderrBuf += chunk
      this.emit('stderr', chunk)
    })
    child.on('error', (err) => this.emit('error', err))
    child.on('exit', (code, signal) => {
      // Flush any trailing partial line.
      const tail = this.stdoutBuf.trim()
      if (tail) this.dispatchLine(tail)
      this.stdoutBuf = ''
      this.emit('exit', code, signal)
    })
  }

  private onStdout(chunk: string): void {
    this.stdoutBuf += chunk
    let idx: number
    // eslint-disable-next-line no-cond-assign
    while ((idx = this.stdoutBuf.indexOf('\n')) !== -1) {
      const line = this.stdoutBuf.slice(0, idx)
      this.stdoutBuf = this.stdoutBuf.slice(idx + 1)
      this.dispatchLine(line)
    }
  }

  private dispatchLine(line: string): void {
    if (!line.trim()) return
    const msg = parseLine(line)
    if (msg) this.emit('message', msg, line)
    else this.emit('unparsed', line)
  }

  /** Send a user turn (NDJSON). Safe to call mid-turn; the CLI serializes. */
  writeUserTurn(content: string | ContentBlock[]): void {
    this.writeRaw(buildUserTurn(content))
  }

  /** Write any control/input object as one NDJSON line. */
  writeRaw(
    value: UserTurnInput | ControlResponseMessage | ControlRequestMessage | Record<string, unknown>,
  ): void {
    if (!this.child || this.closed) return
    this.child.stdin.write(ndjsonSafeStringify(value))
  }

  /** Keep-alive ping to prevent idle timeout. Ignored by the CLI. */
  keepAlive(): void {
    this.writeRaw({ type: 'keep_alive' })
  }

  get stderrText(): string {
    return this.stderrBuf
  }

  get pid(): number | undefined {
    return this.child?.pid
  }

  /** Graceful shutdown: close stdin (EOF) so the CLI finishes & exits. */
  close(): void {
    if (!this.child || this.closed) return
    this.closed = true
    try {
      this.child.stdin.end()
    } catch {
      /* ignore */
    }
  }

  /** Hard stop (used as the interrupt fallback). */
  kill(signal: NodeJS.Signals = 'SIGTERM'): void {
    this.closed = true
    this.child?.kill(signal)
  }
}
