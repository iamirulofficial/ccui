/**
 * Visual design system: a coral/terracotta palette mirroring the Claude Code
 * welcome screen, plus a glyph set that degrades to pure ASCII on terminals
 * (or fonts) that can't render box-drawing / symbols — important for Termux.
 *
 * Force ASCII with CCUI_ASCII=1. Colors auto-degrade via chalk's own level
 * detection (24-bit → 256 → 16 → none), so Termux gets sane colors for free.
 */
import chalk from 'chalk'

// Brand palette (hex; chalk degrades to nearest supported).
export const COLORS = {
  accent: '#d97757', // Claude terracotta — borders, headings, prompt
  accentSoft: '#e0a589',
  text: '#e8e6e3',
  dim: '#8c8782',
  success: '#7fb685',
  error: '#e06c6c',
  warn: '#d8a657',
  tool: '#7fa8d9',
  thinking: '#a98bd0',
} as const

export const c = {
  accent: chalk.hex(COLORS.accent),
  accentBold: chalk.hex(COLORS.accent).bold,
  accentSoft: chalk.hex(COLORS.accentSoft),
  text: chalk.hex(COLORS.text),
  dim: chalk.hex(COLORS.dim),
  success: chalk.hex(COLORS.success),
  error: chalk.hex(COLORS.error),
  warn: chalk.hex(COLORS.warn),
  tool: chalk.hex(COLORS.tool),
  thinking: chalk.hex(COLORS.thinking),
  bold: chalk.bold,
  italic: chalk.italic,
  inverse: chalk.inverse,
}

function detectUnicode(): boolean {
  if (process.env.CCUI_ASCII === '1') return false
  const locale = process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || ''
  if (/UTF-?8/i.test(locale)) return true
  // Termux & most modern *nix default to UTF-8 even without LANG set.
  return process.platform !== 'win32'
}

export const UNICODE = detectUnicode()

export const glyphs = UNICODE
  ? {
      bar: '│',
      barHeavy: '┃',
      prompt: '›',
      bullet: '•',
      arrow: '→',
      chevron: '❯',
      check: '✓',
      cross: '✗',
      dot: '●',
      ring: '◌',
      tool: '⚒',
      spark: '✶',
      ellipsis: '…',
      cornerTL: '╭',
      cornerTR: '╮',
      cornerBL: '╰',
      cornerBR: '╯',
      h: '─',
      v: '│',
    }
  : {
      bar: '|',
      barHeavy: '|',
      prompt: '>',
      bullet: '*',
      arrow: '->',
      chevron: '>',
      check: 'v',
      cross: 'x',
      dot: 'o',
      ring: 'o',
      tool: '#',
      spark: '*',
      ellipsis: '...',
      cornerTL: '+',
      cornerTR: '+',
      cornerBL: '+',
      cornerBR: '+',
      h: '-',
      v: '|',
    }

export const SPINNER_FRAMES = UNICODE
  ? ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
  : ['-', '\\', '|', '/']

/** A small pixel-art mascot for the welcome banner (kept ASCII-safe-ish). */
export const MASCOT = ['  ▟██▙  ', '  █▖▗█  ', '  ▜██▛  ']
export const MASCOT_ASCII = ['  ____  ', ' |o  o| ', ' |____| ']
