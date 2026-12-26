'use client'

import { useState } from 'react'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { Form } from './form'
import { useT } from './i18n'

// Вход через Google и по телефону. Показывается только то, что включено в Supabase.
export function OtherWays({ google, phone, next }: { google: boolean; phone: boolean; next: string }) {
  const t = useT()
  const [error, setError] = useState('')
  if (!google && !phone) return null
  return (
    <div className="ways">
      {google && (
        <button
          className="quiet"
          onClick={async () => {
            const { error } = await browserClient().auth.signInWithOAuth({
              provider: 'google', options: { redirectTo: `${window.location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
            })
            if (error) setError(errorText(error))
          }}
        >
          {t('Продолжить с Google')}
        </button>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {phone && (
        <details>
          <summary>{t('Войти по телефону')}</summary>
          <PhoneForm onDone={() => window.location.assign(next)} />
        </details>
      )}
    </div>
  )
}

// link — привязать номер к уже открытому аккаунту.
export function PhoneForm({ link, onDone }: { link?: boolean; onDone: () => void }) {
  const t = useT()
  const [phone, setPhone] = useState('')
  if (!phone) {
    return (
      <Form
        key="phone"
        submit={t('Прислать код')}
        onSubmit={async (values) => {
          const number = `+${(values.phone ?? '').replace(/\D/g, '')}`
          const { auth } = browserClient()
          const { error } = link ? await auth.updateUser({ phone: number }) : await auth.signInWithOtp({ phone: number })
          if (error) throw error
          setPhone(number)
        }}
      >
        <label>
          {t('Телефон с кодом страны')}
          <input name="phone" type="tel" autoComplete="tel" placeholder="+972 50 123 4567" dir="ltr" required />
        </label>
      </Form>
    )
  }
  return (
    <Form
      key="code"
      submit={t('Подтвердить')}
      onSubmit={async ({ code = '' }) => {
        const { error } = await browserClient().auth.verifyOtp({ phone, token: code, type: link ? 'phone_change' : 'sms' })
        if (error) throw error
        onDone()
      }}
    >
      <label>
        {t('Код из SMS')}
        <input className="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus />
      </label>
    </Form>
  )
}
