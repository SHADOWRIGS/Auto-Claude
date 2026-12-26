import Link from 'next/link'
import { Feed } from '@/components/feed'
import { Shell } from '@/components/shell'
import { requireAccess } from '@/lib/access'
import { getT } from '@/lib/i18n/server'
import { loadFeed, type FeedQuery } from '@/lib/posts'
import { ClaimCard } from './claim'

const SCOPES = [['all', 'Все'], ['following', 'Подписки']] as const
const KINDS = [['all', 'Всё'], ['ai', 'Только AI'], ['human', 'Без AI']] as const

export default async function FeedPage({ searchParams }: PageProps<'/feed'>) {
  const params = await searchParams
  const scope = params.scope === 'following' ? 'following' : 'all'
  const ai = params.ai === 'ai' || params.ai === 'human' ? params.ai : 'all'
  const session = await requireAccess('/feed')
  const [t, posts] = await Promise.all([getT(), loadFeed(session.supabase, { scope, ai })])
  const query: FeedQuery = { scope, ai }
  return (
    <Shell session={session} wide>
      <h1 className="sr">{t('Лента')}</h1>
      {session.access.can_claim && <ClaimCard ready={session.access.factor_count > 0} />}
      {session.access.banned && <p className="notice">{t('Модератор ограничил ваш аккаунт: читать можно, писать нельзя.')}</p>}
      <div className="filters">
        <nav className="segments" aria-label={t('Чьи посты')}>
          {SCOPES.map(([key, label]) => <Link key={key} href={`/feed?scope=${key}&ai=${ai}`} aria-current={scope === key ? 'true' : undefined}>{t(label)}</Link>)}
        </nav>
        <nav className="segments" aria-label={t('Посты с AI')}>
          {KINDS.map(([key, label]) => <Link key={key} href={`/feed?scope=${scope}&ai=${key}`} aria-current={ai === key ? 'true' : undefined}>{t(label)}</Link>)}
        </nav>
      </div>
      {posts.length ? (
        <Feed key={`${scope}${ai}${posts[0]!.id}`} initial={posts} query={query} guest={false} />
      ) : (
        <div className="empty">
          <p className="lead">{scope === 'following' ? t('Здесь будут посты тех, на кого вы подпишетесь.') : t('Здесь пока пусто. Покажите первый пост.')}</p>
          <Link className="button main" href={scope === 'following' ? '/feed' : '/create'}>{scope === 'following' ? t('Посмотреть все посты') : t('Создать')}</Link>
        </div>
      )}
    </Shell>
  )
}
