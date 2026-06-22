/**
 * ANSI-aware box drawing for the welcome banner's title-in-border look.
 * Padding/truncation measure VISIBLE width (string-width) so embedded color
 * codes don't throw off alignment.
 */
import stringWidth from 'string-width'
import stripAnsi from 'strip-ansi'
import { c, glyphs } from '../ui/theme.js'

/** Pad a (possibly ANSI-colored) string to an exact visible width. */
export function padTo(s: string, width: number): string {
  const w = stringWidth(s)
  if (w === width) return s
  if (w < width) return s + ' '.repeat(width - w)
  return truncate(s, width)
}

/** Truncate to a visible width, appending an ellipsis. Drops ANSI when cutting. */
export function truncate(s: string, width: number): string {
  if (stringWidth(s) <= width) return s
  const plain = stripAnsi(s)
  if (width <= 1) return glyphs.ellipsis.slice(0, width)
  let out = ''
  let w = 0
  for (const ch of plain) {
    const cw = stringWidth(ch)
    if (w + cw > width - 1) break
    out += ch
    w += cw
  }
  return out + glyphs.ellipsis
}

export interface PanelOpts {
  title?: string
  /** Inner content width (between the side borders + 1 space pad each side). */
  innerWidth: number
  rows: string[]
}

/**
 * Draw a rounded panel with an optional title embedded in the top border:
 *   ╭─ title ───────────╮
 *   │ row...            │
 *   ╰────────────────────╯
 * All borders rendered in the accent color.
 */
export function drawPanel({ title, innerWidth, rows }: PanelOpts): string {
  const pad = innerWidth // visible chars between the "│ " and " │"
  const lineW = pad // content width inside the single-space gutters
  const top = (() => {
    if (title) {
      const label = ` ${title} `
      const labelW = stringWidth(label)
      // Total top width must equal the body width (pad + 4): corner + h + label
      // + h.repeat(remaining) + corner = 3 + labelW + remaining ⇒ remaining = pad + 1 - labelW.
      const remaining = Math.max(0, pad + 1 - labelW)
      return (
        c.accent(glyphs.cornerTL + glyphs.h) +
        c.accentBold(label) +
        c.accent(glyphs.h.repeat(remaining) + glyphs.cornerTR)
      )
    }
    return c.accent(glyphs.cornerTL + glyphs.h.repeat(pad + 2) + glyphs.cornerTR)
  })()
  const bottom = c.accent(glyphs.cornerBL + glyphs.h.repeat(pad + 2) + glyphs.cornerBR)
  const body = rows
    .map((r) => c.accent(glyphs.v) + ' ' + padTo(r, lineW) + ' ' + c.accent(glyphs.v))
    .join('\n')
  return [top, body, bottom].join('\n')
}

/** Compose two column cells into one fixed-width row (left|gap|right). */
export function twoCol(left: string, right: string, leftW: number, gap: number, rightW: number): string {
  return padTo(left, leftW) + ' '.repeat(gap) + padTo(right, rightW)
}
