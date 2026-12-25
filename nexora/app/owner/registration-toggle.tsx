'use client'

import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function RegistrationToggle({ open }: { open: boolean }) {
  return (
    <Form
      submit={open ? 'Закрыть регистрацию' : 'Открыть регистрацию'}
      onSubmit={async () => {
        const { error } = await browserClient().rpc('set_registration', { p_open: !open })
        if (error) throw error
        window.location.reload()
      }}
    >
      {null}
    </Form>
  )
}
