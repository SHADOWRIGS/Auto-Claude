'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function ResetForm() {
  return (
    <Form
      submit="Сохранить пароль"
      onSubmit={async ({ password = '' }) => {
        const { auth } = browserClient()
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        await auth.signOut({ scope: 'others' }) // вор со старым паролем теряет сессию
        window.location.assign('/app')
      }}
    >
      <label>
        Новый пароль, не меньше 10 символов
        <input name="password" type="password" autoComplete="new-password" minLength={10} required />
      </label>
    </Form>
  )
}
