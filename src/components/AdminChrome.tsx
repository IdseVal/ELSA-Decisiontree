import { headers } from 'next/headers'
import { chrome, type ChromeLanguage } from '../chrome.ts'
import { LogoutButton } from '../editor/LogoutButton.tsx'
import { extractFromParam, withFromParam, withPreservedFrom } from '../navigation/back-context.ts'
import type { Account } from '../store/accounts.ts'
import { adminHref, overviewHref, REQUEST_PATH_HEADER, requested } from '../url.ts'
import { ChromeLanguageSwitch } from './LanguageSwitch.tsx'
import { SiteHeader } from './SiteHeader.tsx'

export type AdminActiveNav = 'admin' | 'account' | 'accounts' | 'labs' | null

export interface AdminHeaderBarProps {
  lang: ChromeLanguage
  account: Account | null
  currentPath: string
  activeNav?: AdminActiveNav
  website?: boolean
}

export function AdminHeaderBar({
  lang,
  account,
  currentPath,
  activeNav = null,
  website = true,
}: AdminHeaderBarProps) {
  const ui = chrome(lang)
  const pathname = requested(currentPath).path
  const existingFrom = extractFromParam(currentPath)

  const languageHref = (language: ChromeLanguage): string =>
    withPreservedFrom(adminHref(pathname, language), existingFrom)

  const subPageHref = (targetPath: string): string => {
    const base = adminHref(targetPath, lang)
    return pathname === '/admin' ? base : withFromParam(base, currentPath)
  }

  return (
    <SiteHeader
      lang={lang}
      editorUi
      className={activeNav === 'admin' ? 'admin-chrome admin-home' : 'admin-chrome'}
      controls={
        <>
          <ChromeLanguageSwitch lang={lang} href={languageHref} />
          {account ? (
            <nav className="admin-nav" aria-label={ui.account}>
              <a
                className="admin-link"
                href={adminHref('/admin', lang)}
                aria-current={activeNav === 'admin' ? 'page' : undefined}
              >
                {ui.editor}
              </a>
              <a
                className="admin-link"
                href={subPageHref('/admin/account')}
                title={account.name}
                aria-current={activeNav === 'account' ? 'page' : undefined}
              >
                {ui.account}
              </a>
              {account.administrator && (
                <>
                  <a
                    className="admin-link"
                    href={subPageHref('/admin/accounts')}
                    aria-current={activeNav === 'accounts' ? 'page' : undefined}
                  >
                    {ui.accounts}
                  </a>
                  <a
                    className="admin-link"
                    href={subPageHref('/admin/labs')}
                    aria-current={activeNav === 'labs' ? 'page' : undefined}
                  >
                    {ui.labs}
                  </a>
                </>
              )}
              {website && (
                <a className="admin-link" href={overviewHref(lang)}>
                  {ui.website}
                </a>
              )}
            </nav>
          ) : (
            website && (
              <a className="admin-link" href={overviewHref(lang)}>
                {ui.website}
              </a>
            )
          )}
        </>
      }
      logout={account ? <LogoutButton label={ui.logout} to={adminHref('/admin', lang)} /> : undefined}
    />
  )
}

export async function AdminChrome({
  lang,
  account,
  website = true,
  activeNav = null,
}: {
  lang: ChromeLanguage
  account: Account | null
  website?: boolean
  activeNav?: AdminActiveNav
}) {
  const currentPath = (await headers()).get(REQUEST_PATH_HEADER) ?? '/admin'
  return (
    <AdminHeaderBar
      lang={lang}
      account={account}
      currentPath={currentPath}
      activeNav={activeNav}
      website={website}
    />
  )
}
