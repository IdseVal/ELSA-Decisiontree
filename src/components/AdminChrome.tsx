import { headers } from 'next/headers'
import { chrome, type ChromeLanguage } from '../chrome.ts'
import { LogoutButton } from '../editor/LogoutButton.tsx'
import type { Account } from '../store/accounts.ts'
import { adminHref, overviewHref, REQUEST_PATH_HEADER, requested } from '../url.ts'
import { BackToOverview } from './BackToOverview.tsx'
import { ChromeLanguageSwitch } from './LanguageSwitch.tsx'

export async function AdminChrome({
  lang,
  account,
  website = false,
  back = false,
}: {
  lang: ChromeLanguage
  account: Account | null
  website?: boolean
  back?: boolean
}) {
  const ui = chrome(lang)
  const here = requested((await headers()).get(REQUEST_PATH_HEADER)).path
  return (
    <header className={website ? 'page-chrome admin-chrome admin-home' : 'page-chrome admin-chrome'}>
      {back ? (
        <div className="page-brand">
          <BackToOverview href={adminHref('/admin', lang)} lang={lang} />
          <span className="tree-title">{ui.siteTitle}</span>
        </div>
      ) : (
        <span className="tree-title">{ui.siteTitle}</span>
      )}
      <div className="page-controls">
        <ChromeLanguageSwitch lang={lang} href={(language) => adminHref(here, language)} />
        {account && (
          <nav className="admin-nav" aria-label={ui.account}>
            <a className="admin-link" href={adminHref('/admin/account', lang)} title={account.name}>
              {ui.account}
            </a>
            {account.administrator && (
              <>
                <a className="admin-link" href={adminHref('/admin/accounts', lang)}>
                  {ui.accounts}
                </a>
                <a className="admin-link" href={adminHref('/admin/labs', lang)}>
                  {ui.labs}
                </a>
              </>
            )}
            <LogoutButton label={ui.logout} to={adminHref('/admin', lang)} />
          </nav>
        )}
        {website && (
          <a className="admin-link" href={overviewHref(lang)}>
            {ui.website}
          </a>
        )}
      </div>
    </header>
  )
}
