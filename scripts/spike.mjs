#!/usr/bin/env node
/**
 * Milestone-1 protocol spike (de-risk before trusting protocol.ts).
 *
 * Spawns ONE persistent `claude -p` with the stream-json transport, sends a
 * single user turn, and pretty-prints every stdout line it parses. Its job is to
 * confirm — against the REAL binary, with a real token — the unknowns the plan
 * flags as risky, and to capture fixtures.
 *
 *   CLAUDE_CODE_OAUTH_TOKEN=… node scripts/spike.mjs ["your prompt"]
 *
 * What to watch for / copy into test fixtures:
 *   • a real `system` subtype:init line  → exact field names + casing
 *   • streamed `stream_event` text deltas (needs --include-partial-messages)
 *   • `assistant` blocks (text / tool_use) and whether stop_reason is null
 *   • `user` tool_result lines (string vs content-block array)
 *   • the final `result` line → usage.* field names, total_cost_usd vs costUSD
 *   • any `control_request` (initialize / can_use_tool) — do they appear in -p?
 *
 * Flags: --mode <bypassPermissions|default|acceptEdits|plan>  --model <alias>
 *        --raw (dump raw lines instead of the summarized view)
 */
import { spawn } from 'node:child_process'
import process from 'node:process'

const args = process.argv.slice(2)
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`)
  return i !== -1 && args[i + 1] ? args[i + 1] : def
}
const raw = args.includes('--raw')
const mode = flag('mode', 'bypassPermissions')
const model = flag('model', undefined)
const prompt =
  args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--mode' && args[i - 1] !== '--model') ??
  'In one sentence, what directory are you in? Then list the files here.'

if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
  console.error('✗ CLAUDE_CODE_OAUTH_TOKEN is not set. Run `claude setup-token` first.')
  process.exit(1)
}

const cliArgs = [
  '-p',
  '--input-format', 'stream-json',
  '--output-format', 'stream-json',
  '--include-partial-messages',
  '--verbose',
  '--permission-mode', mode,
]
if (model) cliArgs.push('--model', model)

console.error(`\x1b[2m› spawning: claude ${cliArgs.join(' ')}\x1b[0m`)
console.error(`\x1b[2m› prompt: ${prompt}\x1b[0m\n`)

const child = spawn('claude', cliArgs, { stdio: ['pipe', 'pipe', 'pipe'], env: process.env })

let buf = ''
let sawResult = false
const seenTypes = new Set()

child.stdout.setEncoding('utf8')
child.stdout.on('data', (chunk) => {
  buf += chunk
  let idx
  while ((idx = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, idx)
    buf = buf.slice(idx + 1)
    handleLine(line)
  }
})
child.stderr.setEncoding('utf8')
child.stderr.on('data', (d) => process.stderr.write(`\x1b[31m[stderr] ${d}\x1b[0m`))
child.on('exit', (code, signal) => {
  console.error(`\n\x1b[2m› exited code=${code} signal=${signal}\x1b[0m`)
  console.error(`\x1b[2m› message types seen: ${[...seenTypes].join(', ')}\x1b[0m`)
  process.exit(code ?? 0)
})

function handleLine(line) {
  if (!line.trim()) return
  if (raw) {
    console.log(line)
    return
  }
  let msg
  try {
    msg = JSON.parse(line)
  } catch {
    console.log(`\x1b[33m[unparsed]\x1b[0m ${line}`)
    return
  }
  seenTypes.add(msg.type + (msg.subtype ? `:${msg.subtype}` : ''))
  switch (msg.type) {
    case 'system':
      console.log(`\x1b[36m■ system:${msg.subtype}\x1b[0m`, JSON.stringify(msg, null, 2))
      break
    case 'stream_event': {
      const d = msg.event?.delta
      if (d?.text) process.stdout.write(`\x1b[32m${d.text}\x1b[0m`)
      else console.log(`\x1b[2m· stream_event ${msg.event?.type}\x1b[0m`)
      break
    }
    case 'assistant':
      console.log('\n\x1b[35m▸ assistant\x1b[0m', summarizeContent(msg.message?.content), `stop=${msg.message?.stop_reason}`)
      break
    case 'user':
      console.log('\x1b[34m◂ user(tool_result)\x1b[0m', summarizeContent(msg.message?.content))
      break
    case 'result':
      sawResult = true
      console.log('\n\x1b[36m● result\x1b[0m', JSON.stringify({ subtype: msg.subtype, is_error: msg.is_error, duration_ms: msg.duration_ms, num_turns: msg.num_turns, total_cost_usd: msg.total_cost_usd, usage: msg.usage }, null, 2))
      // One turn only: close stdin (EOF) so the CLI shuts down gracefully.
      child.stdin.end()
      break
    case 'control_request':
      console.log('\x1b[33m⟳ control_request\x1b[0m', JSON.stringify(msg.request, null, 2))
      break
    case 'control_response':
      console.log('\x1b[33m⟲ control_response\x1b[0m', JSON.stringify(msg.response, null, 2))
      break
    default:
      console.log(`\x1b[2m? ${msg.type}\x1b[0m`, JSON.stringify(msg).slice(0, 200))
  }
}

function summarizeContent(content) {
  if (typeof content === 'string') return JSON.stringify(content.slice(0, 120))
  if (!Array.isArray(content)) return '(none)'
  return content
    .map((b) => {
      if (b.type === 'text') return `text(${b.text.length}c)`
      if (b.type === 'tool_use') return `tool_use(${b.name})`
      if (b.type === 'tool_result') return `tool_result(${typeof b.content})`
      if (b.type === 'thinking') return 'thinking'
      return b.type
    })
    .join(', ')
}

// Send exactly one user turn, then wait for `result` before EOF (above).
const turn = { type: 'user', session_id: '', message: { role: 'user', content: prompt }, parent_tool_use_id: null }
child.stdin.write(JSON.stringify(turn) + '\n')

// Safety net: if no result after 90s, give up so the spike never hangs CI.
setTimeout(() => {
  if (!sawResult) {
    console.error('\n\x1b[31m✗ no result after 90s — closing stdin\x1b[0m')
    child.stdin.end()
  }
}, 90_000).unref()
