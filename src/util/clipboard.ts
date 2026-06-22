/**
 * Reads images into the chat: from the system clipboard (a pasted screenshot)
 * or from a pasted/dragged image file path. Dependency-free — shells out to the
 * platform's native clipboard tools and reads the bytes ourselves.
 *
 * Approach mirrors Claude Code's own image paste:
 *  - macOS:   osascript (NSPasteboard «class PNGf»)
 *  - Linux:   xclip / wl-paste (X11 / Wayland)
 *  - Windows: powershell Get-Clipboard -Format Image
 *
 * Each path saves the clipboard image to a temp PNG, then we read + base64 it.
 * Everything degrades gracefully: a missing tool / empty clipboard returns null
 * rather than throwing, so the UI can show a friendly "no image" notice.
 */
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, isAbsolute, join, resolve } from 'node:path'
import { promisify } from 'node:util'

const pExecFile = promisify(execFile)

/** Anthropic accepts png/jpeg/gif/webp; everything else is rejected upstream. */
export type ImageMediaType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'

export interface ClipboardImage {
  base64: string
  mediaType: ImageMediaType
  bytes: number
}

/**
 * Hard ceiling on a single image. The Anthropic API rejects images whose base64
 * payload exceeds ~5MB; base64 inflates by ~4/3, so cap raw bytes at 3.75MB. We
 * have no image library to downsample, so an oversized image is rejected with a
 * clear message rather than silently failing mid-turn.
 */
export const MAX_IMAGE_BYTES = 3_750_000

const IMAGE_EXTENSION_RE = /\.(png|jpe?g|gif|webp)$/i

/** Map a file extension or magic bytes to an Anthropic media type. */
export function detectMediaType(buf: Buffer, ext?: string): ImageMediaType | null {
  // Magic bytes win — the extension can lie.
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
    return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  )
    return 'image/webp'
  // Fall back to the extension when magic bytes are inconclusive.
  switch ((ext ?? '').toLowerCase().replace(/^\./, '')) {
    case 'png':
      return 'image/png'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'gif':
      return 'image/gif'
    case 'webp':
      return 'image/webp'
    default:
      return null
  }
}

/** Strip surrounding quotes a terminal adds when you drag a file in. */
function unquote(text: string): string {
  const t = text.trim()
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
    return t.slice(1, -1)
  return t
}

/** Drop the shell-escape backslashes terminals insert for spaces/parens. */
function stripEscapes(p: string): string {
  if (process.platform === 'win32') return p
  return p.replace(/\\(.)/g, '$1')
}

/** Normalize a pasted token to a candidate filesystem path. */
export function cleanImagePath(text: string): string {
  return stripEscapes(unquote(text))
}

/** True if the text looks like a path to a supported image file. */
export function isImageFilePath(text: string): boolean {
  return IMAGE_EXTENSION_RE.test(cleanImagePath(text))
}

// A run of non-whitespace (allowing shell-escaped spaces `\ `) ending in a
// supported image extension. Captures both pure-path pastes (drag & drop) and
// a path embedded in a sentence ("look at this /tmp/a.png and explain").
const IMAGE_TOKEN_RE = /(?:\\ |\S)+\.(?:png|jpe?g|gif|webp)\b/gi

/**
 * Pull image-file-path tokens out of a pasted string, returning the cleaned
 * paths plus the leftover (non-image) text with surrounding whitespace tidied.
 */
export function extractImagePaths(text: string): { paths: string[]; rest: string } {
  const paths: string[] = []
  const rest = text
    .replace(IMAGE_TOKEN_RE, (match) => {
      paths.push(cleanImagePath(match))
      return ''
    })
    .replace(/\s+/g, ' ')
    .trim()
  return { paths, rest }
}

/** Read an image file from disk into a base64 attachment. */
export function readImageFile(path: string, cwd?: string): ClipboardImage | null {
  const abs = isAbsolute(path) ? path : resolve(cwd ?? process.cwd(), path)
  let buf: Buffer
  try {
    if (statSync(abs).size > MAX_IMAGE_BYTES) return null
    buf = readFileSync(abs)
  } catch {
    return null
  }
  if (buf.length === 0) return null
  const mediaType = detectMediaType(buf, extname(abs))
  if (!mediaType) return null
  return { base64: buf.toString('base64'), mediaType, bytes: buf.length }
}

/** Platform command to read the clipboard's *text* (used to recover file paths). */
function clipboardTextCommand(): [string, string[]] | null {
  switch (process.platform) {
    case 'darwin':
      return ['pbpaste', []]
    case 'linux':
      // X11 first, then Wayland. Each prints clipboard text to stdout.
      return ['sh', ['-c', 'xclip -selection clipboard -o 2>/dev/null || wl-paste --no-newline 2>/dev/null']]
    case 'win32':
      return ['powershell', ['-NoProfile', '-Command', 'Get-Clipboard']]
    default:
      return null
  }
}

