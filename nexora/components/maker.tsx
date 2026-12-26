'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { errorText } from '@/lib/errors'
import { shrink, upload } from '@/lib/photos'
import { cleanPoster, draw, hash, TITLE_MAX, titleOf, type Poster as PosterData } from '@/lib/poster'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from './i18n'
import { Icon } from './icons'
import { Poster } from './poster'

const DRAFT = 'nexora-draft'
const EXAMPLES = ['Кот учит бабушку играть в шахматы', 'Суп за пятнадцать минут из того, что есть', 'Письмо себе через десять лет', 'Танец под звук дождя']

type Draft = { idea: string; poster: PosterData; text: string; ai: boolean; byAi?: boolean; remix?: string }
export type Source = { id: string; name: string; idea: string; poster: PosterData | null }
type Props = {
  user?: string           // нет — гость
  ai: string | null       // кто обрабатывает текст, если AI подключён
  closed?: boolean        // регистрация закрыта
  source?: Source | null  // пост, который повторяют
}

export function saveDraft(draft: Draft) {
  localStorage.setItem(DRAFT, JSON.stringify(draft))
}
function readDraft(): Draft | null {
  try {
    const value = JSON.parse(localStorage.getItem(DRAFT) ?? '') as Draft
    const poster = cleanPoster(value.poster)
    return poster && { ...value, poster }
  } catch {
    return null
  }
}

