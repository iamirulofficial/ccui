/**
 * Local, secret-free session export. ccui does NOT duplicate the full
 * transcript (the CLI already persists it) — this just writes a readable,
 * redacted markdown log on demand (/export).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { redact } from '../util/redact.js'
import type { Item } from '../ui/types.js'

function ts(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function itemToMarkdown(item: Item): string {
  switch (item.kind) {
    case 'user': {
      const imgs = item.attachments?.length
        ? ` _[${item.attachments.map((a) => a.label).join(', ')}]_`
        : ''
      return `\n### › ${redact(item.text)}${imgs}\n`
    }
    case 'assistant':
      return `\n${redact(item.text)}\n`
    case 'thinking':
      return `\n> _thinking:_ ${redact(item.text.replace(/\n/g, ' '))}\n`
    case 'tool': {
      const args = redact(JSON.stringify(item.input))
      const res = item.result ? `\n\n\`\`\`\n${redact(item.result.text).slice(0, 2000)}\n\`\`\`` : ''
      return `\n- **${item.name}** \`${args.slice(0, 200)}\`${res}\n`
    }
    case 'result':
      return `\n_${item.subtype} · ${item.durationMs ? (item.durationMs / 1000).toFixed(1) + 's' : ''} ${item.costUsd != null ? '· $' + item.costUsd.toFixed(4) : ''}_\n`
    case 'notice':
      return `\n_(${item.level}) ${redact(item.text)}_\n`
    default:
      return ''
  }
}

export function exportTranscript(
  cwd: string,
  items: Item[],
  meta: { sessionId?: string; model?: string },
): string {
  const dir = join(cwd, '.ccui', 'exports')
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${ts()}.md`)
  const header = [
    `# ccui session export`,
    ``,
    `- session: \`${meta.sessionId ?? 'n/a'}\``,
    `- model: ${meta.model ?? 'default'}`,
    `- exported: ${new Date().toISOString()}`,
    ``,
    `---`,
  ].join('\n')
  writeFileSync(path, header + '\n' + items.map(itemToMarkdown).join(''), 'utf8')
  return path
}
