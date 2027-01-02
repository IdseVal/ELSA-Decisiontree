'use client'

import { ShieldCheck } from '@phosphor-icons/react/dist/ssr/ShieldCheck'
import { UserCircle } from '@phosphor-icons/react/dist/ssr/UserCircle'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Button, Input, SurfaceBezel } from '../components/ui/index.ts'
import { cn } from '../lib/cn.ts'
import { refusalAt, refusalOf, type AccountWords, type Refusal } from './account-words.ts'
import { useHydrated } from './hydrated.ts'
import { send } from './request.ts'

const NAME_MAX = 80

export function AccountForms({
  id,
  name,
  email,
  emailLine,
  labLine,
  administrator,
  words,
}: {
  id: string
  name: string
  email: string | null
  emailLine: string
  labLine: string
  administrator: boolean
  words: AccountWords
}) {
  const url = `/admin/api/accounts/${encodeURIComponent(id)}`
  const enhanced = useHydrated()
  const [newName, setNewName] = useState(name)
  const [nameRefusal, setNameRefusal] = useState<Refusal | null>(null)
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [passwordRefusal, setPasswordRefusal] = useState<Refusal | null>(null)

  const saveName = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    const refusal = refusalOf(await send('PATCH', url, { name: newName }), words)
    setNameRefusal(refusal)
    if (!refusal) window.location.reload()
  }

  const savePassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (password !== repeat) {
      setPasswordRefusal({ field: 'repeatPassword', text: words.passwordsDiffer })
      return
    }
    const refusal = refusalOf(await send('PATCH', url, { password, currentPassword: current }), words)
    setPasswordRefusal(refusal)
    if (!refusal) {
      setCurrent('')
      setPassword('')
      setRepeat('')
    }
  }

  return (
    <div className="admin-cards">
      <SurfaceBezel variant="card" editorUi className="admin-card-bezel" innerClassName="admin-card-inner p-0">
        <form className="admin-card admin-form" method="post" onSubmit={saveName} aria-labelledby="your-name">
          <div className="admin-card-header flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="admin-card-icon inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-wash-secondary text-elsa-accent-secondary-read"
            >
              <UserCircle size={18} weight="light" aria-hidden="true" />
            </span>
            <h1 id="your-name">{words.yourName}</h1>
          </div>
          <fieldset disabled={!enhanced}>
            <Field label={words.yourName} error={refusalAt(nameRefusal, 'name')} hint={`${[...newName].length} / ${NAME_MAX}`}>
              <Input
                name="name"
                required
                maxLength={NAME_MAX}
                value={newName}
                aria-invalid={refusalAt(nameRefusal, 'name') ? true : undefined}
                className="bg-elsa-bg"
                onChange={(event) => setNewName(event.target.value)}
              />
            </Field>
            <p className="admin-note account-lab">
              {labLine} {!administrator && words.labHelp}
            </p>
            {!administrator && <p className="admin-note">{words.nameShownPublicly}</p>}
            <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
              {words.save}
            </Button>
          </fieldset>
        </form>
      </SurfaceBezel>

      <SurfaceBezel variant="card" editorUi className="admin-card-bezel" innerClassName="admin-card-inner p-0">
        <form className="admin-card admin-form" method="post" onSubmit={savePassword} aria-labelledby="change-password">
          <div className="admin-card-header flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="admin-card-icon inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-elsa-rule-soft bg-elsa-wash-secondary text-elsa-accent-secondary-read"
            >
              <ShieldCheck size={18} weight="light" aria-hidden="true" />
            </span>
            <h2 id="change-password">{words.changePassword}</h2>
          </div>
          <p className="admin-note account-email" data-clamp="" title={email ?? undefined}>
            {emailLine}
          </p>
          {!administrator && <p className="admin-note">{words.emailHelp}</p>}
          <fieldset disabled={!enhanced}>
            <input type="text" name="username" autoComplete="username" value={email ?? ''} readOnly hidden />
            <Field label={words.currentPassword} error={refusalAt(passwordRefusal, 'currentPassword')}>
              <Input
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                required
                aria-invalid={refusalAt(passwordRefusal, 'currentPassword') ? true : undefined}
                className="bg-elsa-bg"
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </Field>
            <Field label={words.newPassword} error={refusalAt(passwordRefusal, 'password')}>
              <Input
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                maxLength={256}
                aria-invalid={refusalAt(passwordRefusal, 'password') ? true : undefined}
                className="bg-elsa-bg"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <Field label={words.repeatPassword} error={refusalAt(passwordRefusal, 'repeatPassword')}>
              <Input
                name="repeatPassword"
                type="password"
                autoComplete="new-password"
                required
                aria-invalid={refusalAt(passwordRefusal, 'repeatPassword') ? true : undefined}
                className="bg-elsa-bg"
                value={repeat}
                onChange={(event) => setRepeat(event.target.value)}
              />
            </Field>
            <Button type="submit" variant="primary" size="md" className="admin-submit mt-1 w-full font-elsa-heading font-semibold">
              {words.save}
            </Button>
          </fieldset>
          <p className="admin-note">{words.sessionsEnded}</p>
        </form>
      </SurfaceBezel>
    </div>
  )
}

export function Field({
  label,
  error,
  hint,
  htmlFor,
  children,
}: {
  label: string
  error?: string | undefined
  hint?: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="admin-field-group">
      {htmlFor ? (
        <div className="admin-field">
          <label htmlFor={htmlFor}>{label}</label>
          {children}
        </div>
      ) : (
        <label className="admin-field">
          <span>{label}</span>
          {children}
        </label>
      )}
      {(error || hint) && (
        <p
          className={cn(
            error
              ? 'admin-error admin-error--inline flex items-start gap-1.5 rounded-lg border border-elsa-danger/25 bg-elsa-wash-danger px-2.5 py-1.5 font-medium text-elsa-danger-read'
              : 'admin-hint tabular-nums',
          )}
          role={error ? 'alert' : undefined}
        >
          {error ? <WarningCircle size={14} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" /> : null}
          {error ?? hint}
        </p>
      )}
    </div>
  )
}
