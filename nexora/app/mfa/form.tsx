'use client'

import { CodeField, Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

export function MfaForm({ factors, next }: { factors: { id: string; name: string }[]; next: string }) {
  const t = useT()
  return (
    <Form
      submit={t('Подтвердить')}
      onSubmit={async ({ factorId = '', code = '' }) => {
        const { error } = await browserClient().auth.mfa.challengeAndVerify({ factorId, code })
        if (error) throw error
        window.location.assign(next)
      }}
    >
      <label>
        {t('Устройство')}
        <select name="factorId">
          {factors.map((factor) => (
            <option key={factor.id} value={factor.id}>{factor.name}</option>
          ))}
        </select>
      </label>
      <CodeField />
    </Form>
  )
}
