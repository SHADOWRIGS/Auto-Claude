'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import Markdown from 'react-markdown'
import { TEMPLATES, type Agent } from '@/lib/agents'
import type { ChatEvent } from '@/lib/chat-events'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { Orb } from './orb'
import { useT } from './i18n'

export type Message = { id: number | string; role: 'user' | 'assistant'; content: string }

const NOTES = {
  refused: 'Агент не стал отвечать на этот запрос. Попробуйте сформулировать иначе.',
  cut: 'Ответ получился слишком длинным и оборвался. Попросите продолжить.',
}

// Первый ответ открывает страницу нового чата. То, что человек уже начал
// печатать на прежней странице, переезжает вместе с ним.
const carried = { chat: '', draft: '' }

async function* readEvents(body: ReadableStream<BufferSource>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()!
    for (const line of lines) yield JSON.parse(line) as ChatEvent
  }
}

type Props = { agent: Agent; conversation?: string; initial: Message[]; notice: string | null }

export function Chat({ agent, conversation, initial, notice }: Props) {
  const t = useT()
  const router = useRouter()
  const [messages, setMessages] = useState(initial)
  const moved = conversation !== undefined && carried.chat === conversation
  const [draft, setDraftState] = useState(moved ? carried.draft : '')
  const [answer, setAnswer] = useState<string | null>(null) // null — агент не отвечает
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  const current = useRef(conversation)
  const end = useRef<HTMLDivElement>(null)

  function setDraft(text: string) {
    carried.draft = text
    setDraftState(text)
  }
  useEffect(() => {
    if (conversation && carried.chat === conversation) {
      carried.chat = ''
      input.current?.focus()
    }
  }, [conversation])
  useEffect(() => {
    // Скобки важны: в новых браузерах scrollIntoView возвращает Promise.
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages, answer])

  async function send(text: string) {
    text = text.trim()
    if (!text || answer !== null) return
    const question: Message = { id: crypto.randomUUID(), role: 'user', content: text }
    setMessages((list) => [...list, question])
    setDraft('')
    setNote('')
    setError('')
    setAnswer('')
    let reply = ''
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent: agent.id, conversation: current.current, clientId: question.id, text }),
      })
      if (!response.ok || !response.body) throw new Error((await response.json()).code)
      let finished = false
      for await (const event of readEvents(response.body)) {
        if (event.type === 'start') current.current = event.conversation
        if (event.type === 'text') setAnswer((reply += event.text))
        if (event.type === 'error') throw new Error(event.code)
        if (event.type === 'done') {
          finished = true
          if (event.note) setNote(t(NOTES[event.note]))
        }
      }
      if (!finished) throw new Error('ai_failed')
      if (reply) setMessages((list) => [...list, { id: crypto.randomUUID(), role: 'assistant', content: reply }])
      if (!conversation && current.current) {
        carried.chat = current.current
        router.replace(`/chat/${current.current}`)
      }
      router.refresh() // обновляет список чатов в меню
    } catch (cause) {
      setError(t(errorText(cause as Error)))
      setMessages((list) => list.filter((message) => message !== question))
      setDraft(text)
    } finally {
      setAnswer(null)
    }
  }

  async function removeChat() {
    const { error } = await browserClient().from('conversations').delete().eq('id', current.current!)
    if (error) return setError(t(errorText(error)))
    router.push(`/agents/${agent.id}`)
    router.refresh()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void send(draft)
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
  }

  const empty = messages.length === 0 && answer === null
  return (
    <div className={`chat ${agent.color}`}>
      <div className="chat-head">
        <Orb name={agent.name} color={agent.color} />
        <h1 className="clip">{agent.name}</h1>
        <Link href={`/agents/${agent.id}/settings`}>{t('Настроить')}</Link>
        {messages.length > 0 && (
          <>
            <a href={`/agents/${agent.id}`}>{t('Новый чат')}</a>
            {confirming ? (
              <button className="link danger" onClick={removeChat}>{t('Точно удалить?')}</button>
            ) : (
              <button className="link" onClick={() => setConfirming(true)}>{t('Удалить')}</button>
            )}
          </>
        )}
      </div>

      {empty ? (
        <div className="chat-empty">
          <Orb name={agent.name} color={agent.color} large />
          <p className="lead">{t(TEMPLATES[agent.template]?.about ?? '')}</p>
          <div className="starters">
            {TEMPLATES[agent.template]?.starters.map((text) => (
              <button key={text} className="quiet" onClick={() => send(t(text))}>{t(text)}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="messages" role="log" aria-label={t('Переписка')}>
          {messages.map((message) =>
            message.role === 'user' ? (
              <div key={message.id} className="bubble user">
                <p>{message.content}</p>
                {agent.use_memory && <Remember agent={agent.id} conversation={current} text={message.content} />}
              </div>
            ) : (
              <div key={message.id} className="bubble agent"><Markdown>{message.content}</Markdown></div>
            ),
          )}
          {answer !== null && (
            <div className="bubble agent">
              {answer ? <Markdown>{answer}</Markdown> : <p className="thinking" role="status">{t('Думает…')}</p>}
            </div>
          )}
        </div>
      )}
      <div ref={end} />

      <form className="composer" onSubmit={submit}>
        {note && <p className="muted" role="status">{note}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="composer-box">
          <textarea
            ref={input}
            aria-label={t('Сообщение')}
            placeholder={t('Напишите агенту «{name}»', { name: agent.name })}
            rows={2}
            maxLength={4000}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <button disabled={answer !== null || !draft.trim()}>{t('Отправить')}</button>
        </div>
        <p className="hint">{t('Отвечает AI и может ошибаться.')} {t(notice ?? 'AI ещё не подключён.')}</p>
      </form>
    </div>
  )
}

function Remember({ agent, conversation, text }: { agent: string; conversation: { current?: string }; text: string }) {
  const [state, setState] = useState('')
  const t = useT()
  if (text.length > 300) return null // длиннее факт не бывает
  async function save() {
    const { error } = await browserClient()
      .from('agent_memories')
      .insert({ agent_id: agent, content: text, conversation_id: conversation.current ?? null })
    setState(error ? t(errorText(error)) : t('Запомнил'))
  }
  return state ? <span className="hint" role="status">{state}</span> : <button className="link" onClick={save}>{t('Запомнить')}</button>
}
