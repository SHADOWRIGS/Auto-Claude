import 'server-only'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { serverClient } from './supabase-server'

export type Access = {
  is_owner: boolean
  is_moderator: boolean
  can_claim: boolean
  factor_count: number
  adult: boolean
  banned: boolean
  name: string
  photo: string | null
}
export type Session = { supabase: SupabaseClient; user: User; access: Access }
export type Viewer = Session | { supabase: SupabaseClient; user: null; access: null }

// Это навигация, а не защита: данные закрывает RLS в базе.
// Страницу может открыть и гость; вошедший сначала проходит второй фактор и 18+.
export async function viewer(path: string, { minor = false } = {}): Promise<Viewer> {
  const supabase = await serverClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return { supabase, user: null, access: null }

  const { data: access, error } = await supabase.rpc('my_access')
  if (error) throw new Error(`my_access: ${error.message}`)
  // База отвечает null, когда у аккаунта есть 2FA, а второй шаг не пройден.
  if (!access) redirect(`/mfa?next=${encodeURIComponent(path)}`)
  if (!access.adult && !minor) redirect(`/welcome?next=${encodeURIComponent(path)}`)
  return { supabase, user: data.user, access: access as Access }
}

export async function requireAccess(path: string, options?: { minor?: boolean }): Promise<Session> {
  const session = await viewer(path, options)
  if (!session.user) redirect(`/login?next=${encodeURIComponent(path)}`)
  return session
}
