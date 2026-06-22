/**
 * Minimal, fast markdown → ANSI renderer for the terminal.
 *
 * Uses marked's lexer to get a token tree, then renders tokens to ANSI with
 * chalk + cli-highlight (lazy, code blocks only). We deliberately do NOT use
 * marked-terminal — the reference renders tokens itself for tighter control,
 * and we mirror that. Output is plain string; Ink prints it via <Text>.
 */
import { highlight } from 'cli-highlight'
import { marked } from 'marked'
import { c, glyphs } from '../ui/theme.js'

type Token = { type: string; [k: string]: unknown }

const PLAIN_SAMPLE = 600
const MD_MARKERS = /[*_`#>\-\[\]]|\d+\./

/** Quick check: skip the lexer entirely for obviously-plain text. */
function looksPlain(md: string): boolean {
  return !MD_MARKERS.test(md.slice(0, PLAIN_SAMPLE))
}

function highlightCode(code: string, lang?: string): string {
  try {
    return highlight(code, { language: lang || undefined, ignoreIllegals: true })
  } catch {
    return code
  }
}

function renderInline(text: string): string {
  // marked stores inline markdown as raw text in some token types; do a light
  // pass for the common inline marks so streamed text still looks good.
  return text
    .replace(/\*\*([^*]+)\*\*/g, (_, m: string) => c.bold(m))
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, (_, m: string) => c.italic(m))
    .replace(/`([^`]+)`/g, (_, m: string) => c.accentSoft(m))
}

function renderToken(tok: Token): string {
  switch (tok.type) {
    case 'heading': {
      const depth = (tok.depth as number) ?? 1
      const text = renderInline(String(tok.text ?? ''))
      const prefix = glyphs.bullet.repeat(Math.min(depth, 3))
      return c.accentBold(`${prefix} ${text}`) + '\n'
    }
    case 'paragraph':
      return renderInline(String(tok.text ?? '')) + '\n'
    case 'text':
      return renderInline(String(tok.text ?? ''))
    case 'code': {
      const code = String(tok.text ?? '')
      const lang = tok.lang ? String(tok.lang) : undefined
      const body = highlightCode(code, lang)
      const gutter = c.dim(glyphs.bar + ' ')
      const indented = body
        .split('\n')
        .map((l) => gutter + l)
        .join('\n')
      return indented + '\n'
    }
    case 'blockquote': {
      const inner = (tok.tokens as Token[] | undefined)?.map(renderToken).join('') ?? String(tok.text ?? '')
      return inner
        .split('\n')
        .map((l) => (l ? c.dim(glyphs.bar + ' ') + l : l))
        .join('\n')
    }
    case 'list': {
      const items = (tok.items as Token[] | undefined) ?? []
      const ordered = Boolean(tok.ordered)
      return (
        items
          .map((it, i) => {
            const marker = ordered ? c.accent(`${i + 1}.`) : c.accent(glyphs.bullet)
            const text = renderInline(String(it.text ?? ''))
            return `  ${marker} ${text}`
          })
          .join('\n') + '\n'
      )
    }
    case 'hr':
      return c.dim(glyphs.h.repeat(24)) + '\n'
    case 'space':
      return '\n'
    default:
      return tok.text ? renderInline(String(tok.text)) + '\n' : ''
  }
}

export function renderMarkdown(md: string): string {
  if (!md) return ''
  if (looksPlain(md)) return c.text(md)
  let tokens: Token[]
  try {
    tokens = marked.lexer(md) as unknown as Token[]
  } catch {
    return c.text(md)
  }
  return tokens.map(renderToken).join('').replace(/\n{3,}/g, '\n\n').trimEnd()
}
