'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { errorText } from '@/lib/errors'

type Props = {
  children: ReactNode
  submit: string
  // Возвращает текст успеха или ничего, если страница уже меняется.
  onSubmit: (values: Record<string, string>) => Promise<string | void>
}

export function Form({ children, submit, onSubmit }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  async function handle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(
      [...new FormData(event.currentTarget)].map(([name, value]) => [name, String(value)]),
    )
    setBusy(true)
    setError('')
    try {
      const message = await onSubmit(values)
      if (message) setDone(message)
    } catch (cause) {
      setError(errorText(cause as Error))
    } finally {
      setBusy(false)
    }
  }

  if (done) return <p className="notice" role="status">{done}</p>
  return (
    <form method="post" onSubmit={handle}>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Подождите…' : submit}</button>
    </form>
  )
}

export function CodeField() {
  return (
    <label>
      Код из приложения
      <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
    </label>
  )
}
