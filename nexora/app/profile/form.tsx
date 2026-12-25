'use client'

import { useRouter } from 'next/navigation'
import { Form } from '@/components/form'
import { browserClient } from '@/lib/supabase-browser'

export function ProfileForm({ id, name, bio }: { id: string; name: string; bio: string }) {
  const router = useRouter()
  return (
    <Form
      submit="Сохранить"
      stay
      onSubmit={async ({ display_name = '', bio = '' }) => {
        const { error } = await browserClient().from('profiles').update({ display_name: display_name.trim(), bio: bio.trim() }).eq('id', id)
        if (error) throw error
        router.refresh()
        return 'Сохранено'
      }}
    >
      <label>
        Имя
        <input name="display_name" defaultValue={name} maxLength={80} required />
      </label>
      <label>
        О себе
        <textarea name="bio" rows={4} defaultValue={bio} maxLength={300} />
      </label>
    </Form>
  )
}
