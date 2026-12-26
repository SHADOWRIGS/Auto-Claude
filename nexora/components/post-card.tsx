'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { errorText } from '@/lib/errors'
import { LOCALES, type Lang } from '@/lib/i18n'
import type { Post } from '@/lib/posts'
import { browserClient } from '@/lib/supabase-browser'
import { Avatar } from './avatar'
import { useI18n } from './i18n'
import { Icon } from './icons'
import { More } from './more'
import { Poster } from './poster'

export function ago(date: string, lang: Lang) {
  const minutes = Math.round((Date.parse(date) - Date.now()) / 60000)
  const format = new Intl.RelativeTimeFormat(LOCALES[lang], { numeric: 'auto', style: 'short' })
  if (minutes > -60) return format.format(Math.min(minutes, 0), 'minute')
  if (minutes > -1440) return format.format(Math.round(minutes / 60), 'hour')
  if (minutes > -43200) return format.format(Math.round(minutes / 1440), 'day')
  return new Date(date).toLocaleDateString(LOCALES[lang], { dateStyle: 'medium', timeZone: 'Asia/Jerusalem' })
}

type Props = { post: Post; guest: boolean; full?: boolean; onGone?: () => void }

export function PostCard({ post, guest, full, onGone }: Props) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [liked, setLiked] = useState(post.liked)
  const [error, setError] = useState('')
  const likes = post.likes_count + Number(liked) - Number(post.liked)

  async function like() {
    if (guest) return router.push('/register')
    const next = !liked
    setLiked(next)
    setError('')
    const table = browserClient().from('likes')
    const { error } = next ? await table.insert({ post_id: post.id }) : await table.delete().eq('post_id', post.id)
    if (error) {
      setLiked(!next)
      setError(errorText(error))
    }
  }

  const picture = post.photos.length ? (
    <div className="photos" tabIndex={post.photos.length > 1 ? 0 : undefined}>
      {post.photos.map((url, index) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={url} src={url} loading="lazy" alt={t('Фото {n} из {total}', { n: index + 1, total: post.photos.length })} />
      ))}
    </div>
  ) : post.poster && <Poster poster={post.poster} />

  return (
    <article className="post">
      <header>
        <Link href={`/u/${post.author.id}`} className="who">
          <Avatar person={post.author} />
          <span className="clip"><bdi>{post.author.name || t('Без имени')}</bdi></span>
        </Link>
        <time dateTime={post.created_at} suppressHydrationWarning>{ago(post.created_at, lang)}</time>
        {post.ai && <span className="ai" title={t('Сделано с помощью AI')}>AI</span>}
        {!guest && (
          <More target={{ post_id: post.id }} author={post.author} mine={post.mine} onGone={onGone ?? (() => router.push('/feed'))} />
        )}
      </header>
      {full || !picture ? picture : <Link href={`/p/${post.id}`} className="picture" aria-label={t('Открыть пост')}>{picture}</Link>}
      {post.hidden && <p className="notice">{t('Пост скрыт модератором, его видите только вы.')}</p>}
      {post.text && <p className={`post-text${full ? '' : ' short'}`} dir="auto">{post.text}</p>}
      {post.remix && <p className="hint post-note"><Link href={`/p/${post.remix.id}`}>{t('По мотивам поста: {name}', { name: post.remix.name })}</Link></p>}
      {error && <p className="error post-note" role="alert">{t(error)}</p>}
      <div className="tabs">
        <button aria-pressed={liked} aria-label={t('Нравится: {n}', { n: likes })} onClick={like}><Icon name="heart" />{likes}</button>
        <Link href={`/p/${post.id}#comments`} aria-label={t('Комментарии: {n}', { n: post.comments_count })}><Icon name="talk" />{post.comments_count}</Link>
        <Link href={guest ? `/?like=${post.id}#try` : `/create?like=${post.id}`} className="same">{t('Сделать так же')}</Link>
      </div>
    </article>
  )
}
