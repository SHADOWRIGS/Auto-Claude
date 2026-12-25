'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Form } from '@/components/form'
import { Orb } from '@/components/orb'
import { COLORS, TONES, type Agent, type Color } from '@/lib/agents'
import { browserClient } from '@/lib/supabase-browser'

export function AgentForm({ agent, smart }: { agent: Agent; smart: boolean }) {
  const router = useRouter()
  const [name, setName] = useState(agent.name)
  const [color, setColor] = useState(agent.color)
  return (
    <Form
      submit="Сохранить"
      stay
      onSubmit={async ({ name = '', instructions, tone, model, use_memory }) => {
        const { error } = await browserClient()
          .from('agents')
          .update({ name: name.trim(), color, instructions, tone, model, use_memory: use_memory === 'on' })
          .eq('id', agent.id)
        if (error) throw error
        router.refresh()
        return 'Сохранено'
      }}
    >
      <div className="with-orb">
        <Orb name={name} color={color} large />
        <label>
          Имя
          <input name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} required />
        </label>
      </div>
      <fieldset>
        <legend>Цвет</legend>
        <div className="swatches">
          {(Object.keys(COLORS) as Color[]).map((key) => (
            <label key={key} className={`swatch ${key}`} title={COLORS[key]}>
              <input type="radio" name="color" value={key} checked={color === key} onChange={() => setColor(key)} aria-label={COLORS[key]} />
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Кто это и что должен делать
        <textarea name="instructions" rows={7} maxLength={4000} defaultValue={agent.instructions} placeholder="Например: ты помогаешь мне учить иврит. Поправляй ошибки и давай новое слово каждый день." />
      </label>
      <label>
        Как отвечает
        <select name="tone" defaultValue={agent.tone}>
          {Object.entries(TONES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label>
        Модель
        <select name="model" defaultValue={agent.model}>
          <option value="fast">Быстрая: простые вопросы, почти не тратит лимит</option>
          <option value="smart" disabled={!smart}>Умная: сложные задачи, тратит лимит в 20 раз быстрее{smart ? '' : ' (тариф Pro)'}</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" name="use_memory" defaultChecked={agent.use_memory} />
        Использовать память
      </label>
    </Form>
  )
}

export function DeleteAgent({ id }: { id: string }) {
  const [sure, setSure] = useState(false)
  if (!sure) return <button className="quiet" onClick={() => setSure(true)}>Удалить агента</button>
  return (
    <Form
      submit="Да, удалить навсегда"
      onSubmit={async () => {
        const { error } = await browserClient().from('agents').delete().eq('id', id)
        if (error) throw error
        window.location.assign('/app')
      }}
    />
  )
}
