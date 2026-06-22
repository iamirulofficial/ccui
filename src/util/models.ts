/**
 * Model alias helpers. The CLI accepts short aliases (opus/sonnet/haiku/fable)
 * or full model ids; we just pass through and offer the common aliases for the
 * /model picker. The authoritative list comes from the `initialize` handshake
 * when available (see App), falling back to these.
 */
export const MODEL_ALIASES = ['opus', 'sonnet', 'haiku', 'fable'] as const
export type ModelAlias = (typeof MODEL_ALIASES)[number]

export function isKnownAlias(s: string): s is ModelAlias {
  return (MODEL_ALIASES as readonly string[]).includes(s)
}

/** Pretty short label for the status bar. */
export function modelLabel(model: string | undefined): string {
  if (!model) return 'default'
  // Turn "claude-sonnet-4-6" into "sonnet-4-6"; leave aliases alone.
  const m = model.match(/^claude-(.+)$/)
  return m?.[1] ?? model
}
