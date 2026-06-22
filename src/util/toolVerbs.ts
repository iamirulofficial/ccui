/**
 * Maps the active tool to a present-continuous verb for the spinner label
 * ("running…", "editing…"). Pure + tiny so it's trivially unit-testable.
 */
export function verbFor(name?: string): string {
  switch (name) {
    case 'Bash':
      return 'running'
    case 'Read':
      return 'reading'
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit':
      return 'editing'
    case 'Grep':
    case 'Glob':
      return 'searching'
    case 'WebFetch':
    case 'WebSearch':
      return 'browsing'
    case 'Task':
      return 'delegating'
    case 'TodoWrite':
      return 'planning'
    case undefined:
    case '':
      return 'thinking'
    default:
      return 'working'
  }
}
