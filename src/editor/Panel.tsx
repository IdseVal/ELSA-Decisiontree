'use client'

import { BookOpenText } from '@phosphor-icons/react/dist/ssr/BookOpenText'
import { Globe } from '@phosphor-icons/react/dist/ssr/Globe'
import { ShieldCheck } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import { SlidersHorizontal } from '@phosphor-icons/react/dist/ssr/SlidersHorizontal'
import { UsersThree } from '@phosphor-icons/react/dist/ssr/UsersThree'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { X } from '@phosphor-icons/react/dist/ssr/X'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Chrome } from '../chrome.ts'
import { Button, SurfaceBezel, Switch } from '../components/ui/index.ts'
import type { PanelLogoState } from '../store/panel-logo.ts'
import { useEditor, type TreeState } from './Editor.tsx'
import { LanguageTags, type LanguageTagWords } from './LanguageTags.tsx'
import { PanelLogoSection, type PanelLogoWords } from './PanelLogoSection.tsx'
import { panelCalls, panelLogoCalls, startPageCalls, type AccountAnswer, type EntryAnswer } from './writes.ts'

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

export type PanelRole = 'creator' | 'collaborator' | 'administrator'

type Shown = 'hidden' | 'published' | 'notServable'

export function shownOf(tree: TreeState): Shown {
  if (!tree.published) return 'hidden'
  return tree.servable ? 'published' : 'notServable'
}

