'use client'

/**
 * The top panel (docs/specs/application.md 33; ADR-133-top-panel): the button that opens it and
 * the body of the Sheet it opens down the right edge -- Publish, the collaborators, this Tree,
 * and the administrator's two actions. **[#176]** The button floats under the chrome bar at the
 * top right and says what it opens, `settings`, with the Tree's state as a tag after it; the
 * to-do list left the Publish section for a bubble of its own (`Todo.tsx`,
 * ADR-176-floating-settings-and-to-do). **[#279]** Publish asks nothing of that list: the switch
 * publishes the draft as it is (19.3), so the section has no refusal to show.
 *
 * The page draws both inside a `Sheet` (10.5: Escape, the cross, a click outside, one Sheet
 * at a time); this module draws what is in it. The state comes from the page's load and every
 * write response through the `Editor` (22.3), and the panel's own answers go back there, so
 * the button follows a publish at once. The accounts are re-read when the panel opens (33.4);
 * nothing polls.
 *
 * **[#147]** "This Tree" holds the Tree's languages as the new-Tree form's tags: adding one,
 * removing one after asking once, making one the default. Each is a write across the whole
 * draft, so the page is drawn again after it -- at a new address when the language it was
 * shown in has gone or become the default.
 *
 * **[#273]** "This Tree" holds the Tree's tags after its languages (`TagsField`), passed in as the
 * Theme panel is.
 *
 * **[#251]** The creator's `deleteTree` stands in "This Tree", the administrator's in its own
 * section: one button and question, `DeleteTree`, drawn in either place (ADR-251-creator-deletes).
 *
 * The panel hides what a role may not do (21.2); the server decides (21.3), and a refusal
 * is shown, not routed around. Imports of `src/`: types, and nothing else (34.4).
 */
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Chrome } from '../chrome.ts'
import type { PanelLogoState } from '../store/panel-logo.ts'
import { useEditor, type TreeState } from './Editor.tsx'
import { LanguageTags, type LanguageTagWords } from './LanguageTags.tsx'
import { PanelLogoSection, type PanelLogoWords } from './PanelLogoSection.tsx'
import { panelCalls, panelLogoCalls, startPageCalls, type AccountAnswer, type EntryAnswer } from './writes.ts'

/** The chrome strings the panel says, as strings. */
export type PanelWords = Pick<
  Chrome,
  | 'settings'
  | 'publish'
  | 'publishedAt'
  | 'publicLink'
  | 'confirmUnpublish'
  | 'confirm'
  | 'cancel'
  | 'collaborators'
  | 'creator'
  | 'invite'
  | 'cannotInvite'
  | 'removeCollaborator'
  | 'chooseAccount'
  | 'thisTree'
  | 'confirmRemoveLanguage'
  | 'handOver'
  | 'handOverTo'
  | 'deleteTree'
  | 'unpublishFirst'
  | 'confirmDeleteTree'
  | 'published'
  | 'hidden'
  | 'notServable'
  | 'languages'
  | 'treeId'
  | 'administrator'
  | 'requestFailed'
> &
  LanguageTagWords

/** The caller's role on this Tree (21.1): the administrator's wins over any other it has. */
export type PanelRole = 'creator' | 'collaborator' | 'administrator'

/** The Tree's three states (33.1), each its dot's colour; **[#279]** a public copy is never behind (19.4). */
type Shown = 'hidden' | 'published' | 'notServable'

export function shownOf(tree: TreeState): Shown {
  if (!tree.published) return 'hidden'
  return tree.servable ? 'published' : 'notServable'
}

/**
 * The button (33.1, amended by #176): a gear and what it opens, `settings`, then the Tree's state
 * as a tag -- a dot and a word, as a tile's mark (26.4). Its name says both, the same at
 * every width: below 1000 pixels the words give way to the gear and the dot.
 */
