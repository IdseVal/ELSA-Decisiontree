import path from 'node:path'
import type { Manifest } from '../tree/types.ts'
import { adminPanelLogoHref, adminThemeHref, panelLogoHref, themeHref } from '../url.ts'
import type { Accounts } from './accounts.ts'
import { LAB_IMAGE_FILE } from './images.ts'
import { publicLabOf, type Labs, type PublicLab } from './labs.ts'
import type { TreeMeta } from './permissions.ts'

export const PANEL_LOGO_ALT_MAX = 120

export type PanelLogoChoice =
  | { readonly kind: 'auto' }
  | { readonly kind: 'lab'; readonly labId: string }
  | { readonly kind: 'custom'; readonly file: string; readonly alt?: string }

export type PanelLogoSource =
  | 'single-lab'
  | 'selected-lab'
  | 'custom-collaboration'
  | 'multi-lab-fallback'
  | 'theme-logo'
  | 'none'

export interface ResolvedPanelLogo {
  readonly source: PanelLogoSource
  readonly imageHref: string | null
  readonly alt: string
  readonly labId: string | null
  readonly needsSelection: boolean
}

export interface ThemeLogoInput {
  readonly imageHref: string
  readonly alt: string
}

export interface PanelLogoState {
  readonly panelLogo: PanelLogoChoice
  readonly resolved: ResolvedPanelLogo
  readonly participatingLabs: PublicLab[]
}

/** Participating Labs of a Tree derived from its creator and collaborators, deduplicated in join order. */
export function labsOf(
  meta: Pick<TreeMeta, 'creator' | 'collaborators' | 'joined'>,
  accounts: Pick<Accounts, 'get'>,
  labs: Pick<Labs, 'get'>,
): PublicLab[] {
  const seen = new Set<string>()
  const result: PublicLab[] = []
  for (const accountId of new Set(meta.joined)) {
    if (accountId !== meta.creator && !meta.collaborators.includes(accountId)) continue
    const account = accounts.get(accountId)
    if (!account || account.administrator || account.labId === null) continue
    const lab = labs.get(account.labId)
    if (!lab || seen.has(lab.id)) continue
    seen.add(lab.id)
    result.push(publicLabOf(lab))
  }
  return result
}

export function normalizePanelLogo(raw: unknown): PanelLogoChoice {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { kind: 'auto' }
  }
  const value = raw as Record<string, unknown>
  if (value.kind === 'lab' && typeof value.labId === 'string' && value.labId.length > 0) {
    return { kind: 'lab', labId: value.labId }
  }
  if (value.kind === 'custom' && typeof value.file === 'string' && LAB_IMAGE_FILE.test(value.file)) {
    const alt = typeof value.alt === 'string' && value.alt.trim().length > 0 ? value.alt.trim() : undefined
    return alt ? { kind: 'custom', file: value.file, alt } : { kind: 'custom', file: value.file }
  }
  return { kind: 'auto' }
}

export function validatePanelLogoAlt(raw: unknown): { ok: true; value: string | undefined } | { ok: false } {
  if (raw === undefined || raw === null) return { ok: true, value: undefined }
  if (typeof raw !== 'string') return { ok: false }
  const trimmed = raw.trim()
  if (trimmed.length === 0) return { ok: true, value: undefined }
  if ([...trimmed].length > PANEL_LOGO_ALT_MAX || /[\x00-\x1f\x7f]/.test(trimmed)) return { ok: false }
  return { ok: true, value: trimmed }
}

export function themeLogoOf(
  treeId: string,
  manifest: Pick<Manifest, 'defaultLanguage' | 'theme'> | null,
  hrefMode: 'public' | 'admin',
  lang?: string,
): ThemeLogoInput | null {
  if (!manifest) return null
  const logo = manifest.theme?.logo
  if (!logo?.light) return null
  const imageHref = hrefMode === 'admin' ? adminThemeHref(treeId, logo.light) : themeHref(treeId, logo.light)
  const alt =
    (lang && logo.alt[lang]) ||
    logo.alt[manifest.defaultLanguage] ||
    Object.values(logo.alt).find((entry) => entry.length > 0) ||
    ''
  return { imageHref, alt }
}

