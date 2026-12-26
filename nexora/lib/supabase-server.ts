import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { supabaseEnv } from './env'

export async function serverClient() {
  const { url, key } = supabaseEnv()
  const store = await cookies()
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options)
        } catch {
          // Server Component не может писать cookie; сессию обновляет proxy.ts.
        }
      },
    },
  })
}