export function PanelButton({ words }: { words: Pick<PanelWords, 'settings' | 'published' | 'hidden' | 'notServable'> }) {
  const { tree } = useEditor()
  const shown = shownOf(tree)
  const state = shown === 'hidden' ? words.hidden : shown === 'notServable' ? words.notServable : words.published
  const name = `${words.settings}: ${state}`
  return (
    <span className="float-control" role="img" aria-label={name}>
      <svg className="float-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M6.4 2.7L6.9 0.9L9.1 0.9L9.6 2.7L10.6 3.1L12.2 2.2L13.8 3.8L12.9 5.4L13.3 6.4L15.1 6.9L15.1 9.1L13.3 9.6L12.9 10.6L13.8 12.2L12.2 13.8L10.6 12.9L9.6 13.3L9.1 15.1L6.9 15.1L6.4 13.3L5.4 12.9L3.8 13.8L2.2 12.2L3.1 10.6L2.7 9.6L0.9 9.1L0.9 6.9L2.7 6.4L3.1 5.4L2.2 3.8L3.8 2.2L5.4 3.1Z" />
        <circle cx="8" cy="8" r="2.4" />
      </svg>
      <span className="float-words">{words.settings}</span>
      <span className={`panel-state panel-state--${shown}`} data-state={shown}>
        <span className="panel-state-dot" />
        <span className="float-words">{state}</span>
      </span>
    </span>
  )
}

export interface StartPagePanelConfig {
  enabled: boolean
  editHref: string
  publicStartHref: string
  rootEditorHref: string
  onStartPagePage?: boolean
  words: Pick<Chrome, 'startPage' | 'enableStartPage' | 'disableStartPage' | 'editStartPage' | 'startPageHint'>
}

export interface PanelLogoConfig {
  initial: PanelLogoState
  words: PanelLogoWords
}

