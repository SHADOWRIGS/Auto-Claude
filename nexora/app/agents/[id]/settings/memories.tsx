'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Form } from '@/components/form'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { useT } from '@/components/i18n'

export type Memory = { id: string; content: string; date: string; chat: { id: string; title: string } | null }

export function Memories({ agent, facts }: { agent: string; facts: Memory[] }) {
  const t = useT()
  const router = useRouter()
  const [error, setError] = useState('')

  async function forget(id: string) {
    const { error } = await browserClient().from('agent_memories').delete().eq('id', id)
    if (error) return setError(errorText(error))
    router.refresh()
  }

  return (
    <>
      {facts.length > 0 && (
        <ul className="list">
          {facts.map((fact) => (
            <li key={fact.id} className="row">
              <span className="fact">
                {fact.content}
                <span className="hint">
                  {fact.date} · {fact.chat ? <>{t('из чата')} <Link href={`/chat/${fact.chat.id}`}>{fact.chat.title}</Link></> : t('добавлено вручную или чат удалён')}
                </span>
              </span>
              <button className="quiet" onClick={() => forget(fact.id)}>{t('Забыть')}</button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="error" role="alert">{t(error)}</p>}
      <Form
        key={facts.length} // после добавления поле очищается
        submit={t('Добавить факт')}
        quiet
        stay
        onSubmit={async ({ content = '' }) => {
          const { error } = await browserClient().from('agent_memories').insert({ agent_id: agent, content: content.trim() })
          if (error) throw error
          router.refresh()
        }}
      >
        <label>
          {t('Новый факт')}
          <input name="content" maxLength={300} placeholder={t('Например: не ем мясо')} required />
        </label>
      </Form>
    </>
  )
}
