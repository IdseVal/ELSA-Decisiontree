import { describe, expect, test } from 'vitest'
import {
  extractFromParam,
  resolvePageBackTarget,
  sameOriginReferrerPath,
  sanitizeReturnPath,
  withFromParam,
  withPreservedFrom,
} from '../src/navigation/back-context.ts'

describe('sanitizeReturnPath', () => {
  test('accepts clean relative paths with query parameters and strips hash fragments', () => {
    expect(sanitizeReturnPath('/admin')).toBe('/admin')
    expect(sanitizeReturnPath('/admin/trees/ai-act/start?lang=nl')).toBe('/admin/trees/ai-act/start?lang=nl')
    expect(sanitizeReturnPath('/?lab=agrifood&q=ai')).toBe('/?lab=agrifood&q=ai')
    expect(sanitizeReturnPath('/admin/account#password')).toBe('/admin/account')
  })

  test('rejects open redirects, protocols, backslashes, control characters, and /admin/api endpoints', () => {
    for (const bad of [
      null,
      undefined,
      '',
      '   ',
      'https://evil.example/admin',
      'http://evil.example/',
      '//evil.example/admin',
      '///evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'admin/account',
      '/admin/api/logout',
      '/admin/api/accounts',
      '/admin/api',
      '/ADMIN/api/logout',
      '/Admin/API/accounts',
      '/admin\r\nSet-Cookie: x=1',
      '/admin/\u0000evil',
      '/.//evil.example',
      '/a/..//evil.example',
      '/%2e//evil.example',
      '/%2e%2e//evil.example',
      '/.//evil.example/admin',
      '/a/..//evil.example/admin/trees/ai-act/start',
    ]) {
      expect(sanitizeReturnPath(bad), String(bad)).toBeNull()
    }
  })
})

describe('sameOriginReferrerPath', () => {
  test('extracts pathname and search when Referer matches the request host', () => {
    expect(sameOriginReferrerPath('https://elsa.example.org/admin/trees/ai-act/start?lang=nl', 'elsa.example.org')).toBe(
      '/admin/trees/ai-act/start?lang=nl',
    )
    expect(sameOriginReferrerPath('http://127.0.0.1:3000/?lab=lab-1&q=risk', '127.0.0.1:3000')).toBe(
      '/?lab=lab-1&q=risk',
    )
  })

  test('rejects cross-origin referrers, missing host, and API paths', () => {
    expect(sameOriginReferrerPath('https://evil.example/admin', 'elsa.example.org')).toBeNull()
    expect(sameOriginReferrerPath('https://elsa.example.org/admin', null)).toBeNull()
    expect(sameOriginReferrerPath('https://elsa.example.org/admin/api/logout', 'elsa.example.org')).toBeNull()
    expect(sameOriginReferrerPath('not-a-url', 'elsa.example.org')).toBeNull()
  })
})

describe('withFromParam', () => {
  test('attaches cleaned current path without nesting existing from parameters', () => {
    expect(withFromParam('/admin/account', '/admin')).toBe('/admin/account?from=%2Fadmin')
    expect(withFromParam('/admin/account?lang=nl', '/admin/trees/ai-act/start?lang=nl')).toBe(
      '/admin/account?lang=nl&from=%2Fadmin%2Ftrees%2Fai-act%2Fstart%3Flang%3Dnl',
    )
    expect(withFromParam('/admin/labs', '/admin/account?from=%2Fadmin&lang=nl')).toBe(
      '/admin/labs?from=%2Fadmin%2Faccount%3Flang%3Dnl',
    )
  })

  test('does not append self-loop or unsafe from values', () => {
    expect(withFromParam('/admin/account?lang=nl', '/admin/account')).toBe('/admin/account?lang=nl')
    expect(withFromParam('/admin/account', '//evil.example')).toBe('/admin/account')
    expect(withFromParam('/admin/account', '/admin/api/logout')).toBe('/admin/account')
  })

  test('extracts and preserves safe from parameter across language switches without self-loops', () => {
    const extracted = extractFromParam('/admin/account?from=%2Fadmin%2Ftrees%2Fai-act%2Fstart')
    expect(extracted).toBe('/admin/trees/ai-act/start')
    expect(withPreservedFrom('/admin/account?lang=nl', extracted)).toBe(
      '/admin/account?lang=nl&from=%2Fadmin%2Ftrees%2Fai-act%2Fstart',
    )
    expect(withPreservedFrom('/admin/account?lang=nl', '/admin/account')).toBe('/admin/account?lang=nl')
    expect(extractFromParam('/admin/account?from=//evil.example')).toBeNull()
  })
})

