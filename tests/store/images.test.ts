/**
 * **[#136]** An upload's type, size and name (docs/specs/application.md 22.6;
 * ADR-132-editor-api decision 7): the type from the first bytes and never the name, SVG
 * refused, and a server-side name that matches tree-format.md 3.5 whatever the client sent.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { imageName, LAB_IMAGE_FILE, MAX_IMAGE_BYTES, sniff, sniffTheme, themeName, validateLogoUpload } from '../../src/store/images.ts'
import { isImageFile, isThemeFile } from '../../src/tree/validate.ts'
import { GIF, JPEG, PNG, SVG, TEXT, WEBP } from './pictures.ts'

describe('sniff: the type and the size from the bytes', () => {
  test('PNG, JPEG, GIF and WebP, with their width and height', () => {
    expect(sniff(PNG)).toEqual({ extension: 'png', width: 1, height: 1 })
    expect(sniff(JPEG)).toEqual({ extension: 'jpg', width: 3, height: 2 })
    expect(sniff(GIF)).toEqual({ extension: 'gif', width: 1, height: 1 })
    expect(sniff(WEBP)).toEqual({ extension: 'webp', width: 4, height: 5 })
  })

  test('an SVG, text, nothing and a truncated header are not pictures', () => {
    expect(sniff(SVG)).toBeNull()
    expect(sniff(TEXT)).toBeNull()
    expect(sniff(new Uint8Array())).toBeNull()
    expect(sniff(PNG.subarray(0, 12))).toBeNull()
    expect(sniff(JPEG.subarray(0, 12))).toBeNull()
  })
})

describe('imageName: the server names the file', () => {
  test('a PNG called .jpg is stored as .png: the extension is the bytes’', () => {
    expect(imageName('photo.jpg', PNG, sniff(PNG)!.extension)).toMatch(/^photo-[0-9a-f]{8}\.png$/)
  })

  test.for([
    ['../x.png', /^x-[0-9a-f]{8}\.png$/],
    ['..\\..\\meta.json', /^meta-[0-9a-f]{8}\.png$/],
    ['a%2F..%2Fb.png', /^a-2f-2fb-[0-9a-f]{8}\.png$/],
    ['My Photo (1).PNG', /^my-photo-1-[0-9a-f]{8}\.png$/],
    ['.png', /^image-[0-9a-f]{8}\.png$/],
    ['', /^image-[0-9a-f]{8}\.png$/],
    ['ÉÈ çà.png', /^image-[0-9a-f]{8}\.png$/],
    [`${'a'.repeat(300)}.png`, new RegExp(`^${'a'.repeat(100)}-[0-9a-f]{8}\\.png$`)],
  ] as const)('%s', ([client, expected]) => {
    const name = imageName(client, PNG, 'png')
    expect(name).toMatch(expected)
    expect(isImageFile(name)).toBe(true)
  })

  test('the same bytes get the same name; other bytes another', () => {
    expect(imageName('logo.png', PNG, 'png')).toBe(imageName('logo.png', PNG, 'png'))
    expect(imageName('logo.png', PNG, 'png')).not.toBe(imageName('logo.png', GIF, 'png'))
  })
})

describe('**[#144]** sniffTheme and themeName: a theme file (33.8)', () => {
  test('a logo is PNG or WebP, a font WOFF2, **[#274]** a background picture PNG, JPEG or WebP; SVG, GIF and text are not theme files', async () => {
    const font = await readFile(path.join('trees', 'ai-act-example', 'theme', 'nova-square-400.woff2'))
    expect(sniffTheme(PNG)).toBe('png')
    expect(sniffTheme(WEBP)).toBe('webp')
    expect(sniffTheme(font)).toBe('woff2')
    expect(sniffTheme(JPEG)).toBe('jpg')
    for (const bytes of [SVG, GIF, TEXT, font.subarray(0, 20)]) expect(sniffTheme(bytes)).toBeNull()
  })

  test('the name follows imageName’s rule and matches tree-format.md 3.6', () => {
    const name = themeName('../Open Sans (Bold).TTF', PNG, 'woff2')
    expect(name).toMatch(/^open-sans-bold-[0-9a-f]{8}\.woff2$/)
    expect(isThemeFile(name)).toBe(true)
    expect(themeName('', PNG, 'png')).toMatch(/^theme-[0-9a-f]{8}\.png$/)
  })
})

describe('validateLogoUpload', () => {
  function pngOfSize(width: number, height: number): Uint8Array {
    const copy = Uint8Array.from(PNG)
    const view = new DataView(copy.buffer, copy.byteOffset, copy.byteLength)
    view.setUint32(16, width)
    view.setUint32(20, height)
    return copy
  }

  test('accepts PNG, JPEG and WebP, deriving extension from magic bytes', () => {
    for (const [bytes, clientName, expectedExt, width, height] of [
      [PNG, '../Lab Logo.SVG', 'png', 1, 1],
      [JPEG, 'brand.png', 'jpg', 3, 2],
      [WEBP, 'ÉÈ.gif', 'webp', 4, 5],
    ] as const) {
      const result = validateLogoUpload(bytes, clientName)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      expect(result.value.extension).toBe(expectedExt)
      expect(result.value.width).toBe(width)
      expect(result.value.height).toBe(height)
      expect(LAB_IMAGE_FILE.test(result.value.file)).toBe(true)
    }
  })

  test('rejects disguised SVG, GIF, text, empty payloads, oversize files, and pixel bombs', () => {
    expect(validateLogoUpload(SVG, 'logo.png')).toEqual({ ok: false, status: 415, error: 'unsupported-media-type', field: 'file' })
    expect(validateLogoUpload(GIF, 'logo.png')).toEqual({ ok: false, status: 415, error: 'unsupported-media-type', field: 'file' })
    expect(validateLogoUpload(TEXT, 'logo.png')).toEqual({ ok: false, status: 415, error: 'unsupported-media-type', field: 'file' })
    expect(validateLogoUpload(new Uint8Array(), 'logo.png')).toEqual({ ok: false, status: 415, error: 'unsupported-media-type', field: 'file' })
    expect(validateLogoUpload(new Uint8Array(MAX_IMAGE_BYTES + 1), 'logo.png')).toEqual({ ok: false, status: 413, error: 'too-large', field: 'file' })
    expect(validateLogoUpload(pngOfSize(4097, 100), 'logo.png')).toEqual({ ok: false, status: 422, error: 'image-dimensions', field: 'file' })
    expect(validateLogoUpload(pngOfSize(100, 4097), 'logo.png')).toEqual({ ok: false, status: 422, error: 'image-dimensions', field: 'file' })
    expect(validateLogoUpload(pngOfSize(4096, 4096), 'logo.png').ok).toBe(true)
  })
})
