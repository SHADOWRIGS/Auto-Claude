'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useT } from '@/components/i18n'
import { errorText } from '@/lib/errors'
import { browserClient } from '@/lib/supabase-browser'

export function Decision({ id, profile }: { id: string; profile: boolean }) {
  const t = useT()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function decide(action: 'dismiss' | 'hide' | 'ban') {
    setBusy(true)
    const { error } = await browserClient().rpc('resolve_report', { p_report: id, p_action: action })
    setBusy(false)
    if (error) setError(errorText(error))
    else router.refresh()
  }

  return (
    <>
      <div className="starters">
        {!profile && <button disabled={busy} onClick={() => decide('hide')}>{t('Скрыть')}</button>}
        <button className="quiet danger" disabled={busy} onClick={() => decide('ban')}>{profile ? t('Ограничить аккаунт') : t('Скрыть и ограничить автора')}</button>
        <button className="quiet" disabled={busy} onClick={() => decide('dismiss')}>{t('Нарушения нет')}</button>
      </div>
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  )
}
