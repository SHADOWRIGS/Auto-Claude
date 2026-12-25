'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { TEMPLATES } from '@/lib/agents'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { Orb } from './orb'
import { useT } from './i18n'

export function TemplateGrid() {
  const t = useT()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(key: string) {
    const { name, color, instructions, tone } = TEMPLATES[key]!
    setBusy(true)
    const { data, error } = await browserClient()
      .from('agents')
      .insert({ name: t(name), color, instructions: t(instructions), tone, template: key })
      .select('id')
      .single()
    if (error) {
      setError(errorText(error))
      setBusy(false)
      return
    }
    router.push(key === 'custom' ? `/agents/${data.id}/settings` : `/agents/${data.id}`)
    router.refresh()
  }

  return (
    <>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <div className="grid">
        {Object.entries(TEMPLATES).map(([key, template]) => (
          <button key={key} className={`card ${template.color}`} disabled={busy} onClick={() => create(key)}>
            <Orb name={t(template.name)} color={template.color} large />
            <strong>{t(template.name)}</strong>
            <span className="muted">{t(template.about)}</span>
          </button>
        ))}
      </div>
    </>
  )
}
