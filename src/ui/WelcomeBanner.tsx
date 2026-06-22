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

  const tips = [
    c.accentBold('Getting started'),
    c.dim(`${glyphs.bullet} type a task — `) + c.text('"analyze this repo"'),
    c.dim(`${glyphs.bullet} `) + c.text('/help') + c.dim(' commands  ') + c.text('/model') + c.dim(' switch model'),
    c.dim(`${glyphs.bullet} `) + c.text('/safe') + c.dim(' approve each action  ') + c.text('/sessions') + c.dim(' resume'),
    '',
    c.accentSoft(`${glyphs.spark} token-only · no browser login`),
  ]

  const modeLabel = permissionMode === 'bypassPermissions' ? 'auto' : permissionMode

  let rows: string[]
  if (inner >= 62) {
    const leftW = 26
    const gap = 3
    const rightW = inner - leftW - gap
    const left = [
      c.bold(c.text('Welcome to ') + c.accentBold('ccui')),
      '',
      c.accent(mascot[0] ?? ''),
      c.accent(mascot[1] ?? ''),
      c.accent(mascot[2] ?? ''),
      '',
      c.dim(`${model} · ${modeLabel} mode`),
      c.dim(shortCwd(cwd)),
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
      c.dim(`${model} · ${modeLabel} mode`),
      c.dim(shortCwd(cwd)),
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
