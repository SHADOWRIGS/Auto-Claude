'use client'

import { useState, type FormEvent, type ReactNode } from 'react'
import { errorText } from '@/lib/errors'
import { useT } from './i18n'

type Props = {
  children?: ReactNode
  submit: string
  quiet?: boolean
  // Оставить форму на экране после успеха, например в настройках.
  stay?: boolean
  // Возвращает текст успеха или ничего, если страница уже меняется.
  onSubmit: (values: Record<string, string>) => Promise<string | void>
}

export function Form({ children, submit, quiet, stay, onSubmit }: Props) {
  const t = useT()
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
    setDone('')
    try {
      const message = await onSubmit(values)
      if (message) setDone(message)
    } catch (cause) {
      setError(t(errorText(cause as Error)))
    } finally {
      setBusy(false)
    }
  }

  const notice = done && <p className="notice" role="status">{done}</p>
  if (done && !stay) return notice
  return (
    <form method="post" onSubmit={handle} onChange={() => setDone('')}>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      {notice}
      <button className={quiet ? 'quiet' : undefined} disabled={busy}>{busy ? t('Подождите…') : submit}</button>
    </form>
  )
}

export function CodeField() {
  const t = useT()
  return (
    <label>
      {t('Код из приложения')}
      <input className="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
    </label>
  )
}
