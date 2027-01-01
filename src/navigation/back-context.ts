export type RouteContext = 'public' | 'admin' | 'editor' | 'preview'

export interface BackResolutionInput {
  readonly currentPath: string
  readonly fromParam?: string | null
  readonly referrerPath?: string | null
  readonly fallbackHref: string
  readonly fallbackLabel: string
  readonly returnLabel?: string
  readonly context: RouteContext
}

export interface ResolvedBackTarget {
  readonly href: string
  readonly ariaLabel: string
  readonly source: 'from-param' | 'referrer' | 'fallback'
}

const PLACEHOLDER_ORIGIN = 'https://elsa.invalid'
const MAX_RETURN_PATH_LENGTH = 2048
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/

function normalizePathname(pathname: string): string {
  if (pathname === '/') return '/'
  return pathname.replace(/\/+$/, '') || '/'
}

function isAdminPath(pathname: string): boolean {
  const lower = pathname.toLowerCase()
  return lower === '/admin' || lower.startsWith('/admin/')
}

function isAdminApiPath(pathname: string): boolean {
  const lower = pathname.toLowerCase()
  return lower === '/admin/api' || lower.startsWith('/admin/api/')
}

function isPreviewPath(pathname: string): boolean {
  const lower = pathname.toLowerCase()
  return lower === '/admin/preview' || lower.startsWith('/admin/preview/')
}

function stripFromParam(cleanPath: string): string {
  const parsed = new URL(cleanPath, PLACEHOLDER_ORIGIN)
  parsed.searchParams.delete('from')
  return parsed.pathname + parsed.search
}

export function sanitizeReturnPath(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  if (raw.length === 0 || raw.length > MAX_RETURN_PATH_LENGTH) return null
  if (CONTROL_OR_BACKSLASH.test(raw)) return null
  if (!raw.startsWith('/') || raw.startsWith('//')) return null

  let parsed: URL
  try {
    parsed = new URL(raw, PLACEHOLDER_ORIGIN)
  } catch {
    return null
  }
  if (parsed.origin !== PLACEHOLDER_ORIGIN) return null
  if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return null
  if (isAdminApiPath(parsed.pathname)) return null

  const candidate = parsed.pathname + parsed.search
  let reparsed: URL
  try {
    reparsed = new URL(candidate, PLACEHOLDER_ORIGIN)
  } catch {
    return null
  }
  if (reparsed.origin !== PLACEHOLDER_ORIGIN) return null
  if (!reparsed.pathname.startsWith('/') || reparsed.pathname.startsWith('//')) return null
  if (isAdminApiPath(reparsed.pathname)) return null

  return candidate
}

export function sameOriginReferrerPath(
  referer: string | null | undefined,
  expectedHost: string | null | undefined,
): string | null {
  if (!referer || !expectedHost) return null
  let parsed: URL
  try {
    parsed = new URL(referer)
  } catch {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (parsed.host.toLowerCase() !== expectedHost.trim().toLowerCase()) return null
  return sanitizeReturnPath(parsed.pathname + parsed.search)
}

export function withFromParam(targetHref: string, currentPath: string): string {
  const safeTarget = sanitizeReturnPath(targetHref)
  if (!safeTarget) return targetHref
  const safeCurrent = sanitizeReturnPath(currentPath)
  if (!safeCurrent) return targetHref

  const cleanedCurrent = stripFromParam(safeCurrent)
  const targetUrl = new URL(safeTarget, PLACEHOLDER_ORIGIN)
  const currentUrl = new URL(cleanedCurrent, PLACEHOLDER_ORIGIN)
  if (normalizePathname(targetUrl.pathname) === normalizePathname(currentUrl.pathname)) {
    return targetHref
  }

  targetUrl.searchParams.set('from', cleanedCurrent)
  return targetUrl.pathname + targetUrl.search
}

export function extractFromParam(requestPath: string | null | undefined): string | null {
  if (!requestPath) return null
  const queryStart = requestPath.indexOf('?')
  if (queryStart < 0) return null
  return sanitizeReturnPath(new URLSearchParams(requestPath.slice(queryStart + 1)).get('from'))
}

export function withPreservedFrom(targetHref: string, rawFrom: string | null | undefined): string {
  const safeFrom = sanitizeReturnPath(rawFrom)
  if (!safeFrom) return targetHref
  const safeTarget = sanitizeReturnPath(targetHref)
  if (!safeTarget) return targetHref
  const targetUrl = new URL(safeTarget, PLACEHOLDER_ORIGIN)
  const fromUrl = new URL(safeFrom, PLACEHOLDER_ORIGIN)
  if (normalizePathname(targetUrl.pathname) === normalizePathname(fromUrl.pathname)) {
    return targetHref
  }
  targetUrl.searchParams.set('from', stripFromParam(safeFrom))
  return targetUrl.pathname + targetUrl.search
}

function isAllowedCandidate(
  candidate: string,
  currentPathname: string,
  context: RouteContext,
  fromExplicit: boolean,
): boolean {
  const parsed = new URL(candidate, PLACEHOLDER_ORIGIN)
  if (parsed.origin !== PLACEHOLDER_ORIGIN) return false
  const candidatePathname = normalizePathname(parsed.pathname)
  if (candidatePathname === currentPathname) return false
  if (isAdminApiPath(candidatePathname)) return false

  switch (context) {
    case 'admin':
      if (!isAdminPath(candidatePathname)) return false
      if (isPreviewPath(candidatePathname) && !fromExplicit) return false
      return true
    case 'editor':
      if (!isAdminPath(candidatePathname)) return false
      if (isPreviewPath(candidatePathname) && !fromExplicit) return false
      if (!fromExplicit && candidatePathname !== '/admin' && !candidatePathname.startsWith('/admin/trees/')) {
        return false
      }
      return true
    case 'preview':
      if (!isAdminPath(candidatePathname)) return false
      if (isPreviewPath(candidatePathname)) return false
      return true
    case 'public':
      return !isAdminPath(candidatePathname)
  }
}

export function resolvePageBackTarget(input: BackResolutionInput): ResolvedBackTarget {
  const safeCurrent = sanitizeReturnPath(input.currentPath)
  const currentPathname = safeCurrent
    ? normalizePathname(new URL(safeCurrent, PLACEHOLDER_ORIGIN).pathname)
    : '/'
  const returnLabel = input.returnLabel ?? input.fallbackLabel

  const from = sanitizeReturnPath(input.fromParam)
  if (from && isAllowedCandidate(from, currentPathname, input.context, true)) {
    return { href: from, ariaLabel: returnLabel, source: 'from-param' }
  }

  const referrer = sanitizeReturnPath(input.referrerPath)
  if (referrer && isAllowedCandidate(referrer, currentPathname, input.context, false)) {
    return { href: referrer, ariaLabel: returnLabel, source: 'referrer' }
  }

  return {
    href: input.fallbackHref,
    ariaLabel: input.fallbackLabel,
    source: 'fallback',
  }
}