export function PanelButton({ words }: { words: Pick<PanelWords, 'settings' | 'published' | 'hidden' | 'notServable'> }) {
  const { tree } = useEditor()
  const shown = shownOf(tree)
  const state = shown === 'hidden' ? words.hidden : shown === 'notServable' ? words.notServable : words.published
  const name = `${words.settings}: ${state}`
  return (
    <span className="float-control" role="img" aria-label={name}>
      <SlidersHorizontal size={15} weight="light" className="float-icon" aria-hidden="true" />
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
  administratorId: string
  meta: EntryAnswer['meta']
  publishedAt: string | null
  accounts: AccountAnswer[]
  names: Record<string, string>
  labNames?: Record<string, string | null>
  publicHref: string
  languages: readonly string[]
  lang: string
  written: Record<string, number>
  overviewHref: string
  panelLogo?: PanelLogoConfig
  theme?: ReactNode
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
    if (typeof accountId === 'string' && accountId !== '') void act(accountId).then(() => form.reset())
  }

  const errorAt = (where: NonNullable<typeof error>['where']) =>
    error?.where === where ? (
      <p className="admin-error flex items-start gap-1.5 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-3 py-2 text-elsa-danger-read" role="alert">
        <WarningCircle size={14} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" />
        {error.text}
      </p>
    ) : null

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

  return (
    <>
      <h2 id="panel-heading" className="panel-heading">
        {words.settings}
      </h2>
      <div className="panel-body" ref={body} data-scroll-box="" tabIndex={0} aria-labelledby="panel-heading">
        <section className="panel-section" aria-labelledby="panel-publish">
          <h3 id="panel-publish" className="panel-section-title">
            <Globe size={13} weight="light" aria-hidden="true" />
            <span>{words.publish}</span>
          </h3>
          <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3 p-3.5">
            {asking === 'unpublish' ? (
              <div className="panel-ask">
                <p>{words.confirmUnpublish}</p>
                <div className="panel-actions">
                  <Button type="button" variant="primary" size="sm" className="admin-submit" disabled={busy} onClick={unpublish}>
                    {words.confirm}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setAsking(null)}>
                    {words.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="panel-switch-row justify-between">
                <span className="font-medium text-elsa-text">{tree.published ? words.published : words.hidden}</span>
                <Switch
                  checked={tree.published}
                  aria-label={words.publish}
                  disabled={!manages || busy}
                  onCheckedChange={() => (tree.published ? setAsking('unpublish') : void publish())}
                />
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
          </SurfaceBezel>
        </section>

        {startPage && (
          <section className="panel-section" aria-labelledby="panel-start-page">
            <h3 id="panel-start-page" className="panel-section-title">
              <BookOpenText size={13} weight="light" aria-hidden="true" />
              <span>{startPage.words.startPage}</span>
            </h3>
            <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3 p-3.5">
              <div className="panel-switch-row justify-between">
                <span className="font-medium text-elsa-text">
                  {hasStartPage ? startPage.words.disableStartPage : startPage.words.enableStartPage}
                </span>
                <Switch
                  checked={hasStartPage}
                  aria-label={startPage.words.startPage}
                  title={hasStartPage ? startPage.words.disableStartPage : startPage.words.enableStartPage}
                  disabled={busy}
                  onCheckedChange={() => void toggleStartPage()}
                />
              </div>
              <p className="admin-row-login text-xs leading-relaxed">{startPage.words.startPageHint}</p>
              {hasStartPage && !startPage.onStartPagePage && (
                <div className="panel-actions">
                  <Button asChild variant="primary" size="sm" className="admin-submit">
                    <a
                      href={startPage.editHref}
                      data-edit-start-page=""
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                        event.preventDefault()
                        void settle().then(() => window.location.assign(startPage.editHref))
                      }}
                    >
                      {startPage.words.editStartPage}
                    </a>
                  </Button>
                </div>
              )}
              {errorAt('startPage')}
            </SurfaceBezel>
          </section>
        )}

        <section className="panel-section" aria-labelledby="panel-collaborators">
          <h3 id="panel-collaborators" className="panel-section-title">
            <UsersThree size={13} weight="light" aria-hidden="true" />
            <span>{words.collaborators}</span>
          </h3>
          <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3 p-3.5">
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
                      <X size={12} weight="light" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {manages && (
              <form className="panel-form" onSubmit={(event) => submitted(event, (id) => changeMeta('invite', () => panelCalls.invite(treeId, id), words.cannotInvite))}>
                <AccountSelect name="invite" label={words.chooseAccount} accounts={invitable} disabled={busy} />
                <Button type="submit" variant="primary" size="sm" className="admin-submit" disabled={busy || invitable.length === 0}>
                  {words.invite}
                </Button>
              </form>
            )}
            {errorAt('invite')}
            {role === 'creator' && (
              <HandOver words={words} accounts={heirs} disabled={busy} onSubmit={(event) => submitted(event, (id) => changeMeta('handOver', () => panelCalls.handOver(treeId, id), words.cannotInvite))} />
            )}
            {errorAt('handOver')}
          </SurfaceBezel>
        </section>

        <section className="panel-section" aria-labelledby="panel-tree">
          <h3 id="panel-tree" className="panel-section-title">
            <SlidersHorizontal size={13} weight="light" aria-hidden="true" />
            <span>{words.thisTree}</span>
          </h3>
          <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3.5 p-3.5">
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
                  <Button type="button" variant="danger" size="sm" className="admin-submit admin-submit--danger" disabled={busy} onClick={() => changeLanguages('remove-language', removing)}>
                    {words.confirm}
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setRemoving(null)}>
                    {words.cancel}
                  </Button>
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
          </SurfaceBezel>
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
            <h3 id="panel-administrator" className="panel-section-title">
              <ShieldCheck size={13} weight="light" aria-hidden="true" />
              <span>{words.administrator}</span>
            </h3>
            <SurfaceBezel variant="panel" className="w-full" innerClassName="space-y-3 p-3.5">
              <HandOver words={words} accounts={heirs} disabled={busy} onSubmit={(event) => submitted(event, (id) => changeMeta('admin', () => panelCalls.handOver(treeId, id), words.cannotInvite))} />
              {errorAt('admin')}
              {deleteControl}
            </SurfaceBezel>
          </section>
        )}
      </div>
    </>
  )
}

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
      <Button type="submit" variant="primary" size="sm" className="admin-submit" disabled={disabled || accounts.length === 0}>
        {words.handOver}
      </Button>
    </form>
  )
}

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
  error: ReactNode
}) {
  return (
    <>
      {asking ? (
        <div className="panel-ask">
          <p>{words.confirmDeleteTree}</p>
          <div className="panel-actions">
            <Button type="button" variant="danger" size="sm" className="admin-submit admin-submit--danger" disabled={busy} onClick={onConfirm}>
              {words.confirm}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              {words.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="panel-actions">
          <Button
            type="button"
            variant="danger"
            size="sm"
            className="admin-submit admin-submit--danger"
            disabled={busy || published}
            aria-describedby={published ? 'panel-unpublish-first' : undefined}
            onClick={onAsk}
          >
            {words.deleteTree}
          </Button>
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