// Идея → плакат → публикация. Плакат рисуется сразу, пока человек печатает.
export function Maker({ user, ai, closed, source }: Props) {
  const t = useT()
  const router = useRouter()
  const [idea, setIdea] = useState(source?.idea ?? '')
  const [result, setResult] = useState<Draft | null>(null)
  const [photos, setPhotos] = useState<{ blob: Blob; url: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Черновик гостя ждёт его после входа.
    const draft = user && !source ? readDraft() : null
    if (draft) {
      setIdea(draft.idea)
      setResult(draft)
    }
  }, [user, source])

  const local = (text: string): PosterData => {
    const drawn = draw(titleOf(text), hash(text))
    return source?.poster ? { ...drawn, palette: source.poster.palette, pattern: source.poster.pattern } : drawn
  }
  const example = t(EXAMPLES[0]!)
  const preview = result?.poster ?? local(idea.trim() || example)

  function template() {
    const text = idea.trim()
    const poster = local(text)
    setResult({ idea: text.slice(0, 300), poster, text: poster.title === text ? '' : text, ai: false, remix: source?.id })
  }

  async function make() {
    if (!idea.trim() || busy) return
    setError('')
    if (!ai) return template()
    setBusy(true)
    try {
      const response = await fetch('/api/make', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'post', text: idea }),
      })
      const body = (await response.json()) as { code?: string; poster?: unknown; text?: string }
      const poster = cleanPoster(body.poster)
      if (!poster) throw new Error(body.code ?? 'ai_failed')
      setResult({ idea: idea.trim().slice(0, 300), poster, text: body.text ?? '', ai: true, byAi: true, remix: source?.id })
    } catch (cause) {
      setError(errorText(cause as Error))
      // На запрещённую просьбу плакат не рисуем, остальные сбои не мешают закончить без AI.
      if (!(cause as Error).message.includes('ai_refused')) template()
    } finally {
      setBusy(false)
    }
  }

  async function addPhotos(files: FileList | null) {
    setError('')
    try {
      const blobs = await Promise.all([...(files ?? [])].slice(0, 4 - photos.length).map((item) => shrink(item)))
      setPhotos((list) => [...list, ...blobs.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))])
      setResult((value) => value ?? { idea: idea.trim().slice(0, 300), poster: local(idea.trim() || example), text: idea.trim(), ai: false, remix: source?.id })
    } catch (cause) {
      setError(errorText(cause as Error))
    }
    if (file.current) file.current.value = ''
  }

  async function publish() {
    if (!result) return
    if (!user) {
      saveDraft(result)
      if (closed) return setSaved(true)
      return router.push('/register')
    }
    setBusy(true)
    setError('')
    try {
      const paths = await upload(user, photos.map((photo) => photo.blob))
      const { error } = await browserClient().from('posts').insert({
        text: result.text.trim(), idea: result.idea, poster: paths.length ? null : result.poster, photos: paths, ai: result.ai, remix_of: result.remix ?? null,
      })
      if (error) throw error
      localStorage.removeItem(DRAFT)
      router.push('/feed')
      router.refresh()
    } catch (cause) {
      setError(errorText(cause as Error))
      setBusy(false)
    }
  }

  function restart() {
    localStorage.removeItem(DRAFT)
    setResult(null)
    setPhotos([])
    setSaved(false)
    setError('')
  }

  const edit = (change: Partial<Draft>) => setResult((value) => value && { ...value, ...change })
  const picker = user && photos.length < 4 && (
    <button type="button" className="quiet" onClick={() => file.current?.click()}><Icon name="photo" />{t('Добавить фото')}</button>
  )

  return (
    <div className="maker">
      <div className="maker-view">
        {photos.length ? (
          <div className="photos" tabIndex={0}>
            {photos.map((photo, index) => (
              <div key={photo.url} className="photo-edit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt={t('Фото {n} из {total}', { n: index + 1, total: photos.length })} />
                <button type="button" className="quiet" onClick={() => setPhotos((list) => list.filter((item) => item !== photo))}>{t('Убрать')}</button>
              </div>
            ))}
          </div>
        ) : (
          <Poster poster={preview} />
        )}
        {!result && !idea.trim() && <p className="hint">{t('Это пример. Начните писать, и плакат изменится.')}</p>}
      </div>

      <div className="maker-side">
        {source && <p className="hint">{t('По мотивам поста: {name}', { name: source.name })}</p>}
        {!result ? (
          <form onSubmit={(event) => { event.preventDefault(); void make() }}>
            <label className="idea">
              {t('Напиши идею')}
              <textarea value={idea} onChange={(event) => setIdea(event.target.value)} rows={3} maxLength={2000} placeholder={t('Например: {example}', { example })} dir="auto" required />
            </label>
            {!idea && (
              <div className="starters">
                {EXAMPLES.slice(1).map((text) => <button key={text} type="button" className="quiet" onClick={() => setIdea(t(text))}>{t(text)}</button>)}
              </div>
            )}
            {error && <p className="error" role="alert">{t(error)}</p>}
            <button className="main" disabled={busy}>{busy ? t('Делаем…') : t('Сделать')}</button>
            {picker}
            {ai && <p className="hint">{t(ai)}</p>}
          </form>
        ) : (
          <form onSubmit={(event) => { event.preventDefault(); void publish() }}>
            {!photos.length && (
              <label>
                {t('Заголовок')}
                <textarea rows={2} maxLength={TITLE_MAX} value={result.poster.title} onChange={(event) => edit({ poster: { ...result.poster, title: event.target.value.replace(/\n/g, ' ') } })} dir="auto" required />
              </label>
            )}
            <label>
              {t('Текст, если нужен')}
              <textarea rows={4} maxLength={2000} value={result.text} onChange={(event) => edit({ text: event.target.value })} dir="auto" />
            </label>
            <div className="starters">
              {!photos.length && (
                <button type="button" className="quiet" onClick={() => edit({ poster: { ...draw(result.poster.title, (result.poster.seed * 5 + 11) % 99991), emoji: result.poster.emoji } })}>{t('Другой вид')}</button>
              )}
              {picker}
            </div>
            {result.byAi ? (
              <p className="hint"><span className="ai">AI</span> {t('На посте будет метка «AI».')}</p>
            ) : (
              <label className="check">
                <input type="checkbox" checked={result.ai} onChange={(event) => edit({ ai: event.target.checked })} />
                {t('Сделано с помощью AI')}
              </label>
            )}
            {error && <p className="error" role="alert">{t(error)}</p>}
            {saved ? (
              <p className="notice" role="status">
                {t('Черновик сохранён в этом браузере. Регистрация пока закрыта, войти могут те, у кого уже есть аккаунт.')} <Link href="/login?next=/create">{t('Войти')}</Link>
              </p>
            ) : (
              <button className="main" disabled={busy}>{busy ? t('Подождите…') : user ? t('Показать всем') : t('Сохранить и показать')}</button>
            )}
            <button type="button" className="link" onClick={restart}>{t('Начать заново')}</button>
          </form>
        )}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(event) => addPhotos(event.target.files)} aria-label={t('Добавить фото')} />
      </div>
    </div>
  )
}
