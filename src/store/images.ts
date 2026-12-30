/**
 * An uploaded picture (docs/specs/application.md 22.6; ADR-132-editor-api decision 7): its
 * type and size read from its first bytes, and the name the server gives it. Pure: the store
 * writes the file. **[#144]** And an uploaded theme file (33.8): a logo or a font, typed and
 * named by the same rules.
 *
 * The type is never taken from the client's file name or declared type -- a `.png` that is a
 * GIF is a GIF -- and SVG is not accepted at all: it is a document that can carry script.
 */
import { createHash } from 'node:crypto'
import { isImageFile, isThemeFile } from '../tree/validate.ts'

/** 22.6: one file of at most 5 MiB per request. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const MAX_LOGO_DIMENSION = 4096

export type LogoExtension = 'png' | 'jpg' | 'webp'

export const LAB_IMAGE_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|webp)$/

export interface ValidatedLogoUpload {
  readonly file: string
  readonly extension: LogoExtension
  readonly width: number
  readonly height: number
}

export type LogoUploadValidation =
  | { readonly ok: true; readonly value: ValidatedLogoUpload }
  | {
      readonly ok: false
      readonly status: 413 | 415 | 422
      readonly error: 'too-large' | 'unsupported-media-type' | 'image-dimensions'
      readonly field: 'file'
    }

/** What the first bytes say a picture is. */
export interface Sniffed {
  /** The extension the stored file gets. */
  extension: 'png' | 'jpg' | 'gif' | 'webp'
  width: number
  height: number
}

/**
 * The picture `bytes` hold: PNG, JPEG, GIF or WebP with its width and height, or null for
 * anything else -- an SVG, a text file, a truncated header.
 */
export function sniff(bytes: Uint8Array): Sniffed | null {
  try {
    return sniffed(bytes)
  } catch {
    // A header cut short reads past the end: not a picture this server can size.
    return null
  }
}

function sniffed(bytes: Uint8Array): Sniffed | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const ascii = (start: number, length: number): string =>
    String.fromCharCode(...bytes.subarray(start, Math.min(start + length, bytes.length)))
  const size = (extension: Sniffed['extension'], width: number, height: number): Sniffed | null =>
    width > 0 && height > 0 ? { extension, width, height } : null

  if (bytes.length >= 24 && ascii(0, 8) === '\x89PNG\r\n\x1a\n' && ascii(12, 4) === 'IHDR') {
    return size('png', view.getUint32(16), view.getUint32(20))
  }
  if (bytes.length >= 10 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) {
    return size('gif', view.getUint16(6, true), view.getUint16(8, true))
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return jpeg(bytes, view)
  if (bytes.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return webp(bytes, view, ascii)
  return null
}

/** A JPEG's size is in its first start-of-frame segment; every segment before it is skipped. */
function jpeg(bytes: Uint8Array, view: DataView): Sniffed | null {
  let at = 2
  while (at + 9 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]!
    // SOF0 to SOF15, except DHT (C4), JPG (C8) and DAC (CC), which share the range.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = view.getUint16(at + 5)
      const width = view.getUint16(at + 7)
      return width > 0 && height > 0 ? { extension: 'jpg', width, height } : null
    }
    at += 2 + view.getUint16(at + 2)
  }
  return null
}

/** A WebP's size is in its first chunk, in one of three layouts: lossy, lossless, extended. */
function webp(bytes: Uint8Array, view: DataView, ascii: (start: number, length: number) => string): Sniffed | null {
  const chunk = ascii(12, 4)
  let width = 0
  let height = 0
  if (chunk === 'VP8 ') {
    width = view.getUint16(26, true) & 0x3fff
    height = view.getUint16(28, true) & 0x3fff
  } else if (chunk === 'VP8L' && bytes[20] === 0x2f) {
    const bits = view.getUint32(21, true)
    width = (bits & 0x3fff) + 1
    height = ((bits >> 14) & 0x3fff) + 1
  } else if (chunk === 'VP8X') {
    const uint24 = (at: number): number => bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16)
    width = uint24(24) + 1
    height = uint24(27) + 1
  }
  return width > 0 && height > 0 ? { extension: 'webp', width, height } : null
}

