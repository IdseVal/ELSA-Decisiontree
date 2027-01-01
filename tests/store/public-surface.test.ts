import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src')
const publicRoutesDir = path.join(srcDir, 'app', '[lang]')
const treeDir = path.join(srcDir, 'tree')

const FIX_MESSAGE =
  'Use Store public surface (`publicLab`, `authorsOfTree`, `labsOfTree`, `panelLogoOfTree`, `labImagePath`, `panelLogoImagePath`) instead of admin store members on public routes.'

const FORBIDDEN_PUBLIC_PATTERNS: readonly RegExp[] = [
  /\b(?:store|s)\s*\.\s*(?:accounts|drafts|labs|sessions|realtime)\b/,
  /\(\s*await\s+store\s*\(\s*\)\s*\)\s*\.\s*(?:accounts|drafts|labs|sessions|realtime)\b/,
  /\{\s*[^}]*\b(?:accounts|drafts|labs|sessions|realtime)\b[^}]*\}\s*=\s*await\s+store\s*\(\s*\)/,
  /['"`](?:accounts|sessions|labs)\.json['"`]/,
  /from\s+['"][^'"]*\/store\/(?:accounts|drafts|labs|sessions|realtime)(?:\.ts)?['"]/,
  /\bnew\s+EventSource\b/,
]

export function checkPublicRouteSource(relativePath: string, source: string): string[] {
  const violations: string[] = []
  for (const pattern of FORBIDDEN_PUBLIC_PATTERNS) {
    if (pattern.test(source)) {
      violations.push(`${relativePath}: ${FIX_MESSAGE}`)
      break
    }
  }
  return violations
}

async function collectTsFiles(dir: string, skipDirs: ReadonlySet<string> = new Set()): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue
      files.push(...(await collectTsFiles(path.join(dir, entry.name), skipDirs)))
    } else if (/\.tsx?$/.test(entry.name)) {
      files.push(path.join(dir, entry.name))
    }
  }
  return files.sort()
}

describe('public route privacy seam (L3 static guard)', () => {
  test('proof-before-trust: catches direct access to admin store members and raw store files', () => {
    const samples = [
      'const list = (await store()).accounts.all()',
      'const { drafts } = await store()',
      'const lab = (await store()).labs.get(id)',
      'const { realtime } = await store()',
      'const presence = (await store()).realtime.snapshotPresence(id)',
      'const raw = await readFile("accounts.json")',
      "import { openLabs } from '../../../store/labs.ts'",
      "import { openRealtimeBroker } from '../../../store/realtime.ts'",
      "const es = new EventSource('/admin/api/trees/demo/events')",
    ]
    for (const sample of samples) {
      const violations = checkPublicRouteSource('src/app/[lang]/page.tsx', sample)
      expect(violations, sample).toHaveLength(1)
      expect(violations[0]).toContain(FIX_MESSAGE)
    }
    expect(checkPublicRouteSource('src/app/[lang]/labs/[lab]/[file]/route.ts', 'return assetResponse((await store()).labImagePath(lab, file), LOGO_TYPES)')).toEqual([])
  })

  test('every public route under src/app/[lang]/ (outside admin/) uses only Store public surface', async () => {
    const files = await collectTsFiles(publicRoutesDir, new Set(['admin']))
    expect(files.length).toBeGreaterThan(0)
    const violations: string[] = []
    for (const file of files) {
      const source = await readFile(file, 'utf8')
      const rel = path.relative(srcDir, file).replaceAll(path.sep, '/')
      violations.push(...checkPublicRouteSource(rel, source))
    }
    expect(violations).toEqual([])
  })

  test('src/tree/ has zero imports from src/store/', async () => {
    const files = await collectTsFiles(treeDir)
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const source = await readFile(file, 'utf8')
      const rel = path.relative(srcDir, file).replaceAll(path.sep, '/')
      expect(source, `${rel} must not import src/store/`).not.toMatch(/from\s+['"][^'"]*\/store(?:\/|['"])/)
    }
  })
})
