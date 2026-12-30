'use client'

import { useState, type FormEvent } from 'react'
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
    <form className="admin-form" method="post" onSubmit={submit} noValidate>
      <fieldset disabled={!enhanced || busy}>
        <label className="admin-field">
          <span>{words.email}</span>
          <input
            name="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="admin-field">
          <span>{words.password}</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button type="submit" className="admin-submit">
          {words.signIn}
        </button>
      </fieldset>
      <p className="admin-error" role="alert">
        {error}
      </p>
    </form>
  )
}
