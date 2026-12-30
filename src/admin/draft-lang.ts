import { chromeLanguage } from '../chrome.ts'
import { store } from '../config.ts'
import { isStoreError } from '../store/errors.ts'
import { parseUrl } from '../url.ts'
import { pageSession } from './authenticated.ts'

/** `<html lang>` for `/admin/trees/<path>` and `/admin/preview/<path>`, gated on session and read role. */
export async function draftLang(path: string, lang: string): Promise<string> {
  const treeId = path.split('/').find((segment) => segment !== '')
  const session = treeId ? await pageSession() : null
  if (!treeId || !session) return chromeLanguage(lang)
  const { drafts } = await store()
  try {
    drafts.permitted(session.account, treeId, 'read')
    const address = parseUrl(path, lang, drafts.draft(session.account, treeId))
    return address ? address.lang : chromeLanguage(lang)
  } catch (error) {
    if (!isStoreError(error)) throw error
    return chromeLanguage(lang)
  }
}
