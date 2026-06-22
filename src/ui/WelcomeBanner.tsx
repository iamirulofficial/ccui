import { Box, Text } from 'ink'
import type React from 'react'
import { drawPanel, twoCol } from '../util/box.js'
import { MASCOT, MASCOT_ASCII } from './theme.js'
import { UNICODE, c, glyphs } from './theme.js'

export interface WelcomeBannerProps {
  width: number
  version?: string
  model: string
  permissionMode: string
  cwd: string
}

function shortCwd(cwd: string): string {
  const home = process.env.HOME
  if (home && cwd.startsWith(home)) return '~' + cwd.slice(home.length)
  return cwd
}

export function WelcomeBanner({ width, version, model, permissionMode, cwd }: WelcomeBannerProps): React.ReactElement {
  const inner = Math.max(30, Math.min(width - 4, 96))
  const mascot = UNICODE ? MASCOT : MASCOT_ASCII

  const cmd = (s: string): string => c.accent(s)
  const arrow = c.faint(`${glyphs.pointer} `)
  const tips = [
    c.accentBold('Getting started'),
    arrow + c.dim('type a task   ') + c.text('"analyze this repo"'),
    arrow + cmd('/help') + c.dim(' commands') + c.faint('    ') + cmd('/model') + c.dim(' switch model'),
    arrow + cmd('/safe') + c.dim(' step through') + c.faint('   ') + cmd('/sessions') + c.dim(' resume'),
    '',
    c.accentSoft(`${glyphs.spark} token-only`) + c.faint(`   ${glyphs.mdot}   `) + c.dim('no browser login'),
  ]

  const modeLabel = permissionMode === 'bypassPermissions' ? 'auto' : permissionMode

  let rows: string[]
  if (inner >= 62) {
    const leftW = 26
    const gap = 3
    const rightW = inner - leftW - gap
    const left = [
      c.bold(c.text('Welcome to ') + c.accentBold('ccui')),
      c.faint('terminal cockpit for claude'),
      '',
      c.accentSoft(mascot[0] ?? ''),
      c.accentSoft(mascot[1] ?? ''),
      c.accentSoft(mascot[2] ?? ''),
      '',
      c.accentSoft(`${glyphs.sparkle} `) + c.text(model) + c.faint(`  ${glyphs.mdot}  `) + c.text(`${modeLabel} mode`),
      c.faint(shortCwd(cwd)),
    ]
    const n = Math.max(left.length, tips.length)
    rows = []
    for (let i = 0; i < n; i++) {
      rows.push(twoCol(left[i] ?? '', tips[i] ?? '', leftW, gap, rightW))
    }
  } else {
    // Narrow (Termux): stack single column.
    rows = [
      c.bold(c.text('Welcome to ') + c.accentBold('ccui')),
      c.faint('terminal cockpit for claude'),
      c.accentSoft(`${glyphs.sparkle} `) + c.text(model) + c.faint(`  ${glyphs.mdot}  `) + c.text(`${modeLabel} mode`),
      c.faint(shortCwd(cwd)),
      '',
      ...tips,
    ]
  }

  const title = `ccui${version ? '  claude ' + version : ''}`
  return (
    <Box flexDirection="column">
      <Text>{drawPanel({ title, innerWidth: inner, rows })}</Text>
    </Box>
  )
}
