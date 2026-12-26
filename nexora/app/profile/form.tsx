'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { Avatar } from '@/components/avatar'
import { Form } from '@/components/form'
import { useT } from '@/components/i18n'
import { errorText } from '@/lib/errors'
import { shrink, upload } from '@/lib/photos'
import { browserClient } from '@/lib/supabase-browser'

type Props = { id: string; name: string; bio: string; photo: string | null; path: string | null; closed: boolean }

export function ProfileForm({ id, name, bio, photo, path, closed }: Props) {
  const t = useT()
  const router = useRouter()
  const file = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function setPhoto(picked: File | undefined) {
    if (!picked) return
    setBusy(true)
    setError('')
    try {
      const [next] = await upload(id, [await shrink(picked, 512)])
      const { error } = await browserClient().from('profiles').update({ photo: next }).eq('id', id)
      if (error) throw error
      if (path) await browserClient().storage.from('photos').remove([path])
      router.refresh()
    } catch (cause) {
      setError(errorText(cause as Error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="with-orb">
        <Avatar person={{ id, name, photo }} large />
        <button type="button" className="quiet" disabled={busy} onClick={() => file.current?.click()}>{busy ? t('Подождите…') : t('Сменить фото')}</button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={t('Сменить фото')} onChange={(event) => setPhoto(event.target.files?.[0])} />
      </div>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <Form
        submit={t('Сохранить')}
        stay
        onSubmit={async ({ display_name = '', bio = '', closed }) => {
          const { error } = await browserClient().from('profiles').update({ display_name: display_name.trim(), bio: bio.trim(), is_private: closed === 'on' }).eq('id', id)
          if (error) throw error
          router.refresh()
          return t('Сохранено')
        }}
      >
        <label>
          {t('Имя')}
          <input name="display_name" defaultValue={name} maxLength={80} required />
        </label>
        <label>
          {t('О себе')}
          <textarea name="bio" rows={3} defaultValue={bio} maxLength={300} />
        </label>
        <label className="check">
          <input type="checkbox" name="closed" defaultChecked={closed} />
          {t('Закрытый профиль: посты видят только те, кого я одобрю')}
        </label>
      </Form>
    </>
  )
}
