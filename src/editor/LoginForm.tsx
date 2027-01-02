'use client'

import { ArrowRight } from '@phosphor-icons/react/dist/ssr/ArrowRight'
import { WarningCircle } from '@phosphor-icons/react/dist/ssr/WarningCircle'
import { useId, useState, type FormEvent } from 'react'
import { Button, Input } from '../components/ui/index.ts'
import { cn } from '../lib/cn.ts'
import { useHydrated } from './hydrated.ts'
import { send } from './request.ts'

export interface LoginWords {
  email: string
  password: string
  signIn: string
  loginFailed: string
  loginLocked: string
  requestFailed: string
  sessionNotKept: string
}

export function LoginForm({ words, onSuccess }: { words: LoginWords; onSuccess?: () => void }) {
  const enhanced = useHydrated()
  const emailId = useId()
  const passwordId = useId()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    const answer = await send('POST', '/admin/api/login', { email, password })
    if (answer?.status === 204) {
      if (onSuccess) return onSuccess()
      if ((await send('GET', '/admin/api/me'))?.status !== 401) return window.location.reload()
    }
    setBusy(false)
    setPassword('')
    setError(
      answer?.status === 204
        ? words.sessionNotKept
        : answer?.status === 401
          ? words.loginFailed
          : answer?.status === 429
            ? words.loginLocked
            : words.requestFailed,
    )
  }

  return (
    <form className="login-form flex flex-col gap-3" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!enhanced || busy} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
        <div className="login-field flex flex-col gap-1.5">
          <label htmlFor={emailId} className="font-elsa-body text-xs font-medium text-elsa-text-muted">
            {words.email}
          </label>
          <Input
            id={emailId}
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={error !== '' ? true : undefined}
            className="login-input h-10 bg-elsa-bg"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="login-field flex flex-col gap-1.5">
          <label htmlFor={passwordId} className="font-elsa-body text-xs font-medium text-elsa-text-muted">
            {words.password}
          </label>
          <Input
            id={passwordId}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={error !== '' ? true : undefined}
            className="login-input h-10 bg-elsa-bg"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="lg"
          className="login-submit mt-1 w-full justify-between pl-6 font-elsa-heading text-sm font-semibold shadow-elsa-soft"
          trailingIcon={<ArrowRight size={15} weight="light" aria-hidden="true" />}
        >
          {words.signIn}
        </Button>
      </fieldset>
      <p
        className={cn(
          'admin-error m-0 text-xs leading-relaxed',
          error !== ''
            ? 'flex items-start gap-2 rounded-xl border border-elsa-danger/30 bg-elsa-wash-danger px-3.5 py-2.5 font-medium text-elsa-danger-read'
            : 'min-h-5',
        )}
        role="alert"
        data-has-error={error !== '' ? '' : undefined}
      >
        {error !== '' ? (
          <WarningCircle size={15} weight="light" aria-hidden="true" className="mt-0.5 shrink-0" />
        ) : null}
        {error}
      </p>
    </form>
  )
}
