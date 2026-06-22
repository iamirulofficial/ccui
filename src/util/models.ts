/**
 * Model alias helpers. The CLI accepts short aliases (opus/sonnet/haiku/fable)
 * or full model ids; we pass them through and offer the common set in the
 * /model picker. Context windows: current Claude models are 1M except Haiku
 * (200k). Keep labels in sync with the claude-api skill's model catalog.
 */
export const MODEL_ALIASES = ['opus', 'sonnet', 'haiku', 'fable'] as const
export type ModelAlias = (typeof MODEL_ALIASES)[number]

export interface ModelChoice {
  /** Value sent to the CLI (alias or full id). */
  value: string
  /** Friendly label for the picker. */
  label: string
  /** Context window in tokens, for the picker hint. */
  contextTokens: number
}

/** Models offered in the /model picker (aliases resolve to the latest of each). */
export const MODEL_CHOICES: ModelChoice[] = [
  { value: 'opus', label: 'Opus 4.8  (latest opus)', contextTokens: 1_000_000 },
  { value: 'sonnet', label: 'Sonnet 4.6  (latest sonnet)', contextTokens: 1_000_000 },
  { value: 'haiku', label: 'Haiku 4.5  (fastest)', contextTokens: 200_000 },
  { value: 'fable', label: 'Fable 5  (most capable)', contextTokens: 1_000_000 },
  { value: 'claude-opus-4-7', label: 'Opus 4.7', contextTokens: 1_000_000 },
  { value: 'claude-opus-4-6', label: 'Opus 4.6', contextTokens: 1_000_000 },
  { value: 'claude-sonnet-4-5', label: 'Sonnet 4.5', contextTokens: 1_000_000 },
]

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
