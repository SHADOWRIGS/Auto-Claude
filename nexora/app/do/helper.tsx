'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useT } from '@/components/i18n'
import { saveDraft } from '@/components/maker'
import { errorText } from '@/lib/errors'
import { draw, hash, titleOf } from '@/lib/poster'
import { TASKS, type TaskKey } from '@/lib/tasks'

type Job = { task: TaskKey | null; text: string; questions: string[]; answers: string[] }
const COLORS: Record<TaskKey, string> = { social: 'coral', clients: 'sky', mail: 'mint', learn: 'sun' }

// Выбрать задание → ответить не больше чем на три вопроса → получить готовый текст.
export function Helper({ ai }: { ai: string | null }) {
  const t = useT()
  const router = useRouter()
  const [job, setJob] = useState<Job | null>(null)
  const [text, setText] = useState('')
  const [result, setResult] = useState<{ text: string; ai: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  function begin(next: Job) {
    setJob(next)
    setText('')
    setError('')
  }

  async function finish(done: Job) {
    const draft = done.task && TASKS[done.task].draft
    if (!ai) return setResult({ text: draft!(done.answers, t), ai: false })
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/make', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'task', task: done.task, text: done.text, answers: done.questions.slice(0, done.answers.length).map((q, i) => ({ q: t(q), a: done.answers[i] })) }),
      })
      const body = (await response.json()) as { code?: string; result?: string; questions?: string[] }
      if (body.questions && !done.answers.length) begin({ ...done, questions: body.questions })
      else if (body.result) setResult({ text: body.result, ai: true })
      else throw new Error(body.code ?? 'ai_failed')
    } catch (cause) {
      setError(errorText(cause as Error))
      // Последний ответ возвращаем в поле, чтобы не печатать его снова.
      if (done.answers.length) {
        setJob({ ...done, answers: done.answers.slice(0, -1) })
        setText(done.answers.at(-1)!)
      } else {
        setJob(null)
        setText(done.text)
      }
    } finally {
      setBusy(false)
    }
  }

  function next() {
    if (!job) return
    const step = { ...job, answers: [...job.answers, text.trim()] }
    setJob(step)
    setText('')
    if (step.answers.length === step.questions.length) void finish(step)
  }

  function reset() {
    setJob(null)
    setResult(null)
    setText('')
    setError('')
    setCopied(false)
  }

  if (result) {
    return (
      <>
        <h1>{t('Готово')}</h1>
        <p className="hint">{result.ai ? t('Написал AI. Проверьте имена, даты и цифры.') : t('Черновик собран по шаблону, без AI.')}</p>
        <form onSubmit={(event) => event.preventDefault()}>
          <label>
            {t('Текст, его можно поправить')}
            <textarea rows={12} value={result.text} onChange={(event) => setResult({ ...result, text: event.target.value })} dir="auto" />
          </label>
          <button type="button" className="main" onClick={async () => { await navigator.clipboard.writeText(result.text); setCopied(true) }}>{copied ? t('Скопировано') : t('Скопировать')}</button>
          {job?.task === 'social' && (
            <button
              type="button"
              className="quiet"
              onClick={() => {
                saveDraft({ idea: (job.answers[0] ?? '').slice(0, 300), poster: draw(titleOf(job.answers[0] || result.text), hash(result.text)), text: result.text.slice(0, 2000), ai: result.ai, byAi: result.ai })
                router.push('/create')
              }}
            >
              {t('Сделать из этого пост')}
            </button>
          )}
          <button type="button" className="link" onClick={reset}>{t('Другое задание')}</button>
        </form>
        <p className="hint">{t('Помощник ничего не отправляет сам: это делаете только вы.')}</p>
      </>
    )
  }

  if (busy) return <><h1>{t('Делаю…')}</h1><p className="thinking lead" role="status">{t('Обычно это несколько секунд.')}</p></>

  if (job && job.answers.length < job.questions.length) {
    const index = job.answers.length
    return (
      <form key={index} onSubmit={(event) => { event.preventDefault(); next() }}>
        <p className="muted">{t('Вопрос {n} из {total}', { n: index + 1, total: job.questions.length })}</p>
        <h1 id="question">{t(job.questions[index]!)}</h1>
        <textarea aria-labelledby="question" rows={4} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} dir="auto" autoFocus required />
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button className="main">{index + 1 === job.questions.length ? t('Сделать') : t('Дальше')}</button>
        <button type="button" className="link" onClick={reset}>{t('Назад к заданиям')}</button>
      </form>
    )
  }

  return (
    <>
      <h1>{t('Что сделать за тебя?')}</h1>
      <div className="jobs">
        {(Object.keys(TASKS) as TaskKey[]).filter((key) => ai || TASKS[key].draft).map((key) => (
          <button key={key} className={`job ${COLORS[key]}`} onClick={() => begin({ task: key, text: '', questions: TASKS[key].questions, answers: [] })}>
            <strong>{t(TASKS[key].title)}</strong>
            <span>{t(TASKS[key].about)}</span>
          </button>
        ))}
      </div>
      {ai ? (
        <form onSubmit={(event) => { event.preventDefault(); void finish({ task: null, text: text.trim(), questions: [], answers: [] }) }}>
          <label>
            {t('Или напишите своими словами')}
            <textarea rows={3} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} dir="auto" required />
          </label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="quiet">{t('Сделать')}</button>
          <p className="hint">{t(ai)}</p>
        </form>
      ) : (
        <p className="hint">{t('AI ещё не подключён, поэтому черновик собирается по шаблону из ваших ответов.')}</p>
      )}
    </>
  )
}
