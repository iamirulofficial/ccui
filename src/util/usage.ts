/**
 * Cumulative token/cost accounting derived from the `result` events the CLI
 * emits at the end of every turn. Pure — feed it usage objects, get totals back.
 * Powers the status-bar context meter and the /cost, /stats, /context commands.
 */

export interface UsageTotals {
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheCreationTokens: number
  costUsd: number
  turns: number
  /** Approx size of the context window after the most recent turn (for the meter). */
  lastContextTokens: number
}

export function emptyUsage(): UsageTotals {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    costUsd: 0,
    turns: 0,
    lastContextTokens: 0,
  }
}

const num = (o: Record<string, unknown> | undefined, k: string): number => {
  const v = o?.[k]
  return typeof v === 'number' ? v : Number(v) || 0
}

/** Fold one turn's usage (+ optional cost) into the running totals (immutable). */
export function addUsage(
  acc: UsageTotals,
  usage: Record<string, unknown> | undefined,
  costUsd?: number,
): UsageTotals {
  const input = num(usage, 'input_tokens')
  const output = num(usage, 'output_tokens')
  const cacheRead = num(usage, 'cache_read_input_tokens')
  const cacheCreate = num(usage, 'cache_creation_input_tokens')
  return {
    inputTokens: acc.inputTokens + input,
    outputTokens: acc.outputTokens + output,
    cacheReadTokens: acc.cacheReadTokens + cacheRead,
    cacheCreationTokens: acc.cacheCreationTokens + cacheCreate,
    costUsd: acc.costUsd + (typeof costUsd === 'number' ? costUsd : 0),
    turns: acc.turns + 1,
    // Everything that was in the prompt + produced this turn ≈ window occupancy.
    lastContextTokens: input + output + cacheRead + cacheCreate,
  }
}

/**
 * Best-effort context-window size (tokens) for a model id/alias. Current Claude
 * models are 1M context (Opus 4.6/4.7/4.8, Sonnet 4.6, Fable 5); Haiku is 200k.
 * Accepts both short aliases ("opus") and full ids ("claude-opus-4-8").
 */
export function contextWindowFor(model?: string): number {
  const m = (model ?? '').toLowerCase()
  if (m.includes('haiku')) return 200_000
  if (
    m.includes('opus') ||
    m.includes('sonnet') ||
    m.includes('fable') ||
    m.includes('mythos') ||
    m.includes('1m') ||
    m.includes('[1m]')
  )
    return 1_000_000
  // Unknown / "default": ccui targets current-generation Claude, which is 1M.
  return 1_000_000
}

/** Compact token count: 980 → "980", 12_300 → "12.3k", 200_000 → "200k", 2M → "2M". */
export function formatTokens(n: number): string {
  const trim = (s: string): string => s.replace(/\.0$/, '')
  if (n < 1000) return `${n}`
  if (n < 1_000_000) return `${trim((n / 1000).toFixed(1))}k`
  return `${trim((n / 1_000_000).toFixed(1))}M`
}

/** "42.3k/200k · 21%" style meter for the status bar. */
export function formatMeter(used: number, limit: number): string {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return `${formatTokens(used)}/${formatTokens(limit)} ${pct}%`
}

/** Multi-line breakdown for the /stats command. */
export function formatStats(u: UsageTotals): string {
  return [
    `turns: ${u.turns}`,
    `input: ${formatTokens(u.inputTokens)}  output: ${formatTokens(u.outputTokens)}`,
    `cache read: ${formatTokens(u.cacheReadTokens)}  cache write: ${formatTokens(u.cacheCreationTokens)}`,
    `cost: $${u.costUsd.toFixed(4)}`,
  ].join('\n')
}
