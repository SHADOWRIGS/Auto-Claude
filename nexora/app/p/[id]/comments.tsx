'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Avatar } from '@/components/avatar'
import { useI18n } from '@/components/i18n'
import { More } from '@/components/more'
import { ago } from '@/components/post-card'
import { errorText } from '@/lib/errors'
import type { Comment } from '@/lib/posts'
import { browserClient } from '@/lib/supabase-browser'

export function Comments({ post, own, guest, comments }: { post: string; own: boolean; guest: boolean; comments: Comment[] }) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function send() {
    setBusy(true)
    setError('')
    const { error } = await browserClient().from('comments').insert({ post_id: post, text: text.trim() })
    setBusy(false)
    if (error) return setError(errorText(error))
    setText('')
    router.refresh()
  }

  return (
    <div className="comments" id="comments">
      <h2>{t('Комментарии')}</h2>
      {comments.length === 0 && <p className="muted">{t('Пока никто не ответил.')}</p>}
      <ul>
        {comments.map((comment) => (
          <li key={comment.id}>
            <Avatar person={comment.author} />
            <div>
              <p className="comment-top">
                <Link href={`/u/${comment.author.id}`}><bdi>{comment.author.name || t('Без имени')}</bdi></Link>
                <time dateTime={comment.created_at} suppressHydrationWarning>{ago(comment.created_at, lang)}</time>
              </p>
              <p className="comment-text" dir="auto">{comment.text}</p>
            </div>
            {!guest && <More target={{ comment_id: comment.id }} author={comment.author} mine={comment.mine || own} onGone={() => router.refresh()} />}
          </li>
        ))}
      </ul>
      {guest ? (
        <p><Link href={`/login?next=/p/${post}`}>{t('Войдите, чтобы ответить')}</Link></p>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); void send() }}>
          <label>
            {t('Ваш комментарий')}
            <textarea rows={2} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} dir="auto" required />
          </label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button disabled={busy || !text.trim()}>{busy ? t('Подождите…') : t('Ответить')}</button>
        </form>
      )}
    </div>
  )
}
