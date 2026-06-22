import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  cleanImagePath,
  detectMediaType,
  extractImagePaths,
  formatBytes,
  isImageFilePath,
  readImageFromToken,
} from '../src/util/clipboard.js'

/** Smallest valid PNG (1x1) so detectMediaType/read paths succeed. */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

describe('detectMediaType', () => {
  it('identifies PNG from magic bytes', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(detectMediaType(png)).toBe('image/png')
  })
  it('identifies JPEG from magic bytes', () => {
    expect(detectMediaType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
  })
  it('identifies GIF from magic bytes', () => {
    expect(detectMediaType(Buffer.from([0x47, 0x49, 0x46, 0x38]))).toBe('image/gif')
  })
  it('identifies WEBP from RIFF/WEBP magic bytes', () => {
    const webp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
    expect(detectMediaType(webp)).toBe('image/webp')
  })
  it('falls back to extension when bytes are inconclusive', () => {
    expect(detectMediaType(Buffer.from([0, 1, 2, 3]), '.jpeg')).toBe('image/jpeg')
    expect(detectMediaType(Buffer.from([0, 1, 2, 3]), 'png')).toBe('image/png')
  })
  it('returns null for unknown content with no usable extension', () => {
    expect(detectMediaType(Buffer.from([0, 1, 2, 3]), '.txt')).toBeNull()
  })
})

describe('isImageFilePath / cleanImagePath', () => {
  it('matches common image extensions', () => {
    expect(isImageFilePath('/tmp/shot.png')).toBe(true)
    expect(isImageFilePath('photo.JPEG')).toBe(true)
    expect(isImageFilePath('a.gif')).toBe(true)
    expect(isImageFilePath('a.webp')).toBe(true)
  })
  it('rejects non-images and plain text', () => {
    expect(isImageFilePath('notes.txt')).toBe(false)
    expect(isImageFilePath('fix the login bug')).toBe(false)
  })
  it('strips surrounding quotes and shell escapes', () => {
    expect(cleanImagePath('"/tmp/my shot.png"')).toBe('/tmp/my shot.png')
    expect(cleanImagePath('/tmp/my\\ shot.png')).toBe('/tmp/my shot.png')
    expect(isImageFilePath('/tmp/my\\ shot\\ \\(1\\).png')).toBe(true)
  })
})

describe('extractImagePaths', () => {
  it('separates image paths from leftover prompt text', () => {
    const { paths, rest } = extractImagePaths('look at this /tmp/a.png and explain')
    expect(paths).toEqual(['/tmp/a.png'])
    expect(rest).toBe('look at this and explain')
  })
  it('splits multiple space-separated absolute paths', () => {
    const { paths } = extractImagePaths('/tmp/a.png /tmp/b.jpg')
    expect(paths).toEqual(['/tmp/a.png', '/tmp/b.jpg'])
  })
  it('splits newline-separated paths', () => {
    const { paths } = extractImagePaths('/tmp/a.png\n/tmp/b.png')
    expect(paths).toEqual(['/tmp/a.png', '/tmp/b.png'])
  })
  it('returns no paths for plain text', () => {
    const { paths, rest } = extractImagePaths('just a normal prompt')
    expect(paths).toEqual([])
    expect(rest).toBe('just a normal prompt')
  })
})

describe('readImageFromToken', () => {
  it('reads an image from a direct absolute path', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ccui-tok-'))
    const file = join(dir, 'shot.png')
    writeFileSync(file, PNG_1X1)
    const img = await readImageFromToken(file)
    expect(img?.mediaType).toBe('image/png')
    expect(img?.base64).toBe(PNG_1X1.toString('base64'))
  })
  it('resolves a relative token against cwd', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ccui-tok-'))
    const file = join(dir, 'shot.png')
    writeFileSync(file, PNG_1X1)
    const img = await readImageFromToken(basename(file), dir)
    expect(img?.mediaType).toBe('image/png')
  })
  it('returns null for a non-existent path', async () => {
    expect(await readImageFromToken('/no/such/image.png')).toBeNull()
  })
})

describe('formatBytes', () => {
  it('formats across unit boundaries', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(1_500_000)).toBe('1.4 MB')
  })
})
