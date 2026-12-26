'use client'

import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { browserClient } from '@/lib/supabase-browser'

export function LoginForm({ next }: { next: string }) {
  const t = useT()
  return (
    <Form
      submit={t('Войти')}
      onSubmit={async ({ email = '', password = '' }) => {
        const { error } = await browserClient().auth.signInWithPassword({ email, password })
        if (error) throw error
        window.location.assign(next) // при включённой 2FA сервер отправит на /mfa
      }}
    >
      <label>
        {t('Почта')}
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        {t('Пароль')}
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
    </Form>
  )
}
