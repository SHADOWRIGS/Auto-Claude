import 'server-only'
import { redirect } from 'next/navigation'
import { serverClient } from './supabase-server'
import type { NextPath } from './next-path'

export type Access = { is_owner: boolean; can_claim: boolean; factor_count: number }

// Это навигация, а не защита: данные закрывает RLS в базе.
export async function requireAccess(path: NextPath) {
  const supabase = await serverClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/login')

  const { data: access, error } = await supabase.rpc('my_access')
  if (error) throw new Error(`my_access: ${error.message}`)
  // База отвечает null, когда у аккаунта есть 2FA, а второй шаг не пройден.
  if (!access) redirect(`/mfa?next=${encodeURIComponent(path)}`)
  return { supabase, user: data.user, access: access as Access }
}
