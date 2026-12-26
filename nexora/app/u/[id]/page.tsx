import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Avatar } from '@/components/avatar'
import { Feed } from '@/components/feed'
import { Shell } from '@/components/shell'
import { viewer } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { isId } from '@/lib/load-agent'
import { loadFeed, signer } from '@/lib/posts'
import { BanButton, FollowButton, ProfileMore, Requests, UnblockButton } from './actions'

export type Card = {
  id: string
  name: string
  bio: string
  photo: string | null
  is_private: boolean
  me: boolean
  visible: boolean
  blocked: boolean
  banned: boolean
  following: boolean | null // null — нет подписки, false — ждёт одобрения
  followers_count: number
  following_count: number
  posts_count: number
}

export default async function PersonPage({ params }: PageProps<'/u/[id]'>) {
  const { id } = await params
  if (!isId(id)) notFound()
  const session = await viewer(`/u/${id}`)
  const { supabase, user, access } = session
  const [t, { data, error }, posts] = await Promise.all([getT(), supabase.rpc('profile_card', { p_user: id }), loadFeed(supabase, { author: id })])
  if (error) throw new Error(`profile_card: ${error.message}`)
  if (!data) notFound()
  const card = data as Card
  const [url, people] = await Promise.all([
    signer(supabase, [card.photo]),
    card.me ? supabase.rpc('my_people').then(({ data }) => data as { requests: { id: string; name: string }[] } | null) : null,
  ])
  const name = card.name || t('Без имени')
  return (
    <Shell session={session} wide>
      <div className="person">
        <Avatar person={{ id: card.id, name: card.name, photo: url(card.photo) }} large />
        <div>
          <h1><bdi>{name}</bdi></h1>
          {card.bio && <p dir="auto">{card.bio}</p>}
          <p className="muted">
            {t('Посты: {n}', { n: card.posts_count })} · {t('Подписчики: {n}', { n: card.followers_count })} · {t('Подписки: {n}', { n: card.following_count })}
          </p>
        </div>
        <div className="person-actions">
          {card.me && <Link className="button quiet" href="/profile">{t('Изменить профиль')}</Link>}
          {!card.me && user && (card.blocked ? <UnblockButton id={id} /> : !card.banned && <FollowButton id={id} following={card.following} />)}
          {!user && <Link className="button" href="/register">{t('Подписаться')}</Link>}
          {!card.me && user && !card.blocked && <ProfileMore id={id} name={card.name} />}
        </div>
      </div>
      {!card.me && access?.is_moderator && <BanButton id={id} banned={card.banned} />}
      {!!people?.requests.length && <Requests people={people.requests} />}
      {posts.length > 0 ? (
        <Feed key={posts[0]!.id} initial={posts} query={{ author: id }} guest={!user} />
      ) : (
        <div className="empty">
          <p className="lead">
            {card.blocked ? t('Вы заблокировали этого человека.')
              : !card.visible ? t('Это закрытый профиль. Посты видят только одобренные подписчики.')
                : card.me ? t('Здесь будут ваши посты.') : t('Постов пока нет.')}
          </p>
          {card.me && <Link className="button main" href="/create">{t('Создать первый')}</Link>}
        </div>
      )}
    </Shell>
  )
}
