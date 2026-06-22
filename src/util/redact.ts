/**
 * Secret masking. Applied to EVERYTHING that gets logged or exported.
 * The OAuth token is never printed, stored, or written to disk by ccui.
 */

const PATTERNS: Array<[RegExp, string]> = [
  // Anthropic keys / OAuth tokens
  [/sk-ant-[A-Za-z0-9_-]{6,}/g, 'sk-ant-***'],
  [/\b[A-Za-z0-9_-]*oauth[A-Za-z0-9_-]*\b/gi, '***oauth***'],
  // Bearer headers
  [/Bearer\s+[A-Za-z0-9._-]{6,}/g, 'Bearer ***'],
]

export function redact(input: string): string {
  let out = input
  for (const [re, repl] of PATTERNS) out = out.replace(re, repl)
  // Also scrub the live token value verbatim, if present in env.
  const tok = process.env.CLAUDE_CODE_OAUTH_TOKEN
  if (tok && tok.length >= 6) out = out.split(tok).join('***token***')
  return out
}

/** True if the OAuth token is available in the environment. */
export function hasToken(): boolean {
  return Boolean(process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim())
}