export function Panel({
  treeId,
  words,
  role: initialRole,
  administratorId,
  meta: initialMeta,
  publishedAt: initialPublishedAt,
  accounts: initialAccounts,
  names,
  labNames = {},
  publicHref,
  languages: initialLanguages,
  lang,
  written: initialWritten,
  overviewHref,
  panelLogo,
  theme,
  tags,
  startPage,
}: {
  treeId: string
  words: PanelWords
  role: PanelRole
  /** Never offered for an invitation: the administrator has every right already (21.4). */
  administratorId: string
  meta: EntryAnswer['meta']
  publishedAt: string | null
  accounts: AccountAnswer[]
  names: Record<string, string>
  labNames?: Record<string, string | null>
  publicHref: string
  languages: readonly string[]
  /** **[#147]** The language the page is shown in: kept on the address after a language write while it is declared. */
  lang: string
  /** **[#147]** The written texts per declared language at load, which removing one names (33.5). */
  written: Record<string, number>
  /** `/admin` in the chrome language: where a deleted Tree's editor goes. */
  overviewHref: string
  panelLogo?: PanelLogoConfig
  /** **[#144]** The Theme panel, at the end of "This Tree" (33.5, 33.8). */
  theme?: ReactNode
  /** **[#273]** The tags field, after the languages in "This Tree" (33.5). */
  tags?: ReactNode
  startPage?: StartPagePanelConfig
}) {
  const router = useRouter()
  const { tree, setTree, settle } = useEditor()
  const [role, setRole] = useState(initialRole)
  const [meta, setMeta] = useState(initialMeta)
  const [publishedAt, setPublishedAt] = useState(initialPublishedAt)
  const [accounts, setAccounts] = useState(initialAccounts)
  const [panelLogoState, setPanelLogoState] = useState<PanelLogoState | null>(panelLogo?.initial ?? null)
  const [asking, setAsking] = useState<'unpublish' | 'delete' | null>(null)
  const [languages, setLanguages] = useState(initialLanguages)
  const [written, setWritten] = useState(initialWritten)
  const [removing, setRemoving] = useState<string | null>(null)
  const [hasStartPage, setHasStartPage] = useState(startPage?.enabled ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ where: 'publish' | 'startPage' | 'invite' | 'handOver' | 'languages' | 'admin' | 'delete'; text: string } | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const manages = role !== 'collaborator'
  const effectivePublicHref = hasStartPage && startPage ? startPage.publicStartHref : publicHref

  // The entry and the accounts are re-read each time the Sheet around the panel opens (33.3, 33.4).
  useEffect(() => {
    const sheet = body.current?.closest('details')
    if (!sheet) return
    const reread = async (): Promise<void> => {
      if (!sheet.open) return
      setAsking(null)
      setRemoving(null)
      setError(null)
      const [entry, listed, logoAnswer] = await Promise.all([
        panelCalls.entry(treeId),
        panelCalls.accounts(),
        panelLogo ? panelLogoCalls.get(treeId) : Promise.resolve(null),
      ])
      if (entry.status === 200 && entry.body && 'meta' in entry.body) {
        const read = entry.body
        setMeta(read.meta)
        setPublishedAt(read.meta.publishedAt ?? null)
        setWritten(read.written)
        if ('manifest' in read && read.manifest) setHasStartPage(Boolean(read.manifest.startPage))
        setTree({ advisory: read.advisory.length, published: read.published, servable: read.servable })
      }
      if (listed.status === 200 && Array.isArray(listed.body)) setAccounts(listed.body)
      if (logoAnswer && logoAnswer.status === 200 && logoAnswer.body && 'resolved' in logoAnswer.body) {
        setPanelLogoState(logoAnswer.body)
      }
    }
    sheet.addEventListener('toggle', reread)
    return () => sheet.removeEventListener('toggle', reread)
  }, [treeId, setTree])

  const nameOf = (id: string): string => accounts.find((account) => account.id === id)?.name ?? names[id] ?? id
  const labOf = (id: string): string | null => accounts.find((account) => account.id === id)?.labName ?? labNames[id] ?? null
  const invitable = accounts.filter((account) => account.id !== meta.creator && account.id !== administratorId && !meta.collaborators.includes(account.id))
  const heirs = accounts.filter((account) => account.id !== meta.creator)

  /** Runs one request with the controls disabled, clearing the last error first. */
  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } finally {
      setBusy(false)
    }
  }

  const publish = (): Promise<void> =>
    run(async () => {
      const answer = await panelCalls.publish(treeId, true)
      if (answer.status === 200 && answer.body && 'published' in answer.body) {
        setPublishedAt(answer.body.publishedAt)
        // **[#279]** The to-do count stays what it was: Publish asked nothing of it (19.3).
        setTree({ published: true, servable: true })
      } else setError({ where: 'publish', text: words.requestFailed })
    })

  const unpublish = (): Promise<void> =>
    run(async () => {
      setAsking(null)
      const answer = await panelCalls.publish(treeId, false)
      if (answer.status === 200) setTree({ published: false, servable: false })
      else setError({ where: 'publish', text: words.requestFailed })
    })

  const changeMeta = (where: 'invite' | 'handOver' | 'admin', request: () => ReturnType<typeof panelCalls.invite>, refused: string) =>
    run(async () => {
      const answer = await request()
      if (answer.status === 200 && answer.body && 'creator' in answer.body) {
        const next = answer.body
        setMeta(next)
        if (role === 'creator' && next.creator !== meta.creator) setRole('collaborator')
        if (panelLogo) {
          const refreshed = await panelLogoCalls.get(treeId)
          if (refreshed.status === 200 && refreshed.body && 'resolved' in refreshed.body) {
            setPanelLogoState(refreshed.body)
          }
        }
      } else setError({ where, text: answer.status === 422 ? refused : words.requestFailed })
    })

  /**
   * **[#147]** One language write (33.5). The page is drawn again after it: the rim's tags and
   * the explainer Sheet follow the declared languages, and the counts are re-read. A page shown
   * in a language that has gone, or that is the default now, moves to the address of the
   * language it shows (4.1: the default's address has no `lang`).
   */
  const changeLanguages = (op: Parameters<typeof panelCalls.language>[1], tag: string): Promise<void> =>
    run(async () => {
      setRemoving(null)
      const answer = await panelCalls.language(treeId, op, tag)
      if (answer.status !== 200 || !answer.body || !('manifest' in answer.body) || !answer.body.manifest) {
        const refused = answer.status === 422 ? words.languageHint : words.requestFailed
        setError({ where: 'languages', text: refused })
        return
      }
      const declared: readonly string[] = answer.body.manifest.languages
      setLanguages(declared)
      setTree(answer.body.tree)
      const address = new URL(window.location.href)
      const shown = declared.includes(lang) ? lang : declared[0]!
      if (shown === declared[0]) address.searchParams.delete('lang')
      else address.searchParams.set('lang', shown)
      if (address.href !== window.location.href) {
        window.location.assign(address.href)
        return
      }
      const entry = await panelCalls.entry(treeId)
      if (entry.status === 200 && entry.body && 'written' in entry.body) setWritten(entry.body.written)
      router.refresh()
    })

  const toggleStartPage = (): Promise<void> =>
    run(async () => {
      if (!startPage) return
      await settle()
      const enabling = !hasStartPage
      const answer = enabling ? await startPageCalls.enable(treeId) : await startPageCalls.disable(treeId)
      if (answer.status === 200 && answer.body && 'tree' in answer.body) {
        setHasStartPage(enabling)
        setTree(answer.body.tree)
        if (!enabling && startPage.onStartPagePage) {
          window.location.assign(startPage.rootEditorHref)
          return
        }
        router.refresh()
      } else {
        setError({ where: 'startPage', text: words.requestFailed })
      }
    })

  const deleteTree = (): Promise<void> =>
    run(async () => {
      const answer = await panelCalls.deleteTree(treeId)
      if (answer.status === 204) window.location.assign(overviewHref)
      else setError({ where: 'delete', text: words.requestFailed })
    })

  const submitted = (event: FormEvent<HTMLFormElement>, act: (accountId: string) => Promise<void>): void => {
    event.preventDefault()
    const form = event.currentTarget
    const accountId = new FormData(form).get('account')
    // Back to the placeholder: the account just chosen has left the list, or holds the Tree now.
    if (typeof accountId === 'string' && accountId !== '') void act(accountId).then(() => form.reset())
  }

  const errorAt = (where: NonNullable<typeof error>['where']) =>
    error?.where === where ? (
      <p className="admin-error" role="alert">
        {error.text}
      </p>
    ) : null

  // **[#251]** The creator's in "This Tree", the administrator's in its section; a page has one role, so never both.
  const deleteControl = (
    <DeleteTree
      words={words}
      asking={asking === 'delete'}
      published={tree.published}
      busy={busy}
      onAsk={() => setAsking('delete')}
      onCancel={() => setAsking(null)}
      onConfirm={deleteTree}
      error={errorAt('delete')}
    />
  )

  // **[#181]** The heading above the scroll box, not in it: nothing the body scrolls, or the focus
  // scrolls to, passes under the heading or the cross in it (33.2, amended).
  return (
    <>
      <h2 id="panel-heading" className="panel-heading">
        {words.settings}
      </h2>
      <div className="panel-body" ref={body} data-scroll-box="" tabIndex={0} aria-labelledby="panel-heading">
        <section className="panel-section" aria-labelledby="panel-publish">
          <h3 id="panel-publish">{words.publish}</h3>
          {asking === 'unpublish' ? (
            <div className="panel-ask">
              <p>{words.confirmUnpublish}</p>
              <div className="panel-actions">
                <button type="button" className="admin-submit" disabled={busy} onClick={unpublish}>
                  {words.confirm}
                </button>
                <button type="button" className="admin-link" onClick={() => setAsking(null)}>
                  {words.cancel}
                </button>
              </div>
            </div>
          ) : (
            <div className="panel-switch-row">
              <button
                type="button"
                role="switch"
                className="panel-switch"
                aria-checked={tree.published}
                aria-label={words.publish}
                disabled={!manages || busy}
                onClick={() => (tree.published ? setAsking('unpublish') : void publish())}
              >
                <span className="panel-switch-knob" aria-hidden="true" />
              </button>
              <span>{tree.published ? words.published : words.hidden}</span>
            </div>
          )}
          {errorAt('publish')}
          {tree.published && (
            <dl className="panel-facts">
              {publishedAt && (
                <>
                  <dt>{words.publishedAt}</dt>
                  <dd>
                    <time dateTime={publishedAt}>{new Date(publishedAt).toLocaleString()}</time>
                  </dd>
                </>
              )}
              <dt>{words.publicLink}</dt>
              <dd>
                <a href={effectivePublicHref} target="_blank" rel="noopener noreferrer" data-public-link="">
                  {effectivePublicHref}
                </a>
              </dd>
            </dl>
          )}
        </section>

        {startPage && (
          <section className="panel-section" aria-labelledby="panel-start-page">
            <h3 id="panel-start-page">{startPage.words.startPage}</h3>
            <div className="panel-switch-row">
              <button
                type="button"
                role="switch"
                className="panel-switch"
                aria-checked={hasStartPage}
                aria-label={startPage.words.startPage}
                title={hasStartPage ? startPage.words.disableStartPage : startPage.words.enableStartPage}
                disabled={busy}
                onClick={() => void toggleStartPage()}
              >
                <span className="panel-switch-knob" aria-hidden="true" />
              </button>
              <span>{hasStartPage ? startPage.words.disableStartPage : startPage.words.enableStartPage}</span>
            </div>
            <p className="admin-row-login">{startPage.words.startPageHint}</p>
            {hasStartPage && !startPage.onStartPagePage && (
              <div className="panel-actions">
                <a
                  href={startPage.editHref}
                  className="admin-submit"
                  data-edit-start-page=""
                  onClick={(event) => {
                    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                    event.preventDefault()
                    void settle().then(() => window.location.assign(startPage.editHref))
                  }}
                >
                  {startPage.words.editStartPage}
                </a>
              </div>
            )}
            {errorAt('startPage')}
          </section>
        )}

        <section className="panel-section" aria-labelledby="panel-collaborators">
          <h3 id="panel-collaborators">{words.collaborators}</h3>
          <ul className="panel-people">
            <li data-account={meta.creator}>
              <span className="panel-name">{nameOf(meta.creator)}</span>
              {labOf(meta.creator) && <span className="panel-lab"> · {labOf(meta.creator)}</span>}{' '}
              <span className="admin-row-login">({words.creator})</span>
            </li>
            {meta.collaborators.map((id) => (
              <li key={id} data-account={id}>
                <span className="panel-name">{nameOf(id)}</span>
                {labOf(id) && <span className="panel-lab"> · {labOf(id)}</span>}
                {manages && (
                  <button
                    type="button"
                    className="panel-remove"
                    aria-label={`${words.removeCollaborator} ${nameOf(id)}`}
                    disabled={busy}
                    onClick={() => changeMeta('invite', () => panelCalls.remove(treeId, id), words.requestFailed)}
                  >
                    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M3 3l10 10M13 3L3 13" />
                    </svg>
                  </button>
                )}
              </li>
            ))}
          </ul>
          {manages && (
            <form className="panel-form" onSubmit={(event) => submitted(event, (id) => changeMeta('invite', () => panelCalls.invite(treeId, id), words.cannotInvite))}>
              <AccountSelect name="invite" label={words.chooseAccount} accounts={invitable} disabled={busy} />
              <button type="submit" className="admin-submit" disabled={busy || invitable.length === 0}>
                {words.invite}
              </button>
            </form>
          )}
          {errorAt('invite')}
          {role === 'creator' && (
            <HandOver words={words} accounts={heirs} disabled={busy} onSubmit={(event) => submitted(event, (id) => changeMeta('handOver', () => panelCalls.handOver(treeId, id), words.cannotInvite))} />
          )}
          {errorAt('handOver')}
        </section>

        <section className="panel-section" aria-labelledby="panel-tree">
          <h3 id="panel-tree">{words.thisTree}</h3>
          {removing === null ? (
            <LanguageTags
              id="panel-languages"
              languages={languages}
              words={words}
              removable={(index) => index > 0}
              onAdd={(tag) => changeLanguages('add-language', tag)}
              onRemove={setRemoving}
              onMakeDefault={(tag) => changeLanguages('set-default-language', tag)}
              error={error?.where === 'languages' ? error.text : undefined}
              disabled={busy}
            />
          ) : (
            <div className="panel-ask" data-removing={removing}>
              <p>{words.confirmRemoveLanguage.replace('{language}', removing).replace('{count}', String(written[removing] ?? 0))}</p>
              <div className="panel-actions">
                <button type="button" className="admin-submit admin-submit--danger" disabled={busy} onClick={() => changeLanguages('remove-language', removing)}>
                  {words.confirm}
                </button>
                <button type="button" className="admin-link" onClick={() => setRemoving(null)}>
                  {words.cancel}
                </button>
              </div>
            </div>
          )}
          {tags}
          <dl className="panel-facts">
            <dt>{words.treeId}</dt>
            <dd>
              <code>{treeId}</code>
            </dd>
            {tree.published && (
              <>
                <dt>{words.publicLink}</dt>
                <dd>
                  <a href={effectivePublicHref} target="_blank" rel="noopener noreferrer">
                    {effectivePublicHref}
                  </a>
                </dd>
              </>
            )}
          </dl>
          {role === 'creator' && deleteControl}
          {panelLogo && panelLogoState ? (
            <PanelLogoSection
              treeId={treeId}
              state={panelLogoState}
              onChange={setPanelLogoState}
              words={panelLogo.words}
            />
          ) : null}
          {theme}
        </section>

        {role === 'administrator' && (
          <section className="panel-section" aria-labelledby="panel-administrator">
            <h3 id="panel-administrator">{words.administrator}</h3>
            <HandOver words={words} accounts={heirs} disabled={busy} onSubmit={(event) => submitted(event, (id) => changeMeta('admin', () => panelCalls.handOver(treeId, id), words.cannotInvite))} />
            {errorAt('admin')}
            {deleteControl}
          </section>
        )}
      </div>
    </>
  )
}

