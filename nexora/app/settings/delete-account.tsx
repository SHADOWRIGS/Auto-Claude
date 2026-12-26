'use client'

import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { browserClient } from '@/lib/supabase-browser'

export function DeleteAccount({ id }: { id: string }) {
  const t = useT()
  return (
    <details className="quiet-details">
      <summary>{t('Удалить аккаунт')}</summary>
      <p>{t('Навсегда удалятся профиль, посты, фото, комментарии, агенты и их память. Вернуть их нельзя.')}</p>
      <Form
        submit={t('Удалить навсегда')}
        onSubmit={async () => {
          const supabase = browserClient()
          const bucket = supabase.storage.from('photos')
          const { data: files, error: listError } = await bucket.list(id, { limit: 1000 })
          if (listError) throw listError
          // Сначала аккаунт: если база откажет, фото останутся на месте.
          const { error } = await supabase.rpc('delete_account')
          if (error) throw error
          if (files.length) await bucket.remove(files.map((file) => `${id}/${file.name}`))
          await supabase.auth.signOut({ scope: 'local' })
          window.location.assign('/')
        }}
      >
        <label className="check">
          <input type="checkbox" required />
          {t('Понимаю, что вернуть ничего нельзя')}
        </label>
      </Form>
    </details>
  )
}
