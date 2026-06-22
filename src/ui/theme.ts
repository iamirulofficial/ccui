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
  ink: '#241f1c', // near-black warm — text sitting on an accent fill (pills)
  text: '#e8e6e3',
  dim: '#8c8782',
  faint: '#5b5854', // hairlines / separators — quieter than dim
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
  faint: chalk.hex(COLORS.faint),
  success: chalk.hex(COLORS.success),
  error: chalk.hex(COLORS.error),
  warn: chalk.hex(COLORS.warn),
  tool: chalk.hex(COLORS.tool),
  thinking: chalk.hex(COLORS.thinking),
  bold: chalk.bold,
  italic: chalk.italic,
  inverse: chalk.inverse,
  /** A filled "pill" badge: dark ink text on an accent background. */
  pill: chalk.bgHex(COLORS.accent).hex(COLORS.ink).bold,
  pillSoft: chalk.bgHex(COLORS.faint).hex(COLORS.text),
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
      image: '🖼',
      spark: '✶',
      sparkle: '✦',
      ellipsis: '…',
      mdot: '·',
      pointer: '▸',
      cornerTL: '╭',
      cornerTR: '╮',
      cornerBL: '╰',
      cornerBR: '╯',
      h: '─',
      v: '│',
      info: 'ℹ',
      warnSign: '▲',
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
      image: '[img]',
      spark: '*',
      sparkle: '*',
      ellipsis: '...',
      mdot: '.',
      pointer: '>',
      cornerTL: '+',
      cornerTR: '+',
      cornerBL: '+',
      cornerBR: '+',
      h: '-',
      v: '|',
      info: 'i',
      warnSign: '!',
    }

export const SPINNER_FRAMES = UNICODE
  ? ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
  : ['-', '\\', '|', '/']

/** A small, tidy mascot for the welcome banner — a friendly terminal face. */
export const MASCOT = ['╭──────╮', '│ ◠  ◠ │', '╰──┬───╯']
export const MASCOT_ASCII = [' .----. ', ' | oo | ', " '--+--' "]
