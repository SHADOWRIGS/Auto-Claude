'use client'

import { browserClient } from '@/lib/supabase-browser'
import { useT } from './i18n'

export function SignOut() {
  const t = useT()
  return (
    <button
      className="quiet"
      onClick={async () => {
        await browserClient().auth.signOut({ scope: 'local' })
        window.location.assign('/')
      }}
    >
      {t('Выйти')}
    </button>
  )
}
