import { describe, expect, it } from 'vitest'
import { verbFor } from '../src/util/toolVerbs.js'

describe('verbFor', () => {
  it('maps known tools to verbs', () => {
    expect(verbFor('Bash')).toBe('running')
    expect(verbFor('Read')).toBe('reading')
    expect(verbFor('Edit')).toBe('editing')
    expect(verbFor('MultiEdit')).toBe('editing')
    expect(verbFor('Grep')).toBe('searching')
    expect(verbFor('WebSearch')).toBe('browsing')
    expect(verbFor('Task')).toBe('delegating')
    expect(verbFor('TodoWrite')).toBe('planning')
  })
  it('says "thinking" with no active tool and "working" for unknowns', () => {
    expect(verbFor(undefined)).toBe('thinking')
    expect(verbFor('')).toBe('thinking')
    expect(verbFor('SomeFutureTool')).toBe('working')
  })
})