/** **[#144]** What the first bytes say a theme file is: a logo (PNG or WebP) or a font (woff2); **[#274]** or a background picture (PNG, JPEG or WebP). */
export type ThemeKind = 'png' | 'jpg' | 'webp' | 'woff2'

/**
 * **[#144]** The theme file `bytes` hold (33.8), or null for anything else. A logo is PNG or
 * WebP, sniffed as a picture is; SVG is refused here as it is for pictures (22.6), though
 * tree-format.md 3.6 allows it in a hand-made Tree, because the editor has no way to show a
 * creator that a file is only a picture. `.ico` is the tab icon's, which the panel does not
 * offer. A font is WOFF2, whose file begins with the signature `wOF2`. **[#274]** A JPEG is a
 * background picture's (tree-format.md 4.3.4): the logo's grammar still refuses it, so a JPEG
 * named as a logo is the 422 of the part's write.
 */
export function sniffTheme(bytes: Uint8Array): ThemeKind | null {
  const picture = sniff(bytes)?.extension
  if (picture === 'png' || picture === 'jpg' || picture === 'webp') return picture
  if (bytes.length >= 48 && String.fromCharCode(...bytes.subarray(0, 4)) === 'wOF2') return 'woff2'
  return null
}

/**
 * The server's name for an upload (22.6): the client's name without its extension,
 * lower-cased, every run of characters outside `[a-z0-9]` one hyphen, no hyphen at either
 * end, at most 100 characters; then a hyphen, the first 8 hex digits of the bytes' SHA-256,
 * and the extension the bytes are. The same bytes always get the same name, so two uploads
 * of one picture are one file, and two pictures called `logo.png` are two.
 *
 * Throws when the result does not match tree-format.md 3.5, which it does by construction:
 * the check is the second of 5.5's two, kept so that a change here cannot open a path.
 */
export function imageName(clientName: string, bytes: Uint8Array, extension: Sniffed['extension']): string {
  const name = serverName(clientName, bytes, extension, 'image')
  if (!isImageFile(name)) throw new Error(`"${name}" is not an image file name of tree-format.md 3.5`)
  return name
}

/** **[#144]** The server's name for a theme file: `imageName`'s rule, checked against tree-format.md 3.6. */
export function themeName(clientName: string, bytes: Uint8Array, extension: ThemeKind): string {
  const name = serverName(clientName, bytes, extension, 'theme')
  if (!isThemeFile(name)) throw new Error(`"${name}" is not a theme file name of tree-format.md 3.6`)
  return name
}

/** Validates a Lab logo or custom collaboration logo upload using magic bytes, size, and pixel bounds. */
export function validateLogoUpload(bytes: Uint8Array, clientName: string): LogoUploadValidation {
  if (bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, error: 'too-large', field: 'file' }
  }
  const sniffed = sniff(bytes)
  if (!sniffed || sniffed.extension === 'gif') {
    return { ok: false, status: 415, error: 'unsupported-media-type', field: 'file' }
  }
  if (
    sniffed.width < 1 ||
    sniffed.width > MAX_LOGO_DIMENSION ||
    sniffed.height < 1 ||
    sniffed.height > MAX_LOGO_DIMENSION
  ) {
    return { ok: false, status: 422, error: 'image-dimensions', field: 'file' }
  }
  const extension: LogoExtension = sniffed.extension
  const file = serverName(clientName, bytes, extension, 'logo')
  if (!LAB_IMAGE_FILE.test(file)) {
    throw new Error(`"${file}" violates LAB_IMAGE_FILE`)
  }
  return { ok: true, value: { file, extension, width: sniffed.width, height: sniffed.height } }
}

/** `<stem>-<8 hex of the SHA-256>.<extension>`, the stem `fallback` when nothing of the client's name is left. */
function serverName(clientName: string, bytes: Uint8Array, extension: string, fallback: string): string {
  const withoutExtension = clientName.replace(/\.[^.]*$/, '')
  const stem =
    withoutExtension
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100)
      .replace(/-+$/, '') || fallback
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8)
  return `${stem}-${hash}.${extension}`
}