/**
 * A `<select>` of accounts by name (33.4). **[#196]** The name alone: no account's address, which
 * only its holder and the administrator see, and no two accounts share a name (38.5, 38.6).
 */
function AccountSelect({ name, label, accounts, disabled }: { name: string; label: string; accounts: AccountAnswer[]; disabled: boolean }) {
  return (
    <select name="account" className="editor-select panel-select" aria-label={label} data-select={name} defaultValue="" disabled={disabled}>
      <option value="" disabled>
        {label}
      </option>
      {accounts.map((account) => (
        <option key={account.id} value={account.id}>
          {account.labName ? `${account.name} · ${account.labName}` : account.name}
        </option>
      ))}
    </select>
  )
}

/** `handOver` with its select and button (33.4, 33.6): the creator's, and the administrator's. */
function HandOver({
  words,
  accounts,
  disabled,
  onSubmit,
}: {
  words: Pick<PanelWords, 'handOver' | 'handOverTo'>
  accounts: AccountAnswer[]
  disabled: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <form className="panel-form" onSubmit={onSubmit}>
      <AccountSelect name="hand-over" label={words.handOverTo} accounts={accounts} disabled={disabled} />
      <button type="submit" className="admin-submit" disabled={disabled || accounts.length === 0}>
        {words.handOver}
      </button>
    </form>
  )
}

