// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { AdminHeaderBar } from '../src/components/AdminChrome.tsx'
import { NodeChrome } from '../src/components/NodeChrome.tsx'
import { PageBackButton } from '../src/components/PageBackButton.tsx'
import { SiteHeader } from '../src/components/SiteHeader.tsx'
import { StartPage } from '../src/components/StartPage.tsx'
import { LogoutButton } from '../src/editor/LogoutButton.tsx'
import type { Account } from '../src/store/accounts.ts'
import type { LanguageTag, Manifest, NodeId, TreeId } from '../src/tree/types.ts'

function parseHtml(markup: string): Document {
  return new DOMParser().parseFromString(markup, 'text/html')
}

const CREATOR: Account = {
  id: 'creator-1',
  name: 'Anna de Vries',
  email: 'anna@example.org',
  labId: null,
  passwordHash: 'hash',
  active: true,
  administrator: false,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const ADMIN: Account = {
  ...CREATOR,
  id: 'admin-1',
  name: 'Site Admin',
  email: 'admin@example.org',
  administrator: true,
}

describe('SiteHeader unified header contract', () => {
  test('renders clickable ELSA Decisiontree brand link to / with zero back arrows inside header', () => {
    const html = renderToStaticMarkup(
      <SiteHeader
        lang="en"
        controls={<a href="/admin">Editor</a>}
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!

    expect(header).not.toBeNull()
    expect(header.className).toContain('min-h-14')
    expect(header.className).toContain('sm:min-h-16')
    expect(header.className).toContain('sticky')
    expect(header.className).toContain('backdrop-blur-md')
    expect(header.querySelector('.back-to-overview')).toBeNull()
    expect(header.querySelector('[data-page-back]')).toBeNull()

    const brand = header.querySelector<HTMLAnchorElement>('[data-brand-home]')!
    expect(brand).not.toBeNull()
    expect(brand.getAttribute('href')).toBe('/')
    expect(brand.textContent).toBe('ELSA Decisiontree')
  })

  test('preserves Dutch overview href on brand link and renders tree mark beside a hairline divider', () => {
    const html = renderToStaticMarkup(
      <SiteHeader
        lang="nl"
        treeMark={<span className="tree-title">AI-verordening</span>}
        controls={<a href="/admin?lang=nl">Editor</a>}
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!
    const brand = header.querySelector<HTMLAnchorElement>('[data-brand-home]')!

    expect(brand.getAttribute('href')).toBe('/?lang=nl')
    expect(brand.textContent).toBe('ELSA Decisiontree')
    expect(header.querySelector('.brand-divider')).not.toBeNull()
    expect(header.querySelector('.tree-title')?.textContent).toBe('AI-verordening')
  })

  test('always places LogoutButton as the final focusable control at the outer right edge', () => {
    const html = renderToStaticMarkup(
      <SiteHeader
        lang="en"
        editorUi
        controls={
          <nav className="admin-nav">
            <a href="/admin">Editor</a>
            <a href="/admin/account">Account</a>
            <a href="/">Website</a>
          </nav>
        }
        logout={<LogoutButton label="Log out" to="/admin" />}
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!
    expect(header.hasAttribute('data-editor-ui')).toBe(true)

    const focusables = [...header.querySelectorAll('a, button')]
    const last = focusables[focusables.length - 1]!
    expect(last.tagName).toBe('BUTTON')
    expect(last.hasAttribute('data-logout-button')).toBe(true)
    expect(last.textContent).toContain('Log out')
    expect(last.className).toContain('bg-elsa-wash-danger')
    expect(last.className).toContain('text-elsa-danger-read')
    expect(last.className).toContain('hover:bg-elsa-danger')
    expect(last.className).toContain('hover:text-elsa-on-danger')
    expect(last.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })
})

describe('AdminHeaderBar navigation, RBAC visibility, and non-admin /admin link', () => {
  test('non-admin account on /admin/account sees explicit Editor (/admin) link, Account active, Website, and outer-right Logout', () => {
    const html = renderToStaticMarkup(
      <AdminHeaderBar
        lang="en"
        account={CREATOR}
        currentPath="/admin/account?from=%2Fadmin%2Ftrees%2Fai-act%2Fstart"
        activeNav="account"
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!
    expect(header.hasAttribute('data-editor-ui')).toBe(true)
    expect(header.querySelector('.back-to-overview')).toBeNull()
    expect(header.querySelector('[data-page-back]')).toBeNull()

    const navLinks = [...header.querySelectorAll<HTMLAnchorElement>('.admin-nav a')].map((a) => ({
      text: a.textContent?.trim(),
      href: a.getAttribute('href'),
      current: a.getAttribute('aria-current'),
    }))
    expect(navLinks).toEqual([
      { text: 'Editor', href: '/admin', current: null },
      { text: 'Account', href: '/admin/account', current: 'page' },
      { text: 'Website', href: '/', current: null },
    ])

    const langSwitchLink = header.querySelector<HTMLAnchorElement>('.language-switch a')!
    expect(langSwitchLink.getAttribute('href')).toBe(
      '/admin/account?lang=nl&from=%2Fadmin%2Ftrees%2Fai-act%2Fstart',
    )

    const allControls = [...header.querySelectorAll('a, button')]
    expect(allControls[allControls.length - 1]?.hasAttribute('data-logout-button')).toBe(true)
  })

  test('administrator on /admin sees Editor (active), Account, Accounts, Labs, Website, and outer-right Logout', () => {
    const html = renderToStaticMarkup(
      <AdminHeaderBar
        lang="nl"
        account={ADMIN}
        currentPath="/admin?lang=nl"
        activeNav="admin"
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!

    const navLinks = [...header.querySelectorAll<HTMLAnchorElement>('.admin-nav a')].map((a) => ({
      text: a.textContent?.trim(),
      href: a.getAttribute('href'),
      current: a.getAttribute('aria-current'),
    }))
    expect(navLinks).toEqual([
      { text: 'Editor', href: '/admin?lang=nl', current: 'page' },
      { text: 'Account', href: '/admin/account?lang=nl', current: null },
      { text: 'Accounts', href: '/admin/accounts?lang=nl', current: null },
      { text: 'Labs', href: '/admin/labs?lang=nl', current: null },
      { text: 'Website', href: '/?lang=nl', current: null },
    ])

    const allControls = [...header.querySelectorAll('a, button')]
    const last = allControls[allControls.length - 1]!
    expect(last.hasAttribute('data-logout-button')).toBe(true)
    expect(last.textContent).toContain('Uitloggen')
  })

  test('sub-page navigation from /admin/labs attaches ?from=/admin/labs to Account and Accounts links', () => {
    const html = renderToStaticMarkup(
      <AdminHeaderBar
        lang="en"
        account={ADMIN}
        currentPath="/admin/labs"
        activeNav="labs"
      />,
    )
    const doc = parseHtml(html)
    const accountLink = doc.querySelector<HTMLAnchorElement>('.admin-nav a[href^="/admin/account"]')!
    expect(accountLink.getAttribute('href')).toBe('/admin/account?from=%2Fadmin%2Flabs')
  })

  test('anonymous login header shows brand, language switch, Website, and zero Logout button', () => {
    const html = renderToStaticMarkup(
      <AdminHeaderBar
        lang="en"
        account={null}
        currentPath="/admin"
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!

    expect(header.querySelector('[data-brand-home]')?.getAttribute('href')).toBe('/')
    expect(header.querySelector('[data-logout-button]')).toBeNull()
    expect(header.querySelector('a[href="/"]')).not.toBeNull()
  })
})

describe('PageBackButton contract', () => {
  test('renders semantic top-left link with ArrowLeft icon, localised label, and accessible aria-label', () => {
    const enHtml = renderToStaticMarkup(
      <PageBackButton href="/admin/trees/ai-act/start" lang="en" ariaLabel="Back to Editor" editorUi />,
    )
    const enDoc = parseHtml(enHtml)
    const enLink = enDoc.querySelector<HTMLAnchorElement>('[data-page-back]')!
    expect(enLink.getAttribute('href')).toBe('/admin/trees/ai-act/start')
    expect(enLink.getAttribute('aria-label')).toBe('Back to Editor')
    expect(enLink.textContent).toContain('Back')
    expect(enLink.hasAttribute('data-editor-ui')).toBe(true)
    expect(enLink.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')

    const nlHtml = renderToStaticMarkup(
      <PageBackButton href="/?lang=nl" lang="nl" ariaLabel="Terug naar Alle beslisbomen" />,
    )
    const nlDoc = parseHtml(nlHtml)
    const nlLink = nlDoc.querySelector<HTMLAnchorElement>('[data-page-back]')!
    expect(nlLink.getAttribute('href')).toBe('/?lang=nl')
    expect(nlLink.getAttribute('aria-label')).toBe('Terug naar Alle beslisbomen')
    expect(nlLink.textContent).toContain('Terug')
    expect(nlLink.hasAttribute('data-editor-ui')).toBe(false)
  })
})

const SAMPLE_TREE: { id: TreeId; manifest: Manifest } = {
  id: 'sample-tree' as TreeId,
  manifest: {
    format: 'elsa-graph/1',
    languages: ['en', 'nl'] as LanguageTag[],
    defaultLanguage: 'en' as LanguageTag,
    root: 'start' as NodeId,
    title: { en: 'Sample AI Act Tree', nl: 'Voorbeeld AI-boom' },
    metadata: { version: '1.0' },
    startPage: {
      title: { en: 'Welcome Cover', nl: 'Welkomstpagina' },
      description: { en: 'Intro.', nl: 'Inleiding.' },
      explainers: [],
    },
  },
}

describe('NodeChrome and StartPage V2.1 header and page-back placement', () => {
  test('NodeChrome renders clickable ELSA Decisiontree brand home and zero back arrow in header', () => {
    const html = renderToStaticMarkup(
      <NodeChrome
        tree={SAMPLE_TREE}
        address={{
          treeId: 'sample-tree',
          trail: [],
          nodeId: 'start',
          lang: 'en',
          defaultLang: 'en',
        }}
        authors={['Anna de Vries']}
        shareAndEditor
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!

    expect(header.querySelector('.back-to-overview')).toBeNull()
    expect(header.querySelector('[data-page-back]')).toBeNull()
    expect(header.querySelector('[data-brand-home]')?.getAttribute('href')).toBe('/')
    expect(header.querySelector('[data-brand-home]')?.textContent).toBe('ELSA Decisiontree')
    expect(header.querySelector('.brand-divider')).not.toBeNull()
    expect(header.querySelector('.tree-title')?.textContent).toBe('Sample AI Act Tree')
  })

  test('NodeChrome preview mode puts Back to the editor and outer-right Logout inside header', () => {
    const html = renderToStaticMarkup(
      <NodeChrome
        tree={SAMPLE_TREE}
        address={{
          treeId: 'sample-tree',
          trail: [],
          nodeId: 'start',
          lang: 'en',
          defaultLang: 'en',
        }}
        authors={['Anna de Vries']}
        shareAndEditor={false}
        previewBackHref="/admin/trees/sample-tree/start"
        logout={<LogoutButton label="Log out" to="/admin" editorUi />}
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!
    const focusables = [...header.querySelectorAll('a, button')]
    const last = focusables[focusables.length - 1]!

    expect(header.querySelector('a[href="/admin/trees/sample-tree/start"]')?.textContent).toBe(
      'Back to the editor',
    )
    expect(last.hasAttribute('data-logout-button')).toBe(true)
    expect(last.hasAttribute('data-editor-ui')).toBe(true)
  })

  test('StartPage renders zero back arrow in header and mounts PageBackButton outside header inside main', () => {
    const html = renderToStaticMarkup(
      <StartPage
        tree={SAMPLE_TREE}
        lang="en"
        authors={['Anna de Vries']}
        overviewHref="/"
        startHref="/sample-tree/start"
        langHref={(l) => (l === 'en' ? '/sample-tree' : `/sample-tree?lang=${l}`)}
        shareAndEditor
      />,
    )
    const doc = parseHtml(html)
    const header = doc.querySelector('header')!
    const main = doc.querySelector('main')!

    expect(header.querySelector('.back-to-overview')).toBeNull()
    expect(header.querySelector('[data-page-back]')).toBeNull()
    expect(header.querySelector('[data-brand-home]')?.getAttribute('href')).toBe('/')
    expect(main.querySelector('[data-page-back]')?.getAttribute('href')).toBe('/')
  })
})
