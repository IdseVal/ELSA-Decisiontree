import { chromeLanguage } from '../chrome.ts'
import { store } from '../config.ts'
import { isStoreError } from '../store/errors.ts'
import { contentLanguage, parseUrl } from '../url.ts'
import { pageSession } from './authenticated.ts'

/** `<html lang>` for `/admin/trees/<path>` and `/admin/preview/<path>`, gated on session and read role. */
export async function draftLang(path: string, lang: string): Promise<string> {
  const segments = path.split('/').filter((segment) => segment !== '')
  const treeId = segments[0]
  const session = treeId ? await pageSession() : null
  if (!treeId || !session) return chromeLanguage(lang)
  const { drafts } = await store()
  try {
    drafts.permitted(session.account, treeId, 'read')
    const draft = drafts.draft(session.account, treeId)
    if (segments.length === 1 && draft.manifest.startPage) return contentLanguage(draft, lang)
    const address = parseUrl(path, lang, draft)
    return address ? address.lang : chromeLanguage(lang)
  } catch (error) {
    if (!isStoreError(error)) throw error
    return chromeLanguage(lang)
  }
}
