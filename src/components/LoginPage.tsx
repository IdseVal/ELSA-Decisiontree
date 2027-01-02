import { LockSimple } from '@phosphor-icons/react/dist/ssr/LockSimple'
import { loginWords } from '../admin/words.ts'
import { chrome, type ChromeLanguage } from '../chrome.ts'
import { LoginForm } from '../editor/LoginForm.tsx'
import { AdminChrome } from './AdminChrome.tsx'
import { Disclaimer } from './Disclaimer.tsx'
import { ThemeStyle } from './ThemeStyle.tsx'
import { Badge, FluidPanel, SurfaceBezel } from './ui/index.ts'

export function LoginCard({ lang }: { lang: ChromeLanguage }) {
  const ui = chrome(lang)
  return (
    <FluidPanel editorUi className="login-shell flex w-full max-w-[27rem] flex-col items-center gap-4">
      <SurfaceBezel variant="card" editorUi className="w-full" innerClassName="login-card-core p-6 sm:p-8">
        <section className="admin-card login-section flex flex-col gap-5" aria-labelledby="sign-in">
          <div className="login-head flex flex-col gap-2.5">
            <Badge variant="eyebrow" className="w-fit">
              <LockSimple size={12} weight="light" aria-hidden="true" />
              <span>{ui.editor}</span>
            </Badge>
            <h1
              id="sign-in"
              className="m-0 font-elsa-heading text-2xl leading-[1.35] font-semibold tracking-[-0.025em] text-elsa-text sm:text-[1.75rem]"
            >
              {ui.signIn}
            </h1>
          </div>
          <noscript>
            <p className="admin-note">{ui.needsJavaScript}</p>
          </noscript>
          <LoginForm words={loginWords(lang)} />
        </section>
      </SurfaceBezel>
      <p className="admin-help login-help">{ui.loginHelp}</p>
    </FluidPanel>
  )
}

export function LoginPage({
  lang,
  website = true,
}: {
  lang: ChromeLanguage
  website?: boolean
}) {
  return (
    <>
      <ThemeStyle tree={null} />
      <AdminChrome lang={lang} account={null} website={website} />
      <main className="admin-page admin-page--centred">
        <LoginCard lang={lang} />
      </main>
      <Disclaimer lang={lang} />
    </>
  )
}
