'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

export function ForgotForm() {
  const t = useT()
  return (
    <Form
      submit={t('Прислать ссылку')}
      onSubmit={async ({ email = '' }) => {
        const { error } = await browserClient().auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
        })
        // Ответ одинаков для любой почты, иначе форма выдаёт список пользователей.
        // Исключение одно: сбой сети, он от почты не зависит.
        if (error?.name === 'AuthRetryableFetchError') throw error
        return t('Если такой аккаунт есть, мы отправили ссылку. Откройте её в этом же браузере.')
      }}
    >
      <label>
        {t('Почта')}
        <input name="email" type="email" autoComplete="email" required />
      </label>
    </Form>
  )
}
