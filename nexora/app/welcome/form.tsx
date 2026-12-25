'use client'

import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { browserClient } from '@/lib/supabase-browser'

export function WelcomeForm({ id, name, next }: { id: string; name: string; next: string }) {
  const t = useT()
  return (
    <Form
      submit={t('Продолжить')}
      onSubmit={async ({ display_name = '' }) => {
        const supabase = browserClient()
        const saved = await supabase.from('profiles').update({ display_name: display_name.trim() }).eq('id', id)
        if (saved.error) throw saved.error
        const { error } = await supabase.rpc('confirm_adult')
        if (error) throw error
        window.location.assign(next)
      }}
    >
      <label>
        {t('Как вас зовут?')}
        <input name="display_name" defaultValue={name} maxLength={80} autoComplete="name" required />
      </label>
      <label className="check">
        <input type="checkbox" required />
        {t('Мне есть 18 лет')}
      </label>
    </Form>
  )
}
