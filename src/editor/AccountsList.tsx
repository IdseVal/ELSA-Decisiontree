'use client'

import { Buildings } from '@phosphor-icons/react/dist/ssr/Buildings'
import { UserPlus } from '@phosphor-icons/react/dist/ssr/UserPlus'
import { useState, type FormEvent } from 'react'
import { Sheet } from '../components/Sheet.tsx'
import { Badge, Button, Input } from '../components/ui/index.ts'
import { refusalAt, refusalOf, type AccountWords, type Refusal } from './account-words.ts'
import { Field } from './AccountForms.tsx'
import { useHydrated } from './hydrated.ts'
import { send } from './request.ts'

export interface AccountRow {
  id: string
  name: string
  email: string | null
  active: boolean
  administrator: boolean
  labId: string | null
  labName: string | null
}

export interface LabOption {
  id: string
  name: string
  active: boolean
}

export function AccountsList({
  accounts,
  labs,
  words,
}: {
  accounts: AccountRow[]
  labs: LabOption[]
  words: AccountWords
}) {
  const sheetWords = { close: words.close, previous: words.previous, next: words.next, opensInNewTab: words.opensInNewTab }
  const activeLabs = labs.filter((lab) => lab.active)
  return (
    <>
      <div className="admin-toolbar">
        <Sheet
          summary={
            <span className="inline-flex items-center gap-1.5">
              <UserPlus size={15} weight="light" aria-hidden="true" />
              <span>{words.newAccount}</span>
            </span>
          }
          pages={[<NewAccount key="new" labs={activeLabs} words={words} />]}
          words={sheetWords}
          uiLang={undefined}
          className="account-sheet account-sheet--primary"
          editorUi
        />
      </div>
      <div className="admin-list" data-surface-bezel="card" data-scroll-box="" tabIndex={0}>
        <ul>
          {accounts.map((account) => (
            <li key={account.id} className="admin-row" data-email={account.email ?? undefined} data-lab={account.labId ?? undefined}>
              <span className="admin-row-identity">
                <span className="admin-row-name">{account.name}</span>
                <span
                  className={account.labName ? 'admin-row-lab' : 'admin-row-lab admin-row-lab--none'}
                  data-clamp=""
                  title={account.labName ?? undefined}
                >
                  {account.labName ? <Buildings size={11} weight="light" aria-hidden="true" className="mr-1 inline-block align-[-1px]" /> : null}
                  {account.labName ?? words.noLab}
                </span>
              </span>
              {account.email === null ? (
                <span className="admin-row-email admin-row-email--none">{words.noEmail}</span>
              ) : (
                <span className="admin-row-email" data-clamp="" title={account.email}>
                  {account.email}
                </span>
              )}
              <Badge
                variant={account.administrator ? 'accent' : account.active ? 'secondary' : 'outline'}
                className="admin-row-state"
              >
                {account.administrator ? words.administrator : account.active ? words.active : words.deactivated}
              </Badge>
              <span className="admin-row-actions">
                {!account.administrator && (
                  <>
                    <ActiveToggle account={account} words={words} />
                    <Sheet
                      summary={words.setPassword}
                      pages={[<SetPassword key="password" account={account} words={words} />]}
                      words={sheetWords}
                      uiLang={undefined}
                      className="account-sheet"
                      idPrefix={`${account.id}-`}
                      editorUi
                    />
                  </>
                )}
                <Sheet
                  summary={words.setEmail}
                  pages={[<SetEmail key="email" account={account} words={words} />]}
                  words={sheetWords}
                  uiLang={undefined}
                  className="account-sheet"
                  idPrefix={`${account.id}-email-`}
                  editorUi
                />
                <Sheet
                  summary={words.setLab}
                  pages={[<SetLab key="lab" account={account} labs={labs} words={words} />]}
                  words={sheetWords}
                  uiLang={undefined}
                  className="account-sheet"
                  idPrefix={`${account.id}-lab-`}
                  editorUi
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

function ActiveToggle({ account, words }: { account: AccountRow; words: AccountWords }) {
  const [failed, setFailed] = useState(false)
  const toggle = async (): Promise<void> => {
    const answer = await send('PATCH', `/admin/api/accounts/${encodeURIComponent(account.id)}`, { active: !account.active })
    if (refusalOf(answer, words)) setFailed(true)
    else window.location.reload()
  }
  return (
    <button type="button" className="admin-link admin-action-pill" onClick={toggle} title={failed ? words.requestFailed : undefined}>
      {account.active ? words.deactivate : words.reactivate}
    </button>
  )
}

function NewAccount({ labs, words }: { labs: LabOption[]; words: AccountWords }) {
  const enhanced = useHydrated()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [labId, setLabId] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const refused = refusalOf(
      await send('POST', '/admin/api/accounts', { name, email, password, labId: labId || null }),
      words,
    )
    setRefusal(refused)
    if (!refused) window.location.reload()
  }
  return (
    <form className="admin-form admin-sheet-form" method="post" onSubmit={submit} noValidate>
      <h2 className="admin-sheet-title">{words.newAccount}</h2>
      <fieldset disabled={!enhanced}>
        <Field label={words.displayName} error={refusalAt(refusal, 'name')}>
          <Input name="name" required maxLength={80} autoComplete="off" className="bg-elsa-bg" value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label={words.email} error={refusalAt(refusal, 'email')}>
          <Input name="email" type="email" required autoComplete="off" autoCapitalize="none" spellCheck={false} className="bg-elsa-bg" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label={words.password} error={refusalAt(refusal, 'password')}>
          <Input name="password" type="text" required autoComplete="off" maxLength={256} className="bg-elsa-bg" value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <Field label={words.lab} htmlFor="new-account-lab" error={refusalAt(refusal, 'labId')}>
          <select id="new-account-lab" name="labId" value={labId} onChange={(event) => setLabId(event.target.value)}>
            <option value="">{words.noLab}</option>
            {labs.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
          {words.create}
        </Button>
      </fieldset>
    </form>
  )
}

function SetPassword({ account, words }: { account: AccountRow; words: AccountWords }) {
  const enhanced = useHydrated()
  const [password, setPassword] = useState('')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const refused = refusalOf(await send('PATCH', `/admin/api/accounts/${encodeURIComponent(account.id)}`, { password }), words)
    setRefusal(refused)
    if (!refused) window.location.reload()
  }
  return (
    <form className="admin-form admin-sheet-form" method="post" onSubmit={submit}>
      <h2 className="admin-sheet-title">{words.setPassword}</h2>
      <fieldset disabled={!enhanced}>
        <Field label={`${words.password} (${account.name})`} error={refusal?.text}>
          <Input name="password" type="text" required autoComplete="off" maxLength={256} className="bg-elsa-bg" value={password} onChange={(event) => setPassword(event.target.value)} />
        </Field>
        <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
          {words.setPassword}
        </Button>
      </fieldset>
    </form>
  )
}

function SetEmail({ account, words }: { account: AccountRow; words: AccountWords }) {
  const enhanced = useHydrated()
  const [email, setEmail] = useState(account.email ?? '')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const refused = refusalOf(await send('PATCH', `/admin/api/accounts/${encodeURIComponent(account.id)}`, { email }), words)
    setRefusal(refused)
    if (!refused) window.location.reload()
  }
  return (
    <form className="admin-form admin-sheet-form" method="post" onSubmit={submit} noValidate>
      <h2 className="admin-sheet-title">{words.setEmail}</h2>
      <fieldset disabled={!enhanced}>
        <Field label={`${words.email} (${account.name})`} error={refusal?.text}>
          <Input
            name="email"
            type="email"
            required
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            data-clamp=""
            className="bg-elsa-bg"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
          {words.save}
        </Button>
      </fieldset>
    </form>
  )
}

function SetLab({ account, labs, words }: { account: AccountRow; labs: LabOption[]; words: AccountWords }) {
  const enhanced = useHydrated()
  const [labId, setLabId] = useState(account.labId ?? '')
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const choices = labs.filter((lab) => lab.active || lab.id === account.labId)
  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const refused = refusalOf(
      await send('PATCH', `/admin/api/accounts/${encodeURIComponent(account.id)}`, { labId: labId || null }),
      words,
    )
    setRefusal(refused)
    if (!refused) window.location.reload()
  }
  return (
    <form className="admin-form admin-sheet-form" method="post" onSubmit={submit} noValidate>
      <h2 className="admin-sheet-title">{words.setLab}</h2>
      <fieldset disabled={!enhanced}>
        <Field label={`${words.lab} (${account.name})`} htmlFor={`set-lab-${account.id}`} error={refusal?.text}>
          <select id={`set-lab-${account.id}`} name="labId" value={labId} onChange={(event) => setLabId(event.target.value)}>
            <option value="">{words.noLab}</option>
            {choices.map((lab) => (
              <option key={lab.id} value={lab.id}>
                {lab.name}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
          {words.save}
        </Button>
      </fieldset>
    </form>
  )
}