/**
 * **[#251]** `deleteTree` (33.5, 33.6): disabled with `unpublishFirst` while the Tree is published
 * (21.2's two steps), asking once in place (`confirmDeleteTree`), and a failure under it. The
 * creator's in "This Tree" and the administrator's in its section are this one control.
 */
function DeleteTree({
  words,
  asking,
  published,
  busy,
  onAsk,
  onCancel,
  onConfirm,
  error,
}: {
  words: Pick<PanelWords, 'deleteTree' | 'unpublishFirst' | 'confirmDeleteTree' | 'confirm' | 'cancel'>
  asking: boolean
  published: boolean
  busy: boolean
  onAsk: () => void
  onCancel: () => void
  onConfirm: () => void
  /** `requestFailed` after a refused or lost `DELETE`, drawn where the button stands. */
  error: ReactNode
}) {
  return (
    <>
      {asking ? (
        <div className="panel-ask">
          <p>{words.confirmDeleteTree}</p>
          <div className="panel-actions">
            <button type="button" className="admin-submit admin-submit--danger" disabled={busy} onClick={onConfirm}>
              {words.confirm}
            </button>
            <button type="button" className="admin-link" onClick={onCancel}>
              {words.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="panel-actions">
          <button
            type="button"
            className="admin-submit admin-submit--danger"
            disabled={busy || published}
            aria-describedby={published ? 'panel-unpublish-first' : undefined}
            onClick={onAsk}
          >
            {words.deleteTree}
          </button>
          {published && (
            <span id="panel-unpublish-first" className="admin-row-login">
              {words.unpublishFirst}
            </span>
          )}
        </div>
      )}
      {error}
    </>
  )
}