/**
 * Read the clipboard's text content, if any. When you copy an image *file* (not a
 * screenshot) the clipboard often also carries its path as text — VS Code's
 * terminal pastes only the basename, so we use this to recover the full path.
 * Never throws; returns null when there's no text or the tool is missing.
 */
export async function getClipboardText(): Promise<string | null> {
  const cmd = clipboardTextCommand()
  if (!cmd) return null
  try {
    const { stdout } = await pExecFile(cmd[0], cmd[1], { timeout: 5_000, maxBuffer: 1024 * 1024 })
    const t = stdout.trim()
    return t || null
  } catch {
    return null
  }
}

/**
 * Resolve a pasted token to an image, mirroring how the reference agent handles
 * VS Code: try the token as a path directly; if that fails and it's not
 * absolute, fall back to the clipboard's file path when the basenames match.
 * (VS Code pastes only the basename when you Cmd/Ctrl+V an image file.)
 */
export async function readImageFromToken(
  token: string,
  cwd?: string,
): Promise<ClipboardImage | null> {
  const path = cleanImagePath(token)
  const direct = readImageFile(path, cwd)
  if (direct) return direct
  if (isAbsolute(path)) return null
  const clip = await getClipboardText()
  if (clip && basename(clip) === basename(path)) return readImageFile(clip, cwd)
  return null
}

/** Platform-specific clipboard probe + save commands. */
function clipboardCommands(pngPath: string): {
  // [cmd, args] pairs; first success wins for save.
  save: Array<[string, string[]]>
} | null {
  switch (process.platform) {
    case 'darwin':
      return {
        save: [
          [
            'osascript',
            [
              '-e',
              'set png_data to (the clipboard as «class PNGf»)',
              '-e',
              `set fp to open for access POSIX file "${pngPath}" with write permission`,
              '-e',
              'write png_data to fp',
              '-e',
              'close access fp',
            ],
          ],
        ],
      }
    case 'linux':
      // Try X11 (xclip) then Wayland (wl-paste). Shell handles the redirect.
      return {
        save: [
          ['sh', ['-c', `xclip -selection clipboard -t image/png -o > "${pngPath}"`]],
          ['sh', ['-c', `wl-paste --type image/png > "${pngPath}"`]],
        ],
      }
    case 'win32':
      return {
        save: [
          [
            'powershell',
            [
              '-NoProfile',
              '-Command',
              `$img = Get-Clipboard -Format Image; if ($img) { $img.Save('${pngPath.replace(/\\/g, '\\\\')}', [System.Drawing.Imaging.ImageFormat]::Png) } else { exit 1 }`,
            ],
          ],
        ],
      }
    default:
      return null
  }
}

/**
 * Read an image off the system clipboard, if there is one. Returns null when the
 * clipboard holds no image, the platform tool is missing, or the image is empty.
 * Never throws.
 */
export async function getClipboardImage(): Promise<ClipboardImage | null> {
  const cmds = clipboardCommands('')
  if (!cmds) return null

  let dir: string
  try {
    dir = mkdtempSync(join(tmpdir(), 'ccui-img-'))
  } catch {
    return null
  }
  const pngPath = join(dir, 'clipboard.png')
  const { save } = clipboardCommands(pngPath) as NonNullable<ReturnType<typeof clipboardCommands>>

  try {
    for (const [cmd, args] of save) {
      try {
        await pExecFile(cmd, args, { timeout: 10_000, maxBuffer: 64 * 1024 * 1024 })
      } catch {
        continue // tool missing or no image on this selection — try the next.
      }
      let buf: Buffer
      try {
        buf = readFileSync(pngPath)
      } catch {
        continue
      }
      if (buf.length === 0) continue
      if (buf.length > MAX_IMAGE_BYTES) return null
      const mediaType = detectMediaType(buf, '.png')
      if (!mediaType) continue
      return { base64: buf.toString('base64'), mediaType, bytes: buf.length }
    }
    return null
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Platform command to WRITE text to the clipboard (for /copy). */
function clipboardCopyCommand(): [string, string[]] | null {
  switch (process.platform) {
    case 'darwin':
      return ['pbcopy', []]
    case 'linux':
      return ['sh', ['-c', 'xclip -selection clipboard 2>/dev/null || wl-copy']]
    case 'win32':
      return ['clip', []]
    default:
      return null
  }
}

/**
 * Copy text to the system clipboard. Returns false (never throws) when no
 * clipboard tool is available so the caller can show a friendly notice.
 */
export async function copyText(text: string): Promise<boolean> {
  const cmd = clipboardCopyCommand()
  if (!cmd) return false
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd[0], cmd[1], { stdio: ['pipe', 'ignore', 'ignore'] })
      child.on('error', () => resolve(false))
      child.on('close', (code) => resolve(code === 0))
      child.stdin.end(text)
    } catch {
      resolve(false)
    }
  })
}

/** Human-readable byte size for attachment chips (e.g. "1.2 MB"). */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}
