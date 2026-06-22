/**
 * Slash-command registry + dispatcher. The App implements CommandContext;
 * commands just parse args and call into it. Returns true if the input was a
 * recognized command (so the App knows not to send it as a prompt).
 */
import { glyphs } from '../ui/theme.js'

export interface CommandContext {
  notice(level: 'info' | 'warn' | 'error', text: string): void
  help(): void
  clear(): void
  exit(): void
  setModel(model: string): void
  setMode(mode: 'auto' | 'safe' | 'plan' | 'edits'): void
  listSessions(): void
  resume(id?: string): void
  newSession(): void
  diff(full: boolean): void
  status(): void
  interrupt(): void
  exportSession(): void
  pasteImage(): void
  attachImage(path: string): void
  cost(): void
  stats(): void
  context(): void
  copyLast(): void
}

export interface CommandSpec {
  name: string
  aliases?: string[]
  usage?: string
  desc: string
  run: (args: string[], ctx: CommandContext) => void
}

export const COMMANDS: CommandSpec[] = [
  { name: 'help', aliases: ['?'], desc: 'show this help', run: (_a, c) => c.help() },
  { name: 'exit', aliases: ['quit', 'q'], desc: 'quit ccui', run: (_a, c) => c.exit() },
  { name: 'clear', desc: 'clear the scrollback', run: (_a, c) => c.clear() },
  {
    name: 'model',
    usage: '/model <opus|sonnet|haiku|fable|id>',
    desc: 'switch model for the next turn',
    run: (a, c) => (a[0] ? c.setModel(a[0]) : c.notice('warn', 'usage: /model <alias|id>')),
  },
  { name: 'sessions', aliases: ['ls'], desc: 'list resumable sessions for this dir', run: (_a, c) => c.listSessions() },
  {
    name: 'resume',
    usage: '/resume [sessionId]',
    desc: 'resume a session (omit id to pick the latest)',
    run: (a, c) => c.resume(a[0]),
  },
  { name: 'new', desc: 'start a fresh session', run: (_a, c) => c.newSession() },
  { name: 'diff', usage: '/diff [full]', desc: 'show git diff (stat, or full)', run: (a, c) => c.diff(a[0] === 'full') },
  { name: 'status', desc: 'show session + repo status', run: (_a, c) => c.status() },
  { name: 'safe', desc: 'require approval before each tool action', run: (_a, c) => c.setMode('safe') },
  { name: 'auto', desc: 'autonomous mode (no approval prompts)', run: (_a, c) => c.setMode('auto') },
  { name: 'interrupt', aliases: ['stop'], desc: 'stop the current turn', run: (_a, c) => c.interrupt() },
  { name: 'export', desc: 'write a redacted markdown transcript', run: (_a, c) => c.exportSession() },
  { name: 'cost', desc: 'show cumulative cost for this session', run: (_a, c) => c.cost() },
  { name: 'stats', desc: 'show token usage breakdown', run: (_a, c) => c.stats() },
  { name: 'context', desc: 'show context-window usage', run: (_a, c) => c.context() },
  { name: 'copy', aliases: ['yank'], desc: "copy the last assistant reply to the clipboard", run: (_a, c) => c.copyLast() },
  {
    name: 'paste',
    aliases: ['image', 'img'],
    desc: 'attach an image from the clipboard (⌃V also works)',
    run: (_a, c) => c.pasteImage(),
  },
  {
    name: 'attach',
    usage: '/attach <path>',
    desc: 'attach an image file by path',
    run: (a, c) => (a[0] ? c.attachImage(a.join(' ')) : c.notice('warn', 'usage: /attach <path>')),
  },
]

const BY_NAME = new Map<string, CommandSpec>()
for (const cmd of COMMANDS) {
  BY_NAME.set(cmd.name, cmd)
  for (const a of cmd.aliases ?? []) BY_NAME.set(a, cmd)
}

export function isSlash(input: string): boolean {
  return input.trimStart().startsWith('/')
}

export function dispatch(input: string, ctx: CommandContext): boolean {
  const trimmed = input.trim().slice(1)
  const [name, ...args] = trimmed.split(/\s+/)
  if (!name) return false
  const cmd = BY_NAME.get(name.toLowerCase())
  if (!cmd) {
    ctx.notice('warn', `unknown command: /${name} ${glyphs.bullet} try /help`)
    return true
  }
  cmd.run(args, ctx)
  return true
}

export function helpText(): string {
  const lines = COMMANDS.map((c) => {
    const label = c.usage ?? `/${c.name}`
    return `  ${label.padEnd(28)} ${c.desc}`
  })
  return ['Commands:', ...lines].join('\n')
}
