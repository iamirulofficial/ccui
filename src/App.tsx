import { Box, Static, Text, useApp, useInput, useStdout } from 'ink'
import type React from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ControlChannel } from './claude/controlChannel.js'
import { EventNormalizer, type AppEvent } from './claude/events.js'
import { ClaudeProcess, type ClaudeProcessOptions } from './claude/process.js'
import {
  type ContentBlock,
  type ControlResponseMessage,
  buildAllowResponse,
  buildControlSuccess,
  buildDenyResponse,
  buildImageBlock,
} from './claude/protocol.js'
import { type CommandContext, dispatch, helpText, isSlash } from './commands/registry.js'
import { getRepoContext, gitDiff } from './repo/context.js'
import { exportTranscript } from './session/store.js'
import { type SessionMeta, listSessions } from './session/transcripts.js'
import { InputBox } from './ui/InputBox.js'
import { ItemView } from './ui/ItemView.js'
import { type PermissionDecision, PermissionPrompt } from './ui/PermissionPrompt.js'
import { Select, type SelectItem } from './ui/Select.js'
import { Spinner } from './ui/Spinner.js'
import { StatusBar } from './ui/StatusBar.js'
import { StreamingMessage } from './ui/Message.js'
import { WelcomeBanner } from './ui/WelcomeBanner.js'
import { c, glyphs } from './ui/theme.js'
import type { Item } from './ui/types.js'
import { MODEL_CHOICES, modelLabel } from './util/models.js'
import { redact } from './util/redact.js'
import {
  type ClipboardImage,
  copyText,
  extractImagePaths,
  formatBytes,
  getClipboardImage,
  readImageFile,
  readImageFromToken,
} from './util/clipboard.js'
import {
  type UsageTotals,
  addUsage,
  contextWindowFor,
  emptyUsage,
  formatMeter,
  formatStats,
  formatTokens,
} from './util/usage.js'
import { verbFor } from './util/toolVerbs.js'
import { type Todo, parseTodos } from './util/todos.js'
import { TodoPanel } from './ui/TodoPanel.js'
import { basename } from 'node:path'

export type Mode = 'auto' | 'safe' | 'plan' | 'edits'

const PLAN_PREAMBLE = [
  'You are operating inside ccui, an interactive terminal coding agent.',
  'For each task, work in this visible structure (concise — no hidden chain-of-thought):',
  '1. a short Plan, 2. files you inspect, 3. key assumptions,',
  '4. make changes only when needed, 5. a brief summary of what changed,',
  '6. risks / next steps. Prefer small, reviewable edits.',
].join(' ')

const MODE_TO_PERM: Record<Mode, ClaudeProcessOptions['permissionMode']> = {
  auto: 'bypassPermissions',
  safe: 'default',
  plan: 'plan',
  edits: 'acceptEdits',
}

export interface AppProps {
  cwd: string
  bin: string
  model?: string
  version?: string
  startMode: Mode
  resumeSessionId?: string
  continueSession?: boolean
}

interface Pending {
  requestId: string
  toolName: string
  input: Record<string, unknown>
}

/** A staged image, held until the next user turn is sent. Carries the base64. */
interface Attachment {
  id: string
  label: string
  mediaType: string
  base64: string
  bytes: number
}

/** A user turn submitted while busy, held until the current turn finishes. */
interface QueuedTurn {
  id: string
  text: string
  attachments: Attachment[]
}

type Overlay =
  | { kind: 'none' }
  | { kind: 'model' }
  | { kind: 'resume'; sessions: SessionMeta[] }

