'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useI18n } from '@/components/i18n'
import { More } from '@/components/more'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'

type Result = PromiseLike<{ error: { message: string } | null }>

// Кнопка одного действия: выполняет и обновляет страницу.
function Act({ action, className, children }: { action: () => Result; className?: string; children: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <button
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          setError('')
          const { error } = await action()
          setBusy(false)
          if (error) setError(errorText(error))
          else router.refresh()
        }}
      >
        {children}
      </button>
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  )
}

export function FollowButton({ id, following }: { id: string; following: boolean | null }) {
  const { t } = useI18n()
  const table = () => browserClient().from('follows')
  if (following === null) return <Act action={() => table().insert({ followee_id: id })}>{t('Подписаться')}</Act>
  return <Act className="quiet" action={() => table().delete().eq('followee_id', id)}>{following ? t('Отписаться') : t('Отменить заявку')}</Act>
}

export function UnblockButton({ id }: { id: string }) {
  const { t } = useI18n()
  return <Act className="quiet" action={() => browserClient().from('blocks').delete().eq('blocked_id', id)}>{t('Разблокировать')}</Act>
}

export function BanButton({ id, banned }: { id: string; banned: boolean }) {
  const { t } = useI18n()
  return (
    <section className="row">
      <span className="muted">{banned ? t('Аккаунт ограничен модератором.') : t('Вы модератор и можете ограничить этот аккаунт.')}</span>
      <Act className="quiet danger" action={() => browserClient().rpc('set_ban', { p_user: id, p_banned: !banned })}>{banned ? t('Снять ограничение') : t('Ограничить')}</Act>
    </section>
  )
}

export function Requests({ people }: { people: { id: string; name: string }[] }) {
  const { t } = useI18n()
  const table = () => browserClient().from('follows')
  return (
    <section>
      <h2>{t('Хотят подписаться')}</h2>
      <ul className="list">
        {people.map(({ id, name }) => (
          <li key={id} className="row">
            <a href={`/u/${id}`}><bdi>{name || t('Без имени')}</bdi></a>
            <span className="row">
              <Act action={() => table().update({ accepted: true }).eq('follower_id', id)}>{t('Одобрить')}</Act>
              <Act className="quiet" action={() => table().delete().eq('follower_id', id)}>{t('Отклонить')}</Act>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ProfileMore({ id, name }: { id: string; name: string }) {
  const router = useRouter()
  return <More target={{ profile_id: id }} author={{ id, name }} mine={false} onGone={() => router.refresh()} />
}
