import { chrome, chromeLanguage } from '../chrome.ts'

export function Disclaimer({ lang }: { lang: string }) {
  return (
    <footer className="disclaimer" lang={chromeLanguage(lang)}>
      <p>{chrome(lang).disclaimer}</p>
    </footer>
  )
}
