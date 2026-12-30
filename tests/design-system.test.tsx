// @vitest-environment jsdom
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { describe, expect, test } from 'vitest'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Combobox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ELSA_EASE,
  ELSA_SPRINGS,
  FluidPanel,
  Input,
  MotionProvider,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  Slider,
  StaggerItem,
  StaggerList,
  SurfaceBezel,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TactileButton,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../src/components/ui/index.ts'
import { cn } from '../src/lib/cn.ts'
import { DEFAULT_COLOURS, themeStyle } from '../src/theme.ts'
import type { Theme } from '../src/tree/types.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, '..')
const srcDir = path.join(root, 'src')
const uiDir = path.join(srcDir, 'components', 'ui')
const globalsPath = path.join(srcDir, 'app', '[lang]', 'globals.css')

async function walkFiles(dir: string, exts: readonly string[]): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true })
  const out: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(full, exts)))
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full)
    }
  }
  return out
}

const CUSTOM_LAB_THEME: Theme = {
  colours: {
    background: '#12171d',
    surface: '#1b232c',
    text: '#f1f5f9',
    'text-muted': '#9fb0c4',
    accent: '#e8b931',
    'accent-secondary': '#19a974',
    danger: '#e5534b',
  },
}

function parseCssCustomProperties(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css)
  if (!match) return {}
  const props: Record<string, string> = {}
  for (const decl of match[1]!.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;\n]+)/gi)) {
    props[decl[1]!] = decl[2]!.trim()
  }
  return props
}

function mountInDom(render: () => ReactElement, themeCss: string) {
  document.head.innerHTML = ''
  document.body.innerHTML = '<div id="app"></div>'
  const style = document.createElement('style')
  style.textContent = themeCss
  document.head.appendChild(style)

  if (typeof globalThis.ResizeObserver === 'undefined') {
    Object.defineProperty(globalThis, 'ResizeObserver', {
      value: class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
      configurable: true,
      writable: true,
    })
  }
  if (typeof window.matchMedia === 'undefined') {
    Object.defineProperty(window, 'matchMedia', {
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      }),
      configurable: true,
      writable: true,
    })
  }
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

  const container = document.getElementById('app')!
  const rootHandle = createRoot(container)
  act(() => {
    rootHandle.render(render())
  })

  return {
    container,
    cleanup() {
      act(() => {
        rootHandle.unmount()
      })
      document.head.innerHTML = ''
      document.body.innerHTML = ''
    },
  }
}

