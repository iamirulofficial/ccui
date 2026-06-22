import { Text } from 'ink'
import type React from 'react'
import { useEffect, useState } from 'react'
import { SPINNER_FRAMES, c, glyphs } from './theme.js'

export interface SpinnerProps {
  label?: string
  /** epoch ms when the current turn started, for elapsed display */
  startedAt: number
  /** running token count if known */
  tokens?: number
}

/**
 * Animation-isolated spinner: ALL time-derived state lives here behind a single
 * interval, so the parent doesn't re-render on every frame.
 */
export function Spinner({ label = 'working', startedAt, tokens }: SpinnerProps): React.ReactElement {
  const [frame, setFrame] = useState(0)
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => {
      setFrame((f) => (f + 1) % SPINNER_FRAMES.length)
      setTick((t) => t + 1)
    }, 90)
    return () => clearInterval(id)
  }, [])

  const elapsed = Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
  const spin = SPINNER_FRAMES[frame] ?? glyphs.dot
  const parts = [c.accent(spin), c.dim(label + glyphs.ellipsis), c.dim(`${elapsed}s`)]
  if (typeof tokens === 'number' && tokens > 0) parts.push(c.dim(`${glyphs.bullet} ${tokens} tok`))
  parts.push(c.dim(`${glyphs.bullet} esc to interrupt`))
  return <Text>{parts.join(' ')}</Text>
}
