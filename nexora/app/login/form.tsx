'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function LoginForm() {
  return (
    <Form
      submit="Войти"
      onSubmit={async ({ email = '', password = '' }) => {
        const { error } = await browserClient().auth.signInWithPassword({ email, password })
        if (error) throw error
        window.location.assign('/app') // при включённой 2FA сервер отправит на /mfa
      }}
    >
      <label>
        Почта
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Пароль
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
    </Form>
  )
}
