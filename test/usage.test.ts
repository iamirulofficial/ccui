import { describe, expect, it } from 'vitest'
import {
  addUsage,
  contextWindowFor,
  emptyUsage,
  formatMeter,
  formatStats,
  formatTokens,
} from '../src/util/usage.js'

describe('addUsage', () => {
  it('accumulates tokens and cost across turns', () => {
    let u = emptyUsage()
    u = addUsage(u, { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 10 }, 0.01)
    u = addUsage(u, { input_tokens: 200, output_tokens: 80 }, 0.02)
    expect(u.inputTokens).toBe(300)
    expect(u.outputTokens).toBe(130)
    expect(u.cacheReadTokens).toBe(10)
    expect(u.turns).toBe(2)
    expect(u.costUsd).toBeCloseTo(0.03)
  })
  it('snapshots last context size including cache + output', () => {
    const u = addUsage(emptyUsage(), {
      input_tokens: 100,
      output_tokens: 50,
      cache_read_input_tokens: 1000,
      cache_creation_input_tokens: 200,
    })
    expect(u.lastContextTokens).toBe(1350)
  })
  it('tolerates missing/undefined usage', () => {
    const u = addUsage(emptyUsage(), undefined)
    expect(u.turns).toBe(1)
    expect(u.inputTokens).toBe(0)
  })
})

describe('contextWindowFor', () => {
  it('reports 1M for current Opus/Sonnet/Fable (ids and aliases)', () => {
    expect(contextWindowFor('claude-opus-4-8')).toBe(1_000_000)
    expect(contextWindowFor('opus')).toBe(1_000_000)
    expect(contextWindowFor('claude-sonnet-4-6')).toBe(1_000_000)
    expect(contextWindowFor('fable')).toBe(1_000_000)
  })
  it('reports 200k for Haiku', () => {
    expect(contextWindowFor('claude-haiku-4-5')).toBe(200_000)
    expect(contextWindowFor('haiku')).toBe(200_000)
  })
  it('defaults unknown/empty to the current-generation 1M window', () => {
    expect(contextWindowFor(undefined)).toBe(1_000_000)
    expect(contextWindowFor('default')).toBe(1_000_000)
  })
})

describe('formatTokens / formatMeter', () => {
  it('formats token counts compactly', () => {
    expect(formatTokens(980)).toBe('980')
    expect(formatTokens(12_300)).toBe('12.3k')
    expect(formatTokens(2_000_000)).toBe('2M')
    expect(formatTokens(2_500_000)).toBe('2.5M')
  })
  it('formats a meter with percentage', () => {
    expect(formatMeter(42_300, 200_000)).toBe('42.3k/200k 21%')
    expect(formatMeter(0, 0)).toBe('0/0 0%')
  })
})

describe('formatStats', () => {
  it('includes turns, tokens and cost', () => {
    const s = formatStats(addUsage(emptyUsage(), { input_tokens: 1000, output_tokens: 500 }, 0.05))
    expect(s).toMatch(/turns: 1/)
    expect(s).toMatch(/\$0.0500/)
  })
})
