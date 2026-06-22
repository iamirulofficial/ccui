# ccui

**A token-only, interactive terminal cockpit for Claude Code.** No browser login — just
a `CLAUDE_CODE_OAUTH_TOKEN` and the `claude` CLI on your PATH.

`ccui` is a thin [Ink](https://github.com/vadimdemedes/ink) TUI over `claude -p`'s
streaming JSON protocol. It spawns **one** long-lived `claude` process per session, writes
your turns to its stdin as NDJSON, and renders the event stream — live-typing text, thinking
summaries, tool traces, and per-turn cost — as a polished REPL. The real Claude Code agent
(with all its tools) does the work; `ccui` renders it and drives it.

```
cd my-repo && ccui
```

## Why

`claude -p "…"` works headlessly with just a token, but plain interactive `claude` still
prompts for a browser login on some machines (e.g. Mac → Linux/Termux). `ccui` gives you the
interactive experience over the token-only path: streaming output, visible plans, tool cards,
model switching, native session resume, and post-turn diffs — with zero browser login.

## Install (run `ccui` from any repo)

`ccui` is a global CLI — install it once and the `ccui` command works in **any
directory**. The `bin` (`ccui` → `dist/cli.js`) only exists after a build, so
build *before* linking:

```bash
cd /path/to/ccui
npm install      # install deps
npm run build    # bundle to dist/cli.js  (required before linking)
npm link         # symlink `ccui` onto your PATH, globally
```

After `npm link`, `which ccui` resolves and you can `cd` into any project and run
`ccui`. (Re-run `npm run build` after pulling changes; the symlink keeps pointing
at `dist/cli.js`.) To remove it later: `npm unlink -g ccui`.

> Prefer a one-shot global install instead of a dev symlink? `npm run build &&
> npm install -g .` from the repo does the same thing.

### Put the token in your environment

`ccui` is token-only and reads `CLAUDE_CODE_OAUTH_TOKEN` from the environment, so
**persist it in your shell profile** — then it's available in every repo without
re-exporting:

```bash
claude setup-token                                   # get a token once
echo 'export CLAUDE_CODE_OAUTH_TOKEN=…' >> ~/.bashrc  # or ~/.zshrc / fish config
# reload: source ~/.bashrc   (new terminals pick it up automatically)
```

`claude` must also be on your PATH (`ccui` drives it). Verify the whole setup from
an unrelated directory:

```bash
cd ~/some/other/repo && ccui --version
```

## Usage

```bash
ccui                       # interactive session in the current directory
ccui --model sonnet        # pick a model up front
ccui --safe                # start in approval mode (ask before each tool action)
ccui --resume <id>         # resume a saved session by id
ccui --continue            # continue the most recent session in this dir
ccui --cwd ../other-repo   # run the agent against another directory
ccui --bin /path/to/claude # use a specific claude binary
```

Type a task and press **enter**. Free text is sent to the agent; anything starting with `/`
is a command.

### Slash commands

| Command | What it does |
|---|---|
| `/help` | list commands |
| `/model [alias]` | switch model; arg-less opens a picker (`opus`/`sonnet`/`haiku`/`fable`) |
| `/sessions` | list resumable sessions for this directory |
| `/resume [id]` | resume a session; arg-less opens a picker |
| `/new` | start a fresh session |
| `/paste` | attach an image from the clipboard (alias `/image`; **Ctrl+V** also works) |
| `/attach <path>` | attach an image file by path |
| `/diff [full]` | show `git diff --stat` (or the full diff), colorized |
| `/status` | model · mode · branch · session · cwd |
| `/safe` · `/auto` | toggle interactive approval vs. autonomous mode |
| `/interrupt` | stop the current turn (or press **Esc**) |
| `/export` | write a **redacted** markdown transcript to `.ccui/exports/` |
| `/clear` | clear the scrollback |
| `/exit` | quit |

**Keys:** Esc interrupts a running turn · ↑/↓ recall prompt history · **Ctrl+V** pastes a
clipboard image · Ctrl+C exits.

### Images & screenshots

Send screenshots to the agent just like in Claude Code:

- **Paste from clipboard** — press **Ctrl+V** (or `/paste`) to grab a screenshot from the
  system clipboard. Staged images show as chips above the input and are sent with your next
  message.
- **Drag or paste a file path** — type/paste a path ending in `.png` / `.jpg` / `.gif` /
  `.webp` (e.g. drag an image into the terminal); ccui pulls it out of your prompt, attaches
  it, and sends the rest as text.
- **By path** — `/attach ./mockup.png`.

Images are sent as base64 `image` content blocks on the user turn. Clipboard reads use the
platform's native tools — `osascript` (macOS), `xclip`/`wl-paste` (Linux X11/Wayland), or
`Get-Clipboard` (Windows); on Linux install **xclip** (X11) or **wl-clipboard** (Wayland).
Images larger than ~3.75 MB are rejected (no resize step) to stay under the API limit.

## Modes

- **auto** (default) — `--permission-mode bypassPermissions`. Fully autonomous; the agent
  edits files and runs commands without asking. A colorized `git diff` is one `/diff` away.
- **safe** — `--permission-mode default`. The CLI asks before each tool action via the control
  channel; `ccui` shows an inline approve/deny prompt.

## How it works

```
keystrokes ─► Ink <App> ─► commands/registry (slash?)
                              │ no → ClaudeProcess.writeUserTurn(text)
                              ▼
                  persistent `claude -p` (stdin NDJSON)
                              │ stdout NDJSON
                  claude/events (parse + normalize) ─► React state ─► <ItemView>/<StatusBar>
                  claude/controlChannel ◄─► control_request/response (set_model, interrupt, can_use_tool)
```

One `ccui` session = one persistent child process = one Claude Code conversation. `ccui` never
reconstructs history — the CLI persists transcripts at
`~/.claude/projects/<sanitized-cwd>/<session-id>.jsonl`, and resume/continue use the CLI's own
`--resume`/`--continue` (paths are never hand-resolved).

### Source map

| Path | Responsibility |
|---|---|
| `src/cli.tsx` | entry: arg parsing, token + CLI-version preflight, renders `<App/>` |
| `src/App.tsx` | Ink root: process lifecycle, event reducer, commands, overlays |
| `src/claude/protocol.ts` | wire types + (de)serialization for the stream-json + control protocol |
| `src/claude/process.ts` | spawns & owns the persistent `claude -p`; NDJSON stdin/stdout |
| `src/claude/events.ts` | normalizes raw messages → typed `AppEvent`s (dedupe, deltas, tool pairing) |
| `src/claude/controlChannel.ts` | outgoing control requests + `request_id` correlation |
| `src/commands/registry.ts` | slash-command dispatch table |
| `src/ui/*` | Message, ToolCard, StatusBar, Spinner, Diff, Select, PermissionPrompt, WelcomeBanner |
| `src/session/*` | transcript listing (`/sessions`) + redacted markdown export (`/export`) |
| `src/util/redact.ts` | masks the token / `sk-ant-*` / `Bearer` from every log & export |
| `src/util/clipboard.ts` | clipboard/image-file reader (osascript/xclip/wl-paste/powershell) → base64 |
| `scripts/spike.mjs` | protocol spike — confirms the CLI's behavior against a real token |

## Safety

- The OAuth token is read only from `CLAUDE_CODE_OAUTH_TOKEN` and is **never** printed, stored,
  or written to disk. `util/redact.ts` scrubs it (and `sk-ant-*` / `Bearer …`) from every log and
  export.
- If a stdout line fails to parse, it's surfaced verbatim rather than crashing — a guard against
  CLI format drift.

## Development

```bash
npm run dev        # run from source with tsx
npm test           # vitest unit tests (no token needed)
npm run typecheck  # tsc --noEmit
npm run spike      # CLAUDE_CODE_OAUTH_TOKEN=… npm run spike -- "your prompt"
```

The spike (`scripts/spike.mjs`) is the de-risking tool: it spawns the persistent `claude -p`,
sends one turn, and pretty-prints every parsed line so you can confirm protocol field names and
capture test fixtures against your installed CLI version.

## Compatibility

Developed and verified against **claude CLI v2.1.185**. `ccui` prints a warning if it detects a
different version, isolates all CLI-format knowledge in `protocol.ts` / `process.ts`, and
defensively ignores unknown message types — but a large version jump is the first suspect if
parsing looks off.

## License

MIT
