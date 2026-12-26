'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { morePosts } from '@/app/actions'
import type { FeedQuery, Post } from '@/lib/posts'
import { useT } from './i18n'
import { PostCard } from './post-card'

const PAGE = 12

export function Feed({ initial, query, guest }: { initial: Post[]; query: FeedQuery; guest: boolean }) {
  const t = useT()
  const router = useRouter()
  const [posts, setPosts] = useState(initial)
  const [more, setMore] = useState(initial.length === PAGE)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function load() {
    setBusy(true)
    setFailed(false)
    try {
      const next = await morePosts({ ...query, before: posts.at(-1)!.created_at })
      setPosts((list) => [...list, ...next])
      setMore(next.length === PAGE)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  function gone(post: Post) {
    setPosts((list) => list.filter((item) => item !== post))
    if (posts.length === 1) router.refresh() // страница покажет, что постов нет
  }

  return (
    <>
      <div className="wall">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} guest={guest} onGone={() => gone(post)} />
        ))}
      </div>
      {failed && <p className="error" role="alert">{t('Нет связи с сервером. Проверьте интернет.')}</p>}
      {more && posts.length > 0 && <button className="quiet center" disabled={busy} onClick={load}>{busy ? t('Подождите…') : t('Показать ещё')}</button>}
    </>
  )
}
