/**
 * Pure `elsa-graph/1` lexical grammars and text counting (docs/specs/tree-format.md 3.1–3.8).
 * Safe to import from client components without pulling Ajv or Node built-ins.
 */
import type { LanguageTag, NodeId, RelationTarget, TreeId } from './types.ts'

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
const REFUSED_IN_FAMILY = /[;{}<\p{Cc}]/u
const LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/
const MARKDOWN_LINK = /\[([^\]]*)\]\([^)]*\)/g
const URL_PATTERN = /^https?:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/
const SCHEMELESS = /^[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/
const IMAGE_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|jpeg|gif|webp|svg)$/
const LOGO_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(svg|png|webp|ico)$/
const FONT_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.woff2$/
const BACKGROUND_IMAGE_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(png|jpg|jpeg|webp)$/
const THEME_FILE = /^[a-z0-9]+([._-][a-z0-9]+)*\.(svg|png|jpg|jpeg|webp|ico|woff2)$/

export function isId(value: unknown): value is TreeId | NodeId {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64 && ID.test(value)
}

export function asTreeId(value: string): TreeId {
  if (!isId(value)) throw new Error(`Invalid TreeId: "${value}"`)
  return value as TreeId
}

export function asNodeId(value: string): NodeId {
  if (!isId(value)) throw new Error(`Invalid NodeId: "${value}"`)
  return value as NodeId
}

export function asLanguageTag(value: string): LanguageTag {
  if (!isLanguageTag(value)) throw new Error(`Invalid LanguageTag: "${value}"`)
  return value as LanguageTag
}

export function isLocalRef(value: unknown): value is NodeId {
  return isId(value)
}

export function isExternalRef(value: unknown): value is `${TreeId}:${NodeId}` {
  if (typeof value !== 'string') return false
  const colon = value.indexOf(':')
  if (colon <= 0 || colon !== value.lastIndexOf(':')) return false
  return isId(value.slice(0, colon)) && isId(value.slice(colon + 1))
}

export function isRelationTarget(value: unknown): value is string {
  return isLocalRef(value) || isExternalRef(value)
}

export function formatExternalRef(treeId: TreeId, nodeId: NodeId): `${TreeId}:${NodeId}` {
  return `${treeId}:${nodeId}`
}

export function parseRelationTarget(value: unknown): RelationTarget | null {
  if (typeof value !== 'string') return null
  if (isId(value)) return { kind: 'local', nodeId: value as NodeId }
  const colon = value.indexOf(':')
  if (colon <= 0 || colon !== value.lastIndexOf(':')) return null
  const treePart = value.slice(0, colon)
  const nodePart = value.slice(colon + 1)
  if (!isId(treePart) || !isId(nodePart)) return null
  const treeId = treePart as TreeId
  const nodeId = nodePart as NodeId
  return { kind: 'external', treeId, nodeId, ref: `${treeId}:${nodeId}` }
}

export function isUrl(value: unknown): value is string {
  return typeof value === 'string' && URL_PATTERN.test(value)
}

export function linkOf(text: string): string | null {
  const typed = text.trim()
  if (URL_PATTERN.test(typed)) return typed
  if (typed.includes('://') || !SCHEMELESS.test(typed)) return null
  const link = `https://${typed}`
  return URL_PATTERN.test(link) ? link : null
}

export function refusedInFamily(name: string): boolean {
  return REFUSED_IN_FAMILY.test(name)
}

export function isLanguageTag(value: unknown): value is LanguageTag {
  return typeof value === 'string' && LANGUAGE_TAG.test(value)
}

export function isImageFile(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 5 && value.length <= 128 && IMAGE_FILE.test(value)
}

export function isLogoFile(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && LOGO_FILE.test(value)
}

export function isFontFile(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && FONT_FILE.test(value)
}

export function isBackgroundImageFile(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && BACKGROUND_IMAGE_FILE.test(value)
}

export function isThemeFile(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 128 && THEME_FILE.test(value)
}

export function countedText(text: string): string {
  return text.trim().replace(MARKDOWN_LINK, '$1')
}

export function countedLength(text: string): number {
  return [...countedText(text)].length
}

export function tagKey(text: string): string {
  return text.trim().normalize('NFC').toLowerCase()
}