describe('zero external CDN font, icon, or script fetches', () => {
  const FORBIDDEN_CDN =
    /(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|kit\.fontawesome\.com|use\.fontawesome\.com|cdn\.tailwindcss\.com|esm\.sh|googletagmanager\.com|google-analytics\.com)/i

  test('no file in src/ references an external CDN, next/font, or remote CSS @import', async () => {
    const files = await walkFiles(srcDir, ['.ts', '.tsx', '.css', '.mjs'])
    const violations: string[] = []

    for (const file of files) {
      const content = await readFile(file, 'utf8')
      const rel = path.relative(root, file)
      if (FORBIDDEN_CDN.test(content)) {
        violations.push(`${rel}: contains forbidden external CDN URL — bundle locally or serve from /theme/`)
      }
      if (/from\s+['"]next\/font/.test(content)) {
        violations.push(`${rel}: imports next/font — Tree fonts must load at runtime via src/theme.ts`)
      }
      if (/@import\s+(?:url\()?['"]https?:\/\//i.test(content)) {
        violations.push(`${rel}: contains remote CSS @import — external runtime fetches are forbidden`)
      }
    }

    expect(violations).toEqual([])
  })

  test('rendered UI primitives emit zero external stylesheet, script, or remote asset links', () => {
    const markup = renderToStaticMarkup(
      <MotionProvider>
        <SurfaceBezel>
          <Button variant="primary">Continue</Button>
          <Badge variant="eyebrow">EU AI Act</Badge>
          <Input aria-label="Search" placeholder="Search trees" />
          <Textarea aria-label="Notes" />
        </SurfaceBezel>
      </MotionProvider>,
    )

    expect(markup).not.toMatch(/https?:\/\//i)
    expect(markup).not.toMatch(/<script\b/i)
    expect(markup).not.toMatch(/<link\b/i)
  })
})

describe('Tailwind v4 @theme inline bridge and zero raw palette leakage', () => {
  test('globals.css wires Tailwind v4 @theme inline with --color-*: initial and unified reduced-motion + V2 easing rules', async () => {
    const css = await readFile(globalsPath, 'utf8')
    const rulesOnly = css.replace(/\/\*[\s\S]*?\*\//g, '')

    expect(css).toContain('@import "tailwindcss";')
    expect(css).toContain('@theme inline {')
    expect(css).toContain('--color-*: initial;')
    expect(rulesOnly.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)/g) ?? []).toHaveLength(1)
    expect(rulesOnly).toContain('scroll-behavior: auto !important')
    expect(rulesOnly).not.toMatch(/var\(--ease\)/)
    expect(rulesOnly).not.toMatch(/transition[^;]*\b(?:linear|ease-in-out)\b/)
    for (const role of Object.keys(DEFAULT_COLOURS)) {
      expect(css).toContain(`var(--elsa-${role})`)
    }
    expect(css).toContain('var(--elsa-font-body)')
    expect(css).toContain('var(--elsa-font-heading)')

    const layoutSource = await readFile(path.join(srcDir, 'app', '[lang]', 'layout.tsx'), 'utf8')
    expect(layoutSource).toContain('<MotionProvider>')
  })

  test('Tailwind v4 compiles elsa-* utilities inline to var(--elsa-*) and rejects raw palette classes', async () => {
    const css = await readFile(globalsPath, 'utf8')
    const tailwindBase = path.dirname(fileURLToPath(import.meta.resolve('tailwindcss/package.json')))
    const compiled = await compile(css, {
      base: tailwindBase,
      loadStylesheet: async (id, base) => {
        if (id === 'tailwindcss') {
          const entry = path.join(tailwindBase, 'index.css')
          return { path: entry, base: tailwindBase, content: await readFile(entry, 'utf8') }
        }
        const resolved = path.resolve(base, id)
        return { path: resolved, base: path.dirname(resolved), content: await readFile(resolved, 'utf8') }
      },
    })

    const output = compiled.build([
      'bg-elsa-surface',
      'text-elsa-text',
      'bg-elsa-accent-secondary',
      'text-elsa-on-accent-secondary',
      'border-elsa-rule',
      'bg-elsa-bezel-shell',
      'font-elsa-heading',
      'rounded-bezel-outer',
      'shadow-elsa-float',
      // Forbidden raw palette utilities: must generate zero CSS because --color-*: initial
      'bg-white',
      'bg-black',
      'text-slate-700',
      'bg-blue-600',
    ])

    expect(output).toContain('background-color: var(--elsa-surface)')
    expect(output).toContain('color: var(--elsa-text)')
    expect(output).toContain('background-color: var(--elsa-accent-secondary)')
    expect(output).toContain('color: var(--elsa-on-accent-secondary)')
    expect(output).toContain('border-color: var(--rule)')
    expect(output).toContain('background-color: var(--bezel-shell)')
    expect(output).toContain('font-family: var(--elsa-font-heading)')
    expect(output).not.toContain('.bg-white')
    expect(output).not.toContain('.bg-black')
    expect(output).not.toContain('.text-slate-700')
    expect(output).not.toContain('.bg-blue-600')
  })

  test('src/components/ui/ uses only elsa-* colour tokens and light Phosphor icons', async () => {
    const files = await walkFiles(uiDir, ['.ts', '.tsx'])
    expect(files.length).toBeGreaterThanOrEqual(12)

    const RAW_PALETTE =
      /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g
    const ARBITRARY_COLOUR = /\b(?:bg|text|border|ring|outline)-\[(?:#|rgba?\(|hsla?\(|oklch\()/g

    const violations: string[] = []
    for (const file of files) {
      const content = await readFile(file, 'utf8')
      const rel = path.relative(root, file)
      for (const match of content.matchAll(RAW_PALETTE)) {
        violations.push(
          `${rel}: forbidden raw palette class "${match[0]}" — replace with an elsa-* token (e.g. bg-elsa-surface, text-elsa-text, border-elsa-rule)`,
        )
      }
      for (const match of content.matchAll(ARBITRARY_COLOUR)) {
        violations.push(
          `${rel}: forbidden arbitrary colour "${match[0]}" — declare a color-mix() token in globals.css and map it via @theme inline`,
        )
      }
      if (content.includes('@phosphor-icons/react')) {
        expect(content, `${rel} should use ultra-thin light stroke icons`).toContain('weight="light"')
      }
    }

    expect(violations).toEqual([])
  })
})

describe('cn utility and motion presets', () => {
  test('cn merges conditional and conflicting Tailwind utilities cleanly', () => {
    expect(cn('px-4 py-2', false && 'hidden', 'px-6')).toBe('py-2 px-6')
    expect(cn('bg-elsa-surface text-elsa-text', 'bg-elsa-accent text-elsa-on-accent')).toBe(
      'bg-elsa-accent text-elsa-on-accent',
    )
  })

  test('spring and easing presets are physics-based and avoid linear/ease-in-out defaults', () => {
    for (const [name, preset] of Object.entries(ELSA_SPRINGS)) {
      expect(preset.type, name).toBe('spring')
      expect(preset.stiffness, name).toBeGreaterThan(150)
      expect(preset.damping, name).toBeGreaterThan(20)
    }
    expect(ELSA_EASE.fluid).toEqual([0.32, 0.72, 0, 1])
    expect(ELSA_EASE.tactile).toEqual([0.2, 0.8, 0.2, 1])
  })
})

describe('DOM render verification under default and custom --elsa-* themes', () => {
  function renderKitchenSink(editorUi: boolean) {
    return (
      <MotionProvider>
        <TooltipProvider>
          <div data-testid="theme-root" {...(editorUi ? { 'data-editor-ui': '' } : undefined)}>
            <SurfaceBezel data-testid="bezel-card" editorUi={editorUi}>
              <FluidPanel data-testid="fluid-panel">
                <Badge variant="eyebrow">Agrifood AI</Badge>
                <Badge variant="accent">High Risk</Badge>
                <Button variant="primary" trailingIcon={<span>-&gt;</span>}>
                  Start assessment
                </Button>
                <Button variant="danger" size="sm">
                  Delete node
                </Button>
                <TactileButton>Tactile action</TactileButton>
                <Input aria-label="Node title" defaultValue="Article 6" />
                <Textarea aria-label="Node description" defaultValue="Explain scope." />
                <Switch aria-label="Enable start page" defaultChecked />
                <Slider aria-label="Background opacity" defaultValue={[40]} max={100} />
                <ScrollArea className="h-24">
                  <p>Scrollable bubble body</p>
                </ScrollArea>
                <Tabs defaultValue="new">
                  <TabsList>
                    <TabsTrigger value="new">New node</TabsTrigger>
                    <TabsTrigger value="existing">Existing node</TabsTrigger>
                  </TabsList>
                  <TabsContent value="new">Create new</TabsContent>
                  <TabsContent value="existing">Pick existing</TabsContent>
                </Tabs>
                <Select defaultValue="en">
                  <SelectTrigger aria-label="Language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent editorUi={editorUi}>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="nl">Nederlands</SelectItem>
                  </SelectContent>
                </Select>
                <Combobox
                  ariaLabel="Lab selector"
                  value="agrifood"
                  options={[
                    { value: 'agrifood', label: 'ELSA Lab Agrifood' },
                    { value: 'health', label: 'ELSA Lab Healthcare' },
                  ]}
                />
                <StaggerList>
                  <StaggerItem>Step A</StaggerItem>
                  <StaggerItem>Step B</StaggerItem>
                </StaggerList>
              </FluidPanel>
            </SurfaceBezel>

            <Popover open>
              <PopoverTrigger asChild>
                <Button variant="outline">Explainer</Button>
              </PopoverTrigger>
              <PopoverContent editorUi={editorUi}>Provider definition</PopoverContent>
            </Popover>

            <Tooltip open>
              <TooltipTrigger asChild>
                <Button variant="ghost">Hint</Button>
              </TooltipTrigger>
              <TooltipContent editorUi={editorUi}>Keyboard shortcut</TooltipContent>
            </Tooltip>

            <Dialog open>
              <DialogContent editorUi={editorUi}>
                <DialogHeader>
                  <DialogTitle>Node settings</DialogTitle>
                  <DialogDescription>Configure node visibility.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="primary">Save</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Sheet open>
              <SheetContent side="right" editorUi={editorUi}>
                <DialogTitle>Theme drawer</DialogTitle>
              </SheetContent>
            </Sheet>

            <AlertDialog open>
              <AlertDialogContent editorUi={editorUi}>
                <AlertDialogHeader>
                  <AlertDialogTitle>Leave current decision tree?</AlertDialogTitle>
                  <AlertDialogDescription>This link opens another ELSA tree.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Stay here</AlertDialogCancel>
                  <AlertDialogAction>Continue</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </TooltipProvider>
      </MotionProvider>
    )
  }

  test('renders all primitives cleanly under default --elsa-* theme', () => {
    const { css } = themeStyle(undefined, '')
    const tokens = parseCssCustomProperties(css, ':root')
    const mounted = mountInDom(() => renderKitchenSink(false), css)
    try {
      expect(tokens['--elsa-background']).toBe(DEFAULT_COLOURS.background)
      expect(tokens['--elsa-surface']).toBe(DEFAULT_COLOURS.surface)
      expect(tokens['--elsa-accent-secondary']).toBe(DEFAULT_COLOURS['accent-secondary'])

      expect(document.querySelector('[data-surface-bezel="card"]')?.className).toContain('bg-elsa-bezel-shell')
      expect(document.querySelector('button')?.className).toContain('bg-elsa-accent-secondary')
      expect(document.querySelector('[role="switch"]')?.getAttribute('data-state')).toBe('checked')
      expect(document.querySelector('[role="slider"]')?.getAttribute('aria-valuenow')).toBe('40')
      const comboboxes = [...document.querySelectorAll('[role="combobox"]')].map((el) => el.textContent)
      expect(comboboxes).toEqual(['English', 'ELSA Lab Agrifood'])
      const dialogTexts = [...document.querySelectorAll('[role="dialog"]')].map((el) => el.textContent ?? '')
      expect(dialogTexts.some((text) => text.includes('Provider definition'))).toBe(true)
      expect(dialogTexts.some((text) => text.includes('Node settings'))).toBe(true)
      expect(document.querySelector('[data-sheet-side="right"]')?.textContent).toContain('Theme drawer')
      expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('Leave current decision tree?')
      expect(document.querySelector('[role="alertdialog"]')?.hasAttribute('data-editor-ui')).toBe(false)
    } finally {
      mounted.cleanup()
    }
  })

  test('interactive primitives (Switch, Combobox, Button asChild) respond to user interaction', () => {
    const { css } = themeStyle(undefined, '')
    let selectedLab = 'agrifood'
    const mounted = mountInDom(
      () => (
        <MotionProvider>
          <div>
            <Button asChild variant="outline">
              <a href="/ai-act">Open Tree</a>
            </Button>
            <Switch aria-label="Show starting page" />
            <Combobox
              ariaLabel="Pick lab"
              value={selectedLab}
              onValueChange={(next) => {
                selectedLab = next
              }}
              options={[
                { value: 'agrifood', label: 'ELSA Lab Agrifood' },
                { value: 'health', label: 'ELSA Lab Healthcare' },
              ]}
            />
          </div>
        </MotionProvider>
      ),
      css,
    )

    try {
      const link = document.querySelector('a[href="/ai-act"]')
      expect(link?.className).toContain('border-elsa-rule')

      const toggle = document.querySelector<HTMLButtonElement>('[role="switch"]')!
      expect(toggle.getAttribute('data-state')).toBe('unchecked')
      act(() => {
        toggle.click()
      })
      expect(toggle.getAttribute('data-state')).toBe('checked')

      const combo = document.querySelector<HTMLButtonElement>('[role="combobox"]')!
      act(() => {
        combo.click()
      })
      const searchInput = document.querySelector<HTMLInputElement>('input[type="search"]')!
      expect(searchInput.getAttribute('aria-label')).toBe('Filter options...')
      const options = [...document.querySelectorAll<HTMLButtonElement>('[role="option"] button')]
      expect(options.map((el) => el.textContent)).toEqual(['ELSA Lab Agrifood', 'ELSA Lab Healthcare'])
      act(() => {
        options[1]!.click()
      })
      expect(selectedLab).toBe('health')
    } finally {
      mounted.cleanup()
    }
  })

  test('renders the exact same primitives under a custom dark Lab --elsa-* theme and isolates [data-editor-ui] portals', () => {
    const { css } = themeStyle(CUSTOM_LAB_THEME, 'custom-lab', undefined, { editor: true })
    const rootTokens = parseCssCustomProperties(css, ':root')
    const editorTokens = parseCssCustomProperties(css, '[data-editor-ui]')
    const mounted = mountInDom(() => renderKitchenSink(true), css)

    try {
      // Draft Tree on :root receives custom dark Lab palette
      expect(rootTokens['--elsa-background']).toBe('#12171d')
      expect(rootTokens['--elsa-surface']).toBe('#1b232c')
      expect(rootTokens['--elsa-accent-secondary']).toBe('#19a974')

      // Editor UI portaled overlays carry [data-editor-ui] and resolve back to crisp default palette
      expect(editorTokens['--elsa-background']).toBe(DEFAULT_COLOURS.background)
      expect(editorTokens['--elsa-surface']).toBe(DEFAULT_COLOURS.surface)
      expect(editorTokens['--elsa-text']).toBe(DEFAULT_COLOURS.text)

      const dialogs = [...document.querySelectorAll('[role="dialog"]')]
      expect(dialogs.length).toBeGreaterThanOrEqual(2)
      for (const dialog of dialogs) {
        expect(dialog.hasAttribute('data-editor-ui')).toBe(true)
      }
      expect(document.querySelector('[role="alertdialog"]')?.hasAttribute('data-editor-ui')).toBe(true)
      expect(document.querySelector('[data-surface-bezel="panel"]')?.hasAttribute('data-editor-ui')).toBe(true)

      const sample = {
        defaultTheme: {
          background: DEFAULT_COLOURS.background,
          surface: DEFAULT_COLOURS.surface,
          accentSecondary: DEFAULT_COLOURS['accent-secondary'],
        },
        customDarkLabTheme: {
          background: rootTokens['--elsa-background'],
          surface: rootTokens['--elsa-surface'],
          accentSecondary: rootTokens['--elsa-accent-secondary'],
          onAccentSecondary: rootTokens['--elsa-on-accent-secondary'],
        },
        editorIsolatedPortal: {
          background: editorTokens['--elsa-background'],
          surface: editorTokens['--elsa-surface'],
          dialogEditorUiAttr: document.querySelector('[role="dialog"]')?.hasAttribute('data-editor-ui'),
          alertDialogEditorUiAttr: document.querySelector('[role="alertdialog"]')?.hasAttribute('data-editor-ui'),
          popoverEditorUiAttr: document.querySelector('[data-surface-bezel="panel"]')?.hasAttribute('data-editor-ui'),
        },
        renderedControls: {
          buttons: document.querySelectorAll('button').length,
          inputs: document.querySelectorAll('input').length,
          textareas: document.querySelectorAll('textarea').length,
          switches: document.querySelectorAll('[role="switch"]').length,
          sliders: document.querySelectorAll('[role="slider"]').length,
          comboboxes: document.querySelectorAll('[role="combobox"]').length,
          dialogs: document.querySelectorAll('[role="dialog"]').length,
          alertDialogs: document.querySelectorAll('[role="alertdialog"]').length,
          doubleBezelSurfaces: document.querySelectorAll('[data-surface-bezel]').length,
        },
      }
      console.log('V2 design-system DOM verification sample:', JSON.stringify(sample, null, 2))
    } finally {
      mounted.cleanup()
    }
  })
})
