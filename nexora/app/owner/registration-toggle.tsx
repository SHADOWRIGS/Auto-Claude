'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

export function RegistrationToggle({ open }: { open: boolean }) {
  const t = useT()
  return (
    <Form
      submit={open ? t('Закрыть регистрацию') : t('Открыть регистрацию')}
      onSubmit={async () => {
        const { error } = await browserClient().rpc('set_registration', { p_open: !open })
        if (error) throw error
        window.location.reload()
      }}
    />
  )
}
