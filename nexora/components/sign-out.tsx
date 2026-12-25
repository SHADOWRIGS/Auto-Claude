'use client'

import { browserClient } from '@/lib/supabase-browser'

export function SignOut() {
  return (
    <button
      className="quiet"
      onClick={async () => {
        await browserClient().auth.signOut({ scope: 'local' })
        window.location.assign('/login')
      }}
    >
      Выйти
    </button>
  )
}