export function App(props: AppProps): React.ReactElement {
  const { exit } = useApp()
  const { stdout } = useStdout()
  const width = stdout?.columns ?? 80

  const [items, setItems] = useState<Item[]>([])
  const [streaming, setStreaming] = useState('')
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [statusModel, setStatusModel] = useState(props.model ?? 'default')
  const [mode, setMode] = useState<Mode>(props.startMode)
  const [connected, setConnected] = useState(false)
  const [lastCost, setLastCost] = useState<number | undefined>(undefined)
  const [turnStart, setTurnStart] = useState(0)
  const [overlay, setOverlay] = useState<Overlay>({ kind: 'none' })
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [usage, setUsage] = useState<UsageTotals>(emptyUsage)
  const [activeTool, setActiveTool] = useState<string | undefined>(undefined)
  const [todos, setTodos] = useState<Todo[]>([])
  const [queue, setQueue] = useState<QueuedTurn[]>([])

  // Refs for values read inside stable callbacks / input handlers.
  const procRef = useRef<ClaudeProcess | null>(null)
  const chanRef = useRef<ControlChannel | null>(null)
  const baseOptsRef = useRef<ClaudeProcessOptions | null>(null)
  const sessionIdRef = useRef<string | undefined>(props.resumeSessionId)
  const teardownRef = useRef<(() => void) | null>(null)
  const busyRef = useRef(false)
  const pendingRef = useRef<Pending | null>(null)
  const modeRef = useRef<Mode>(props.startMode)
  const idRef = useRef(0)
  const historyRef = useRef<string[]>([])
  const histIdxRef = useRef(0)
  const attachmentsRef = useRef<Attachment[]>([])
  const usageRef = useRef<UsageTotals>(emptyUsage())
  const queueRef = useRef<QueuedTurn[]>([])

  busyRef.current = busy
  pendingRef.current = pending
  modeRef.current = mode
  attachmentsRef.current = attachments
  usageRef.current = usage
  queueRef.current = queue

  const nextId = () => `i${idRef.current++}`
  const addItem = useCallback((item: Item) => setItems((prev) => [...prev, item]), [])
  const addNotice = useCallback(
    (level: 'info' | 'warn' | 'error', text: string) =>
      setItems((prev) => [...prev, { kind: 'notice', id: `i${idRef.current++}`, level, text }]),
    [],
  )

  const handleEvent = useCallback(
    (ev: AppEvent) => {
      const proc = procRef.current
      switch (ev.kind) {
        case 'session':
          setConnected(true)
          sessionIdRef.current = ev.sessionId
          if (ev.model) setStatusModel(ev.model)
          return
        case 'delta':
          setStreaming((s) => s + ev.text)
          return
        case 'assistant_text':
          setStreaming('')
          addItem({ kind: 'assistant', id: nextId(), text: ev.text })
          return
        case 'thinking':
          setStreaming('')
          addItem({ kind: 'thinking', id: nextId(), text: ev.text })
          return
        case 'tool_use':
          setStreaming('')
          setActiveTool(ev.name)
          // TodoWrite drives a live pinned panel rather than a scrollback card.
          if (ev.name === 'TodoWrite') setTodos(parseTodos(ev.input))
          addItem({ kind: 'tool', id: nextId(), toolUseId: ev.id, name: ev.name, input: ev.input })
          return
        case 'tool_result':
          setItems((prev) => {
            // Attach to the latest matching tool card without a result yet.
            for (let i = prev.length - 1; i >= 0; i--) {
              const it = prev[i]
              if (it && it.kind === 'tool' && it.toolUseId === ev.toolUseId && !it.result) {
                const copy = prev.slice()
                copy[i] = { ...it, result: { text: ev.text, isError: ev.isError } }
                return copy
              }
            }
            return prev
          })
          return
        case 'result': {
          setStreaming('')
          const usage = ev.usage ?? {}
          const tokens =
            (Number(usage.input_tokens) || 0) + (Number(usage.output_tokens) || 0) || undefined
          if (typeof ev.costUsd === 'number') setLastCost(ev.costUsd)
          setUsage((u) => addUsage(u, ev.usage, ev.costUsd))
          addItem({
            kind: 'result',
            id: nextId(),
            isError: ev.isError,
            costUsd: ev.costUsd,
            durationMs: ev.durationMs,
            numTurns: ev.numTurns,
            tokens,
            subtype: ev.subtype,
          })
          return
        }
        case 'turn_end':
          setBusy(false)
          setActiveTool(undefined)
          return
        case 'notice':
          addNotice(ev.level, ev.text)
          return
        case 'initialize':
          // Acknowledge the handshake so the CLI knows we speak the protocol.
          proc?.writeRaw(
            buildControlSuccess(ev.requestId, {
              commands: [],
              agents: [],
              output_style: 'default',
              available_output_styles: ['default'],
              models: [],
              account: {},
            }),
          )
          return
        case 'permission_request':
          if (modeRef.current === 'auto') {
            proc?.writeRaw(buildAllowResponse(ev.requestId, ev.input))
          } else {
            setPending({ requestId: ev.requestId, toolName: ev.toolName, input: ev.input })
          }
          return
        case 'unparsed':
          if (ev.raw.trim()) addItem({ kind: 'raw', id: nextId(), text: redact(ev.raw).slice(0, 240) })
          return
      }
    },
    [addItem, addNotice],
  )

  const startEngine = useCallback(
    (opts: ClaudeProcessOptions) => {
      teardownRef.current?.()
      const proc = new ClaudeProcess(opts)
      const norm = new EventNormalizer()
      const chan = new ControlChannel(proc)
      let disposed = false

      proc.on('message', (msg) => {
        if (msg.type === 'control_response') chan.handleResponse(msg as ControlResponseMessage)
        else norm.handle(msg)
      })
      proc.on('unparsed', (raw) => norm.handleUnparsed(raw))
      proc.on('error', (err) => {
        if (!disposed) addNotice('error', `failed to launch '${opts.bin}': ${err.message}`)
        setConnected(false)
      })
      proc.on('exit', (code) => {
        setConnected(false)
        setBusy(false)
        if (!disposed && code && code !== 0) {
          const tail = redact(proc.stderrText).trim().split('\n').slice(-3).join(' ')
          addNotice('error', `claude exited (${code})${tail ? ': ' + tail : ''}`)
        }
      })
      norm.on('event', handleEvent)

      teardownRef.current = () => {
        disposed = true
        chan.dispose()
        proc.kill('SIGTERM')
      }
      procRef.current = proc
      chanRef.current = chan
      baseOptsRef.current = opts
      proc.start()
    },
    [addNotice, handleEvent],
  )

  // Boot once.
  useEffect(() => {
    startEngine({
      bin: props.bin,
      cwd: props.cwd,
      model: props.model,
      permissionMode: MODE_TO_PERM[props.startMode],
      appendSystemPrompt: PLAN_PREAMBLE,
      resumeSessionId: props.resumeSessionId,
      continueSession: props.continueSession,
    })
    return () => teardownRef.current?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sendTurn = useCallback(
    (text: string, atts: Attachment[] = []) => {
      const metas = atts.map((a) => ({ label: a.label, mediaType: a.mediaType, bytes: a.bytes }))
      addItem({ kind: 'user', id: nextId(), text, attachments: metas.length ? metas : undefined })
      if (text) {
        historyRef.current.push(text)
        histIdxRef.current = historyRef.current.length
      }
      setStreaming('')
      setBusy(true)
      busyRef.current = true // synchronous guard so a rapid 2nd submit enqueues
      setTurnStart(Date.now())
      if (atts.length) {
        // Images first, then the prompt text — the order Claude Code uses.
        const blocks: ContentBlock[] = atts.map((a) => buildImageBlock(a.mediaType, a.base64))
        if (text) blocks.push({ type: 'text', text })
        procRef.current?.writeUserTurn(blocks)
      } else {
        procRef.current?.writeUserTurn(text)
      }
      setAttachments([])
    },
    [addItem],
  )

  // Send now if idle; otherwise queue the turn and drain it on turn_end. Mirrors
  // the reference agent's "messages queue and process in order" behavior — the
  // claude CLI gets one turn at a time, so we serialize here.
  const dispatchTurn = useCallback(
    (text: string, atts: Attachment[]) => {
      if (busyRef.current) {
        setQueue((q) => [...q, { id: `q${idRef.current++}`, text, attachments: atts }])
        setAttachments([]) // atts already captured into the queued turn
        addNotice('info', `queued ${glyphs.mdot} sends when the current turn finishes`)
      } else {
        sendTurn(text, atts)
      }
    },
    [sendTurn, addNotice],
  )

  // Drain one queued turn whenever we become idle.
  useEffect(() => {
    if (busy || queue.length === 0) return
    const next = queue[0]
    if (!next) return
    setQueue((q) => q.slice(1))
    sendTurn(next.text, next.attachments)
  }, [busy, queue, sendTurn])

  // ── Image attachments ──────────────────────────────────────────────────────
  const stageImage = useCallback((label: string, img: ClipboardImage) => {
    setAttachments((prev) => [
      ...prev,
      { id: `att${idRef.current++}`, label, mediaType: img.mediaType, base64: img.base64, bytes: img.bytes },
    ])
  }, [])

  const doPasteImage = useCallback(() => {
    getClipboardImage()
      .then((img) => {
        if (!img) {
          const linuxHint = process.platform === 'linux' ? ' (need xclip or wl-paste)' : ''
          const vscodeHint =
            process.env.TERM_PROGRAM === 'vscode'
              ? " — VS Code's terminal intercepts ⌃V; paste the file then press enter, or drag the file in"
              : ''
          addNotice('warn', `no image in clipboard${linuxHint}${vscodeHint}`)
          return
        }
        const ext = img.mediaType.split('/')[1] ?? 'png'
        stageImage(`clipboard.${ext}`, img)
        addNotice('info', `attached image ${glyphs.bullet} ${formatBytes(img.bytes)} ${glyphs.bullet} ${img.mediaType}`)
      })
      .catch(() => addNotice('warn', 'could not read clipboard image'))
  }, [addNotice, stageImage])

  const doAttachImage = useCallback(
    (path: string) => {
      const img = readImageFile(path, props.cwd)
      if (!img) {
        addNotice('warn', `not a readable image (or too large): ${path}`)
        return
      }
      stageImage(basename(path), img)
      addNotice('info', `attached ${basename(path)} ${glyphs.bullet} ${formatBytes(img.bytes)}`)
    },
    [addNotice, stageImage, props.cwd],
  )

  const doInterrupt = useCallback(() => {
    const chan = chanRef.current
    if (!chan) return
    // Interrupt cancels pending work — drop any queued turns too.
    if (queueRef.current.length) setQueue([])
    addNotice('warn', 'interrupting…')
    chan.interrupt().catch(() => {
      // CLI doesn't support control-interrupt in -p: respawn with --resume.
      addNotice('warn', 'restarting session to interrupt')
      startEngine({ ...(baseOptsRef.current as ClaudeProcessOptions), resumeSessionId: sessionIdRef.current })
      setBusy(false)
    })
  }, [addNotice, startEngine])

  const respondPermission = useCallback((d: PermissionDecision) => {
    const proc = procRef.current
    const p = pendingRef.current
    if (proc && p) {
      if (d === 'deny') proc.writeRaw(buildDenyResponse(p.requestId, 'denied by user'))
      else proc.writeRaw(buildAllowResponse(p.requestId, p.input, { permanent: d === 'always' }))
    }
    setPending(null)
  }, [])

  // ── Command context ───────────────────────────────────────────────────────
  const ctx: CommandContext = useMemo(
    () => ({
      notice: (l, t) => addNotice(l, t),
      help: () => addNotice('info', helpText()),
      clear: () => setItems([]),
      exit: () => {
        teardownRef.current?.()
        exit()
      },
      setModel: (m) => {
        setStatusModel(m)
        chanRef.current
          ?.setModel(m)
          .then(() => addNotice('info', `model → ${m}`))
          .catch(() => {
            addNotice('info', `switching to ${m} (restarting session)`)
            startEngine({ ...(baseOptsRef.current as ClaudeProcessOptions), model: m, resumeSessionId: sessionIdRef.current })
          })
      },
      setMode: (m) => {
        setMode(m)
        chanRef.current?.setPermissionMode(MODE_TO_PERM[m] ?? 'default').catch(() => {})
        addNotice('info', `mode → ${m}`)
      },
      listSessions: () => {
        const sessions = listSessions(props.cwd, 15)
        if (!sessions.length) {
          addNotice('info', 'no saved sessions for this directory')
          return
        }
        const lines = sessions.map((s) => {
          const when = new Date(s.lastModified).toLocaleString()
          const label = s.summary || s.firstPrompt || '(no summary)'
          return `  ${s.sessionId.slice(0, 8)}  ${when}  ${label}`
        })
        addNotice('info', ['Sessions (use /resume <id>):', ...lines].join('\n'))
      },
      resume: (id) => {
        let sid = id
        if (!sid) {
          const latest = listSessions(props.cwd, 1)[0]
          sid = latest?.sessionId
        }
        if (!sid) {
          addNotice('warn', 'no session to resume')
          return
        }
        setItems([])
        sessionIdRef.current = sid
        startEngine({ ...(baseOptsRef.current as ClaudeProcessOptions), resumeSessionId: sid })
        addNotice('info', `resumed ${sid.slice(0, 8)}`)
      },
      newSession: () => {
        setItems([])
        sessionIdRef.current = undefined
        startEngine({ ...(baseOptsRef.current as ClaudeProcessOptions), resumeSessionId: undefined, continueSession: false })
        addNotice('info', 'started a new session')
      },
      diff: (full) => {
        const out = gitDiff(props.cwd, !full)
        addItem({ kind: 'diff', id: nextId(), text: out, stat: !full })
      },
      status: () => {
        const repo = getRepoContext(props.cwd)
        addNotice(
          'info',
          [
            `session: ${sessionIdRef.current?.slice(0, 8) ?? 'n/a'}`,
            `model: ${statusModel}`,
            `mode: ${modeRef.current}`,
            `branch: ${repo.branch ?? 'n/a'}${repo.dirty ? ' *' : ''}`,
            `cwd: ${props.cwd}`,
          ].join('  ·  '),
        )
      },
      interrupt: () => doInterrupt(),
      exportSession: () => {
        const path = exportTranscript(props.cwd, items, { sessionId: sessionIdRef.current, model: statusModel })
        addNotice('info', `exported → ${path}`)
      },
      pasteImage: () => doPasteImage(),
      attachImage: (p) => doAttachImage(p),
      cost: () => {
        const u = usageRef.current
        addNotice('info', `cost: $${u.costUsd.toFixed(4)} ${glyphs.bullet} ${u.turns} turn${u.turns === 1 ? '' : 's'}`)
      },
      stats: () => addNotice('info', formatStats(usageRef.current)),
      context: () => {
        const u = usageRef.current
        const limit = contextWindowFor(statusModel)
        if (u.lastContextTokens === 0) {
          addNotice('info', 'context: no turns yet')
          return
        }
        addNotice('info', `context: ${formatMeter(u.lastContextTokens, limit)} ${glyphs.bullet} ${formatTokens(u.lastContextTokens)} of ${formatTokens(limit)} tokens`)
      },
      copyLast: () => {
        const last = [...items].reverse().find((it) => it.kind === 'assistant') as
          | { kind: 'assistant'; text: string }
          | undefined
        if (!last || !last.text.trim()) {
          addNotice('warn', 'nothing to copy yet')
          return
        }
        copyText(last.text).then((ok) =>
          addNotice(ok ? 'info' : 'warn', ok ? 'copied last reply to clipboard' : 'no clipboard tool available'),
        )
      },
    }),
    [addItem, addNotice, doInterrupt, doAttachImage, doPasteImage, exit, items, props.cwd, startEngine, statusModel],
  )

  const openResumePicker = useCallback(() => {
    const sessions = listSessions(props.cwd, 20)
    if (!sessions.length) {
      addNotice('info', 'no saved sessions for this directory')
      return
    }
    setOverlay({ kind: 'resume', sessions })
  }, [addNotice, props.cwd])

  const onSubmit = useCallback(
    (value: string) => {
      const v = value.trim()
      setInput('')
      if (v && isSlash(v)) {
        // Arg-less /model and /resume open a keyboard picker for a nicer UX.
        const parts = v.slice(1).split(/\s+/)
        const head = parts[0]?.toLowerCase()
        const hasArg = parts.length > 1 && Boolean(parts[1])
        if (head === 'model' && !hasArg) {
          setOverlay({ kind: 'model' })
          return
        }
        if (head === 'resume' && !hasArg) {
          openResumePicker()
          return
        }
        dispatch(v, ctx)
        return
      }
      // Pull any pasted/dragged image file paths out of the text into attachments,
      // then combine with whatever was already staged (clipboard / /attach).
      // readImageFromToken is async because a bare filename (the VS Code paste
      // case) is resolved against the clipboard's file path.
      const { paths, rest } = extractImagePaths(v)
      const text = paths.length ? rest : v
      void Promise.all(paths.map((p) => readImageFromToken(p, props.cwd))).then((imgs) => {
        const fresh: Attachment[] = []
        imgs.forEach((img, i) => {
          if (img)
            fresh.push({
              id: `att${idRef.current++}`,
              label: basename(paths[i] ?? 'image'),
              mediaType: img.mediaType,
              base64: img.base64,
              bytes: img.bytes,
            })
          else addNotice('warn', `skipped (not a readable image): ${paths[i]}`)
        })
        const atts = [...attachmentsRef.current, ...fresh]
        if (!text && atts.length === 0) return
        dispatchTurn(text, atts)
      })
    },
    [ctx, dispatchTurn, openResumePicker, addNotice, props.cwd],
  )

  // Prompt history recall. Invoked by MultilineInput when ↑/↓ reach the buffer
  // edge (so cursor movement within a multiline draft takes precedence).
  const historyPrev = useCallback(() => {
    const h = historyRef.current
    if (!h.length) return
    histIdxRef.current = Math.max(0, histIdxRef.current - 1)
    setInput(h[histIdxRef.current] ?? '')
  }, [])
  const historyNext = useCallback(() => {
    const h = historyRef.current
    if (!h.length) return
    histIdxRef.current = Math.min(h.length, histIdxRef.current + 1)
    setInput(histIdxRef.current >= h.length ? '' : (h[histIdxRef.current] ?? ''))
  }, [])

  // Esc → interrupt; Ctrl+V → paste image. Text editing & history live in
  // MultilineInput. Pickers / PermissionPrompt own input while up (gated below).
  const inputActive = !pending && overlay.kind === 'none'
  useInput(
    (ch, key) => {
      if (key.escape) {
        if (busyRef.current) doInterrupt()
        return
      }
      if (key.ctrl && (ch === 'v' || ch === '\x16')) doPasteImage()
    },
    { isActive: inputActive },
  )

  const repo = useMemo(() => getRepoContext(props.cwd), [props.cwd])

  const modelItems: SelectItem<string>[] = useMemo(
    () =>
      MODEL_CHOICES.map((m) => {
        const ctx = m.contextTokens >= 1_000_000 ? '1M ctx' : `${Math.round(m.contextTokens / 1000)}k ctx`
        const current = m.value === statusModel || modelLabel(statusModel) === modelLabel(m.value)
        return { value: m.value, label: m.label, hint: current ? `current · ${ctx}` : ctx }
      }),
    [statusModel],
  )

  // Static entries: a one-time welcome banner pinned at the very top, then items.
  type Entry = { _t: 'banner' } | { _t: 'item'; item: Item }
  const entries: Entry[] = useMemo(
    () => [{ _t: 'banner' as const }, ...items.map((item) => ({ _t: 'item' as const, item }))],
    [items],
  )

  return (
    <Box flexDirection="column">
      <Static items={entries}>
        {(entry, i) =>
          entry._t === 'banner' ? (
            <WelcomeBanner
              key="banner"
              width={width}
              version={props.version}
              model={modelLabel(statusModel)}
              permissionMode={MODE_TO_PERM[mode] ?? 'default'}
              cwd={props.cwd}
            />
          ) : (
            <ItemView key={entry.item.id || `e${i}`} item={entry.item} cwd={props.cwd} />
          )
        }
      </Static>

      {streaming ? <StreamingMessage text={streaming} /> : null}
      {busy ? (
        <Box marginTop={1}>
          <Spinner startedAt={turnStart} label={verbFor(activeTool)} />
        </Box>
      ) : null}

      <TodoPanel todos={todos} />

      {queue.length > 0 ? (
        <Box flexDirection="column" paddingX={1} marginTop={1}>
          <Text>{c.accentSoft(`${glyphs.pointer} queued `) + c.faint(`(${queue.length})`)}</Text>
          {queue.map((q) => (
            <Text key={q.id}>
              {c.faint('  ') +
                c.dim(q.text ? (q.text.length > 72 ? `${q.text.slice(0, 72)}${glyphs.ellipsis}` : q.text) : '(image)')}
            </Text>
          ))}
        </Box>
      ) : null}

      {pending ? (
        <PermissionPrompt toolName={pending.toolName} input={pending.input} onDecision={respondPermission} />
      ) : overlay.kind === 'model' ? (
        <Select
          title={`${glyphs.bullet} switch model`}
          items={modelItems}
          onSelect={(m) => {
            setOverlay({ kind: 'none' })
            ctx.setModel(m)
          }}
          onCancel={() => setOverlay({ kind: 'none' })}
        />
      ) : overlay.kind === 'resume' ? (
        <Select
          title={`${glyphs.bullet} resume a session`}
          items={overlay.sessions.map((s) => ({
            value: s.sessionId,
            label: (s.summary || s.firstPrompt || s.sessionId.slice(0, 8)).slice(0, 52),
            hint: new Date(s.lastModified).toLocaleDateString(),
          }))}
          onSelect={(id) => {
            setOverlay({ kind: 'none' })
            ctx.resume(id)
          }}
          onCancel={() => setOverlay({ kind: 'none' })}
        />
      ) : (
        <Box marginTop={1} flexDirection="column">
          <InputBox
            value={input}
            onChange={setInput}
            onSubmit={onSubmit}
            busy={busy}
            width={width}
            focus={inputActive}
            onHistoryUp={historyPrev}
            onHistoryDown={historyNext}
            attachments={attachments.map((a) => ({ label: a.label, mediaType: a.mediaType, bytes: a.bytes }))}
          />
        </Box>
      )}

      <Box marginTop={pending ? 1 : 0}>
        <StatusBar
          mode={mode}
          model={modelLabel(statusModel)}
          branch={repo.branch}
          lastCostUsd={lastCost}
          connected={connected}
          contextMeter={
            usage.lastContextTokens > 0
              ? formatMeter(usage.lastContextTokens, contextWindowFor(statusModel))
              : undefined
          }
        />
      </Box>
      {!connected ? (
        <Box>
          <Text>{c.warn(`${glyphs.ring} `) + c.dim(`connecting to claude ${glyphs.ellipsis}`)}</Text>
        </Box>
      ) : null}
    </Box>
  )
}
