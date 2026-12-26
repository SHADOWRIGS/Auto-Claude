'use client'

import { useRef, useState } from 'react'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { Form } from './form'
import { useT } from './i18n'
import { Icon } from './icons'

export const REASONS = {
  children: 'Вредит детям',
  fraud: 'Мошенничество',
  fake: 'Выдаёт себя за другого или подделка',
  violence: 'Угрозы, насилие, травля',
  adult: 'Откровенное содержание',
  other: 'Другое',
}

type Target = { post_id: string } | { comment_id: string } | { profile_id: string }
type Props = { target: Target; author: { id: string; name: string }; mine: boolean; onGone: () => void }

// Окно «Ещё»: удалить своё, пожаловаться или заблокировать автора.
export function More({ target, author, mine, onGone }: Props) {
  const t = useT()
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState('')

  async function act(action: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await action
    if (error) return setError(errorText(error))
    dialog.current?.close()
    onGone()
  }
  async function remove() {
    if (!('post_id' in target)) return browserClient().from('comments').delete().eq('id', id)
    const { data, error } = await browserClient().from('posts').delete().eq('id', id).select('photos')
    const photos = (data?.[0]?.photos ?? []) as string[]
    if (photos.length) await browserClient().storage.from('photos').remove(photos)
    return { error }
  }
  const id = 'post_id' in target ? target.post_id : 'comment_id' in target ? target.comment_id : ''

  return (
    <>
      <button className="more" aria-label={t('Ещё')} onClick={() => dialog.current?.showModal()}><Icon name="more" /></button>
      <dialog ref={dialog} aria-label={t('Ещё')} onClick={(event) => event.target === dialog.current && dialog.current.close()}>
        <div className="dialog">
          {mine ? (
            <>
              <h2>{t('Удалить навсегда?')}</h2>
              <p className="muted">{t('Вернуть будет нельзя.')}</p>
              <button className="danger-fill" onClick={() => act(remove())}>{t('Да, удалить')}</button>
            </>
          ) : (
            <>
              <h2>{t('Пожаловаться')}</h2>
              <Form
                submit={t('Отправить жалобу')}
                onSubmit={async ({ reason, note }) => {
                  const { error } = await browserClient().from('reports').insert({ ...target, reason, note })
                  if (error) throw error
                  return t('Спасибо. Модератор посмотрит жалобу.')
                }}
              >
                <label>
                  {t('Что не так?')}
                  <select name="reason" required defaultValue="">
                    <option value="" disabled>{t('Выберите причину')}</option>
                    {Object.entries(REASONS).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
                  </select>
                </label>
                <label>
                  {t('Подробности, если хотите')}
                  <textarea name="note" rows={2} maxLength={500} />
                </label>
              </Form>
              <button className="quiet danger" onClick={() => act(browserClient().from('blocks').insert({ blocked_id: author.id }))}>
                {t('Заблокировать: {name}', { name: author.name })}
              </button>
              <p className="hint">{t('Вы не будете видеть друг друга. Снять блокировку можно в настройках.')}</p>
            </>
          )}
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="quiet" onClick={() => dialog.current?.close()}>{t('Закрыть')}</button>
        </div>
      </dialog>
    </>
  )
}
