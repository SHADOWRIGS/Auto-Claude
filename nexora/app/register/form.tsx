'use client'

import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { browserClient } from '@/lib/supabase-browser'

export function RegisterForm({ withCode = false }: { withCode?: boolean }) {
  const t = useT()
  return (
    <Form
      submit={t('Создать аккаунт')}
      onSubmit={async ({ email = '', password = '', display_name, setup_code }) => {
        const { error } = await browserClient().auth.signUp({
          email,
          password,
          options: {
            // Без галочки 18+ форма не отправляется.
            data: { display_name, adult: 'true', ...(setup_code && { setup_code: setup_code.trim() }) },
            // Сразу к созданию: там гостя ждёт его черновик.
            emailRedirectTo: `${window.location.origin}/auth/confirm?next=/create`,
          },
        })
        if (error) throw error
        return t('Проверьте почту и откройте ссылку из письма в этом же браузере.')
      }}
    >
      {withCode && (
        <label>
          {t('Код владельца')}
          <input name="setup_code" autoComplete="off" required />
        </label>
      )}
      <label>
        {t('Имя')}
        <input name="display_name" autoComplete="name" maxLength={80} required />
      </label>
      <label>
        {t('Почта')}
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        {t('Пароль, не меньше 10 символов')}
        <input name="password" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label className="check">
        <input type="checkbox" required />
        {t('Мне есть 18 лет')}
      </label>
    </Form>
  )
}
