/**
 * ccui entry point.
 *
 * Parses CLI args, verifies the token-only preconditions (CLAUDE_CODE_OAUTH_TOKEN
 * + a `claude` binary on PATH), then renders the Ink <App/>. All the interesting
 * behavior lives in App.tsx and claude/*; this file is just the launcher.
 */
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { render } from 'ink'
import { Command } from 'commander'
import { App, type Mode } from './App.js'
import { c, glyphs } from './ui/theme.js'
import { hasToken } from './util/redact.js'

/** Version of the claude CLI this build was developed/verified against. */
const TESTED_CLI = '2.1.185'

interface CliOptions {
  model?: string
  resume?: string
  continue?: boolean
  safe?: boolean
  cwd?: string
  bin?: string
}

function detectClaudeVersion(bin: string): string | undefined {
  try {
    const out = execFileSync(bin, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const m = out.match(/(\d+\.\d+\.\d+)/)
    return m?.[1]
  } catch {
    return undefined
  }
}

function die(msg: string): never {
  process.stderr.write(c.error(`${glyphs.cross} ${msg}\n`))
  process.exit(1)
}

function main(): void {
  const program = new Command()
  program
    .name('ccui')
    .description('Token-only interactive Claude Code wrapper — a terminal cockpit over `claude -p`.')
    .option('-m, --model <alias>', 'model alias or id (opus|sonnet|haiku|fable|<id>)')
    .option('-r, --resume <id>', 'resume a session by id')
    .option('-c, --continue', 'continue the most recent session in this directory')
    .option('--safe', 'start in safe mode (approve each tool action)')
    .option('--cwd <path>', 'working directory for the agent (default: current)')
    .option('--bin <path>', 'path to the claude binary (default: claude on PATH)')
    .allowExcessArguments(false)
    .helpOption('-h, --help', 'show help')
    .version('ccui 0.1.0', '-V, --version', 'show ccui version')

  program.parse(process.argv)
  const opts = program.opts<CliOptions>()

  const bin = opts.bin ?? 'claude'
  const cwd = opts.cwd ? resolveCwd(opts.cwd) : process.cwd()

  // ── Preconditions ───────────────────────────────────────────────────────
  if (!hasToken()) {
    die(
      'CLAUDE_CODE_OAUTH_TOKEN is not set.\n' +
        '  ccui is token-only (no browser login). Get a token with:\n' +
        `    ${c.accent('claude setup-token')}\n` +
        '  then export it:\n' +
        `    ${c.accent('export CLAUDE_CODE_OAUTH_TOKEN=…')}`,
    )
  }

  const version = detectClaudeVersion(bin)
  if (!version) {
    die(
      `could not run '${bin} --version'.\n` +
        '  Is the Claude Code CLI installed and on your PATH?\n' +
        `  Install: ${c.accent('npm i -g @anthropic-ai/claude-code')}  (or pass --bin <path>)`,
    )
  }
  if (version !== TESTED_CLI) {
    process.stderr.write(
      c.warn(
        `${glyphs.spark} note: claude ${version} detected; ccui was verified against ${TESTED_CLI}. ` +
          'If protocol parsing looks off, that mismatch is the first suspect.\n',
      ),
    )
  }

  const startMode: Mode = opts.safe ? 'safe' : 'auto'

  // Ink owns the alt screen + raw input; patchConsole keeps stray logs from
  // corrupting the live frame.
  const { waitUntilExit } = render(
    <App
      cwd={cwd}
      bin={bin}
      model={opts.model}
      version={version}
      startMode={startMode}
      resumeSessionId={opts.resume}
      continueSession={opts.continue}
    />,
    { exitOnCtrlC: true, patchConsole: true },
  )

  waitUntilExit().then(() => process.exit(0))
}

function resolveCwd(p: string): string {
  const abs = resolve(p)
  try {
    if (!statSync(abs).isDirectory()) die(`--cwd is not a directory: ${abs}`)
  } catch {
    die(`--cwd does not exist: ${abs}`)
  }
  return abs
}

main()
