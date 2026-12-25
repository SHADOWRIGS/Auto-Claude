'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { TEMPLATES } from '@/lib/agents'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'
import { Orb } from './orb'

export function TemplateGrid() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function create(key: string) {
    const { name, color, instructions, tone } = TEMPLATES[key]!
    setBusy(true)
    const { data, error } = await browserClient()
      .from('agents')
      .insert({ name, color, instructions, tone, template: key })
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
      {error && <p className="error" role="alert">{error}</p>}
      <div className="grid">
        {Object.entries(TEMPLATES).map(([key, template]) => (
          <button key={key} className={`card ${template.color}`} disabled={busy} onClick={() => create(key)}>
            <Orb name={template.name} color={template.color} large />
            <strong>{template.name}</strong>
            <span className="muted">{template.about}</span>
          </button>
        ))}
      </div>
    </>
  )
}
