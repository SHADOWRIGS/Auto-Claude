'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function RegisterForm({ withCode = false }: { withCode?: boolean }) {
  return (
    <Form
      submit="Создать аккаунт"
      onSubmit={async ({ email = '', password = '', display_name, setup_code }) => {
        const { error } = await browserClient().auth.signUp({
          email,
          password,
          options: {
            data: { display_name, ...(setup_code && { setup_code: setup_code.trim() }) },
            emailRedirectTo: `${window.location.origin}/auth/confirm`,
          },
        })
        if (error) throw error
        return 'Проверьте почту и откройте ссылку из письма в этом же браузере.'
      }}
    >
      {withCode && (
        <label>
          Код владельца
          <input name="setup_code" autoComplete="off" required />
        </label>
      )}
      <label>
        Имя
        <input name="display_name" autoComplete="name" maxLength={80} required />
      </label>
      <label>
        Почта
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Пароль, не меньше 10 символов
        <input name="password" type="password" autoComplete="new-password" minLength={10} required />
      </label>
    </Form>
  )
}