describe('resolvePageBackTarget', () => {
  test('returns editor user from /admin/account back to /admin/trees/<id>/<node>', () => {
    const resolved = resolvePageBackTarget({
      currentPath: '/admin/account',
      fromParam: '/admin/trees/ai-act-example/start?lang=nl',
      referrerPath: '/admin',
      fallbackHref: '/admin',
      fallbackLabel: 'Back to Editor',
      context: 'admin',
    })
    expect(resolved).toEqual({
      href: '/admin/trees/ai-act-example/start?lang=nl',
      ariaLabel: 'Back to Editor',
      source: 'from-param',
    })
  })

  test('never kicks /admin/account or editor users out to the public website', () => {
    const fromPublic = resolvePageBackTarget({
      currentPath: '/admin/account',
      fromParam: '/ai-act-example/start',
      referrerPath: '/',
      fallbackHref: '/admin',
      fallbackLabel: 'Back to Editor',
      context: 'admin',
    })
    expect(fromPublic).toEqual({
      href: '/admin',
      ariaLabel: 'Back to Editor',
      source: 'fallback',
    })

    const editorDirect = resolvePageBackTarget({
      currentPath: '/admin/trees/ai-act-example/start',
      fromParam: '/',
      referrerPath: '/ai-act-example',
      fallbackHref: '/admin',
      fallbackLabel: 'Back to Editor',
      context: 'editor',
    })
    expect(editorDirect).toEqual({
      href: '/admin',
      ariaLabel: 'Back to Editor',
      source: 'fallback',
    })
    const editorFromAccountReferrer = resolvePageBackTarget({
      currentPath: '/admin/trees/ai-act-example/start',
      fromParam: null,
      referrerPath: '/admin/account',
      fallbackHref: '/admin',
      fallbackLabel: 'Back to Editor',
      context: 'editor',
    })
    expect(editorFromAccountReferrer).toEqual({
      href: '/admin',
      ariaLabel: 'Back to Editor',
      source: 'fallback',
    })
  })

  test('rejects same-pathname language-switch self-loops', () => {
    const resolved = resolvePageBackTarget({
      currentPath: '/admin/account?lang=nl',
      fromParam: null,
      referrerPath: '/admin/account',
      fallbackHref: '/admin?lang=nl',
      fallbackLabel: 'Terug naar Editor',
      context: 'admin',
    })
    expect(resolved).toEqual({
      href: '/admin?lang=nl',
      ariaLabel: 'Terug naar Editor',
      source: 'fallback',
    })
  })

  test('preserves filtered Overview query parameters on public sub-pages and never links to /admin', () => {
    const fromFiltered = resolvePageBackTarget({
      currentPath: '/ai-act-example',
      fromParam: null,
      referrerPath: '/?lab=agrifood&q=ai',
      fallbackHref: '/',
      fallbackLabel: 'Back to All decision trees',
      context: 'public',
    })
    expect(fromFiltered).toEqual({
      href: '/?lab=agrifood&q=ai',
      ariaLabel: 'Back to All decision trees',
      source: 'referrer',
    })

    const fromAdmin = resolvePageBackTarget({
      currentPath: '/ai-act-example',
      fromParam: '/admin/trees/ai-act-example/start',
      referrerPath: '/admin',
      fallbackHref: '/',
      fallbackLabel: 'Back to All decision trees',
      context: 'public',
    })
    expect(fromAdmin).toEqual({
      href: '/',
      ariaLabel: 'Back to All decision trees',
      source: 'fallback',
    })
  })

  test('returns preview pages to their corresponding editor step and ignores preview-to-preview referrers', () => {
    const fromPreviewStep = resolvePageBackTarget({
      currentPath: '/admin/preview/hidden-draft/start/step-2',
      fromParam: null,
      referrerPath: '/admin/preview/hidden-draft/start',
      fallbackHref: '/admin/trees/hidden-draft/start/step-2',
      fallbackLabel: 'Back to the editor',
      context: 'preview',
    })
    expect(fromPreviewStep).toEqual({
      href: '/admin/trees/hidden-draft/start/step-2',
      ariaLabel: 'Back to the editor',
      source: 'fallback',
    })

    const withExplicitEditorFrom = resolvePageBackTarget({
      currentPath: '/admin/preview/hidden-draft/start',
      fromParam: '/admin/trees/hidden-draft/start?lang=nl',
      referrerPath: null,
      fallbackHref: '/admin/trees/hidden-draft/start',
      fallbackLabel: 'Back to the editor',
      context: 'preview',
    })
    expect(withExplicitEditorFrom).toEqual({
      href: '/admin/trees/hidden-draft/start?lang=nl',
      ariaLabel: 'Back to the editor',
      source: 'from-param',
    })
  })

  test('rejects dot-segment protocol-relative open redirects across all route contexts', () => {
    const payloads = [
      '/.//evil.example',
      '/a/..//evil.example',
      '/%2e//evil.example',
      '/%2e%2e//evil.example',
      '/.//evil.example/admin',
    ]

    const cases = [
      {
        context: 'public' as const,
        currentPath: '/ai-act-example/start',
        fallbackHref: '/',
        fallbackLabel: 'Back to All decision trees',
      },
      {
        context: 'admin' as const,
        currentPath: '/admin/account',
        fallbackHref: '/admin',
        fallbackLabel: 'Back to Editor',
      },
      {
        context: 'editor' as const,
        currentPath: '/admin/trees/ai-act-example/start',
        fallbackHref: '/admin',
        fallbackLabel: 'Back to Editor',
      },
      {
        context: 'preview' as const,
        currentPath: '/admin/preview/ai-act-example/start',
        fallbackHref: '/admin/trees/ai-act-example/start',
        fallbackLabel: 'Back to the editor',
      },
    ]

    for (const c of cases) {
      for (const payload of payloads) {
        const fromResult = resolvePageBackTarget({
          currentPath: c.currentPath,
          fromParam: payload,
          referrerPath: null,
          fallbackHref: c.fallbackHref,
          fallbackLabel: c.fallbackLabel,
          context: c.context,
        })
        expect(fromResult, `${c.context} fromParam=${payload}`).toEqual({
          href: c.fallbackHref,
          ariaLabel: c.fallbackLabel,
          source: 'fallback',
        })

        const refResult = resolvePageBackTarget({
          currentPath: c.currentPath,
          fromParam: null,
          referrerPath: payload,
          fallbackHref: c.fallbackHref,
          fallbackLabel: c.fallbackLabel,
          context: c.context,
        })
        expect(refResult, `${c.context} referrerPath=${payload}`).toEqual({
          href: c.fallbackHref,
          ariaLabel: c.fallbackLabel,
          source: 'fallback',
        })
      }
    }
  })

  test('enforces case-insensitive admin and preview path guards', () => {
    const publicTarget = resolvePageBackTarget({
      currentPath: '/ai-act-example',
      fromParam: '/ADMIN/trees/ai-act-example/start',
      referrerPath: '/Admin',
      fallbackHref: '/',
      fallbackLabel: 'Back to All decision trees',
      context: 'public',
    })
    expect(publicTarget).toEqual({
      href: '/',
      ariaLabel: 'Back to All decision trees',
      source: 'fallback',
    })

    const previewTarget = resolvePageBackTarget({
      currentPath: '/admin/preview/hidden-draft/start/step-2',
      fromParam: '/ADMIN/PREVIEW/hidden-draft/start',
      referrerPath: null,
      fallbackHref: '/admin/trees/hidden-draft/start/step-2',
      fallbackLabel: 'Back to the editor',
      context: 'preview',
    })
    expect(previewTarget).toEqual({
      href: '/admin/trees/hidden-draft/start/step-2',
      ariaLabel: 'Back to the editor',
      source: 'fallback',
    })
  })
})