export interface ResolvePanelLogoInput {
  readonly treeId: string
  readonly participatingLabs: readonly PublicLab[]
  readonly choice: PanelLogoChoice
  readonly hasCustomFile: (file: string) => boolean
  readonly themeLogo: ThemeLogoInput | null
  readonly hrefMode: 'public' | 'admin'
}

/** Deterministic panel logo resolution state machine across 0-Lab, Single-Lab, and Multi-Lab Trees. */
export function resolvePanelLogo({
  treeId,
  participatingLabs,
  choice,
  hasCustomFile,
  themeLogo,
  hrefMode,
}: ResolvePanelLogoInput): ResolvedPanelLogo {
  if (participatingLabs.length >= 2) {
    const joinedLabNames = participatingLabs.map((lab) => lab.name).join(' & ')
    switch (choice.kind) {
      case 'custom': {
        if (LAB_IMAGE_FILE.test(choice.file) && hasCustomFile(choice.file)) {
          return {
            source: 'custom-collaboration',
            imageHref: hrefMode === 'admin' ? adminPanelLogoHref(treeId, choice.file) : panelLogoHref(treeId, choice.file),
            alt: choice.alt?.trim() || joinedLabNames,
            labId: null,
            needsSelection: false,
          }
        }
        break
      }
      case 'lab': {
        const chosen = participatingLabs.find((lab) => lab.id === choice.labId)
        if (chosen && chosen.imageHref !== null) {
          return {
            source: 'selected-lab',
            imageHref: chosen.imageHref,
            alt: chosen.name,
            labId: chosen.id,
            needsSelection: false,
          }
        }
        break
      }
      case 'auto':
        break
    }

    const fallbackLab = participatingLabs.find((lab) => lab.imageHref !== null)
    if (fallbackLab) {
      return {
        source: 'multi-lab-fallback',
        imageHref: fallbackLab.imageHref,
        alt: fallbackLab.name,
        labId: fallbackLab.id,
        needsSelection: true,
      }
    }
    if (themeLogo) {
      return {
        source: 'theme-logo',
        imageHref: themeLogo.imageHref,
        alt: themeLogo.alt,
        labId: null,
        needsSelection: true,
      }
    }
    return {
      source: 'none',
      imageHref: null,
      alt: joinedLabNames,
      labId: null,
      needsSelection: true,
    }
  }

  if (participatingLabs.length === 1) {
    const onlyLab = participatingLabs[0]!
    if (onlyLab.imageHref !== null) {
      return {
        source: 'single-lab',
        imageHref: onlyLab.imageHref,
        alt: onlyLab.name,
        labId: onlyLab.id,
        needsSelection: false,
      }
    }
    if (themeLogo) {
      return {
        source: 'theme-logo',
        imageHref: themeLogo.imageHref,
        alt: themeLogo.alt,
        labId: null,
        needsSelection: false,
      }
    }
    return {
      source: 'none',
      imageHref: null,
      alt: onlyLab.name,
      labId: null,
      needsSelection: false,
    }
  }

  if (themeLogo) {
    return {
      source: 'theme-logo',
      imageHref: themeLogo.imageHref,
      alt: themeLogo.alt,
      labId: null,
      needsSelection: false,
    }
  }
  return {
    source: 'none',
    imageHref: null,
    alt: '',
    labId: null,
    needsSelection: false,
  }
}

export function panelLogoFilePath(
  treeDir: string,
  choice: PanelLogoChoice | undefined,
  file: string,
  knownFiles: ReadonlySet<string>,
): string | null {
  if (!choice || choice.kind !== 'custom' || choice.file !== file) return null
  if (!LAB_IMAGE_FILE.test(file) || !knownFiles.has(file)) return null
  const dir = path.resolve(/* turbopackIgnore: true */ treeDir, 'panel-logo')
  const abs = path.resolve(/* turbopackIgnore: true */ dir, file)
  if (!abs.startsWith(`${dir}${path.sep}`)) return null
  return abs
}

export function isActiveLabLogoReference(
  meta: Pick<TreeMeta, 'creator' | 'collaborators' | 'joined' | 'panelLogo'>,
  labId: string,
  accounts: Pick<Accounts, 'get'>,
  labs: Pick<Labs, 'get'>,
): boolean {
  const choice = normalizePanelLogo(meta.panelLogo)
  if (choice.kind !== 'lab' || choice.labId !== labId) return false
  return labsOf(meta, accounts, labs).some((lab) => lab.id === labId)
}
